import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { NEW_MODELS, isCharacter } from '../public/js/shared/characters.js';
import { modelUrl } from '../public/js/models.js';

// The character models made with Meshy (written by scripts/personajes/importar.py)
const DIR = new URL('../public/models/personajes/v2/', import.meta.url);
const BUDGET_KB = 600;
const BONES = [
  'hips', 'spine', 'spine1', 'chest', 'neck', 'head',
  'shoulderL', 'armL', 'foreL', 'handL', 'shoulderR', 'armR', 'foreR', 'handR',
  'thighL', 'shinL', 'footL', 'toeL', 'thighR', 'shinR', 'footR', 'toeR',
];
const TIPS = ['headTop', 'handLTip', 'handRTip', 'footLTip', 'footRTip'];
// what the game plays: sitting and walking in the panel, the reactions at
// the table (characters.js, table3d.js), the run in town (actors.js)
const CLIPS = ['sentado', 'caminar', 'ganar', 'perder', 'burla', 'correr'];

function readGlb(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.equal(view.getUint32(0, true), 0x46546c67, 'starts with glTF');
  assert.equal(view.getUint32(8, true), bytes.byteLength, 'the header says its size');
  const jsonLength = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength)));
  const at = 20 + jsonLength;
  const bin = bytes.subarray(at + 8, at + 8 + view.getUint32(at, true));
  return { json, bin };
}

function accessor(json, bin, i) {
  const a = json.accessors[i];
  const v = json.bufferViews[a.bufferView];
  const Type = { 5121: Uint8Array, 5123: Uint16Array, 5126: Float32Array }[a.componentType];
  const size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
  const offset = bin.byteOffset + (v.byteOffset || 0) + (a.byteOffset || 0);
  assert.ok(!v.byteStride || v.byteStride === size * Type.BYTES_PER_ELEMENT, 'tightly packed');
  return new Type(bin.buffer.slice(offset, offset + a.count * size * Type.BYTES_PER_ELEMENT));
}

const files = readdirSync(DIR).filter((f) => f.endsWith('.glb'));

test('there is at least one Meshy model', () => {
  assert.ok(files.length > 0);
});

test('every character listed with a new model has its file, worn only when asked', () => {
  for (const id of NEW_MODELS) {
    assert.ok(isCharacter(id), id);
    assert.ok(existsSync(new URL(`${id}.glb`, DIR)), `v2/${id}.glb`);
    assert.equal(modelUrl(id, true), `models/personajes/v2/${id}.glb`);
    assert.equal(modelUrl(id, false), `models/personajes/${id}.glb`);
  }
  assert.equal(modelUrl('genzo', true), 'models/personajes/genzo.glb');
  // (no storage, as on the server: the table's models)
  assert.equal(modelUrl(NEW_MODELS[0]), `models/personajes/${NEW_MODELS[0]}.glb`);
});

for (const file of files) {
  test(`v2/${file} is a character the game can load`, () => {
    const bytes = readFileSync(new URL(file, DIR));
    assert.ok(bytes.byteLength <= BUDGET_KB * 1024, `${(bytes.byteLength / 1024).toFixed(0)} kB, over ${BUDGET_KB}`);
    const { json, bin } = readGlb(bytes);
    const loader = new Set(['KHR_mesh_quantization', 'EXT_texture_webp']);
    for (const ext of json.extensionsRequired || []) assert.ok(loader.has(ext), `three.js reads ${ext}`);

    const names = json.nodes.map((n) => n.name);
    for (const n of [...BONES, ...TIPS]) assert.ok(names.includes(n), `has the node ${n}`);
    assert.equal(json.skins.length, 1);
    const joints = json.skins[0].joints.map((j) => names[j]);
    for (const n of BONES) assert.ok(joints.includes(n), `${n} is a joint`);
    // every bone unturned at rest, like the table's models
    for (const n of json.nodes) {
      if (n.rotation) assert.ok(Math.abs(n.rotation[3]) > 0.99999, `${n.name} is not turned at rest`);
    }

    // weights: four per vertex, summing to one
    const prim = json.meshes[0].primitives[0];
    const weights = accessor(json, bin, prim.attributes.WEIGHTS_0);
    const index = accessor(json, bin, prim.attributes.JOINTS_0);
    for (let v = 0; v < weights.length; v += 4) {
      const sum = weights[v] + weights[v + 1] + weights[v + 2] + weights[v + 3];
      assert.equal(sum, 255, `vertex ${v / 4} weighs ${sum}/255`);
      for (let k = 0; k < 4; k++) assert.ok(index[v + k] < joints.length);
    }

    const clips = json.animations.map((a) => a.name);
    for (const c of CLIPS) assert.ok(clips.includes(c), `has the clip ${c}`);
  });
}
