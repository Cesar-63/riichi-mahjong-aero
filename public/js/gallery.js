// The character panel (personajes.html): every character model there is,
// standing in a row on a bare floor — the seven of the table
// (public/models/personajes/, listed in shared/characters.js) and the town's
// cat (city/catmodel.js). Pick one to walk the camera up to it and read its
// numbers (faces, bones, height, file, texture atlas); pose all of them at
// once with the poses the town uses (city/actors.js); look at them lit like
// at the table, unlit like in town, or coloured by the bone each piece hangs
// from. The new models made with Meshy (models/personajes/v2/, written by
// scripts/personajes/importar.py) stand next to the one they replace, with
// their own animations instead of the town's poses.
import * as THREE from '../vendor/three/three.module.min.js';
import { GLTFLoader } from '../vendor/three/GLTFLoader.js';
import { CHARACTERS } from './shared/characters.js';
import { loadActor } from './city/actors.js';
import { createCatModel } from './city/catmodel.js';
import { meow, unlockAudio } from './city/meow.js';

const DIR = 'models/personajes/';
const GAP = 0.9; // metres between two of them in the row
const LOW_SEAT = { height: 0.45, back: 0.22 }; // the bed they get up from
const BONE_NAMES = {
  hips: 'cadera', spine: 'columna', head: 'cabeza',
  armL: 'brazo izq.', foreL: 'antebrazo izq.', handL: 'mano izq.',
  armR: 'brazo der.', foreR: 'antebrazo der.', handR: 'mano der.',
  thighL: 'muslo izq.', shinL: 'pierna izq.', footL: 'pie izq.',
  thighR: 'muslo der.', shinR: 'pierna der.', footR: 'pie der.',
  // the extra bones of the Meshy models
  spine1: 'columna media', chest: 'pecho', neck: 'cuello', shoulderL: 'hombro izq.', shoulderR: 'hombro der.',
  toeL: 'punta pie izq.', toeR: 'punta pie der.',
};
const BONE_ORDER = Object.keys(BONE_NAMES);
// one colour per joint, the two sides of the body told apart
const BONE_COLOR = Object.fromEntries(BONE_ORDER.map((n, i) => [n, new THREE.Color().setHSL((i * 0.618) % 1, 0.75, 0.55)]));
// The Meshy models, next to the character each one replaces; which of their
// clips the pose buttons play (null: standing at rest), and which are seated
const V2 = [
  { id: 'ryuji', name: 'Ryuji nuevo', about: 'Hecho con ChatGPT y Meshy: terno blanco, jopo y la cicatriz. Piel suave y animaciones de Meshy' },
  // not at the table yet (#132): after everybody
  { id: 'luchador', name: 'Luchador', about: 'De prueba, hecho con ChatGPT y Meshy: enmascarado y musculoso, con las animaciones de su llave', alone: true },
];
const POSE_CLIP = { stand: null, walk: 'caminar', sit: 'sentado', rise: null };
const SEATED = new Set(['sentado', 'ganar', 'burla', 'perder', 'levantarse', 'sentarse']);
const CLIP_NAMES = { sentado: 'Sentado', caminar: 'Caminar', ganar: 'Ganar', burla: 'Burla', perder: 'Perder', frotarse: 'Frotarse las manos', correr: 'Correr',
  musculo: 'Sacar músculo', levantarse: 'Levantarse', sentarse: 'Sentarse', llave: 'Llave por encima del hombro', azote: 'Agarrar y azotar', pecho: 'Golpearse el pecho' };
const STEP_FPS = 12; // the clips at a few frames a second, like on a PS1
const CAT = { id: 'gato', name: 'El gato', about: 'El gato negro casi cúbico de la ciudad: te sigue, maúlla y te recuerda hacer kan' };

const $ = (s) => document.querySelector(s);
const stage = $('#stage');
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ease = (u) => { const v = clamp(u, 0, 1); return v * v * (3 - 2 * v); };

// ------------------------------------------------------------ the scene
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
stage.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x100d0a);
scene.fog = new THREE.Fog(0x100d0a, 9, 22);
const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 60);

scene.add(new THREE.HemisphereLight(0xfff0dc, 0x2a2015, 1.3));
const key = new THREE.DirectionalLight(0xffe2c0, 2.2);
key.position.set(2.5, 5, 4);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -5, right: 5, top: 3, bottom: -2, near: 1, far: 15 });
key.shadow.bias = -0.0005;
scene.add(key);
const rim = new THREE.DirectionalLight(0x9fb4ff, 0.7);
rim.position.set(-3, 3, -4);
scene.add(rim);

const floor = new THREE.Mesh(new THREE.CircleGeometry(12, 64), new THREE.MeshStandardMaterial({ color: 0x2a251d, roughness: 1 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);
const grid = new THREE.GridHelper(16, 32, 0x4a4030, 0x332b20);
grid.position.y = 0.001;
scene.add(grid);

// ------------------------------------------------------------ the models
const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a28, roughness: 0.85 });
const cloth = new THREE.MeshStandardMaterial({ color: 0x5a6070, roughness: 1 });
const prop = (geo, mat, parent) => {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
};

// how many separate pieces a mesh is made of: triangles that share a
// corner (the same place, even where the UVs split it) are one piece
function countPieces(geo) {
  const pos = geo.getAttribute('position');
  const key = new Map();
  const parent = [];
  const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const ids = new Int32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const k = `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
    if (!key.has(k)) { key.set(k, parent.length); parent.push(parent.length); }
    ids[i] = key.get(k);
  }
  const idx = geo.index ? geo.index.array : [...Array(pos.count).keys()];
  for (let i = 0; i < idx.length; i += 3) {
    const a = find(ids[idx[i]]);
    for (const j of [idx[i + 1], idx[i + 2]]) {
      const b = find(ids[j]);
      if (a !== b) parent[b] = a;
    }
  }
  const roots = new Set();
  for (let i = 0; i < idx.length; i++) roots.add(find(ids[idx[i]]));
  return roots.size;
}

async function loadPerson(c, i) {
  const [actor, bytes] = await Promise.all([
    loadActor(c.id, { fresh: false }), // (the table's model: the new ones have their own entry)
    fetch(`${DIR}${c.id}.glb`).then((r) => r.arrayBuffer()).then((b) => b.byteLength).catch(() => null),
  ]);
  const bones = {};
  let mesh = null;
  actor.root.traverse((o) => {
    if (o.isSkinnedMesh) mesh = o;
    else if (o.name) bones[o.name] = o;
  });
  const map = mesh.material.map;
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.NearestFilter;
  map.needsUpdate = true;
  mesh.material.dispose();
  mesh.castShadow = true;
  const geo = mesh.geometry;
  // the colour of the joint each vertex hangs from (rigid skin: one bone each)
  const skin = geo.getAttribute('skinIndex');
  const colors = new Float32Array(skin.count * 3);
  const used = new Set();
  for (let v = 0; v < skin.count; v++) {
    const name = mesh.skeleton.bones[skin.getX(v)].name;
    used.add(name);
    (BONE_COLOR[name] || new THREE.Color(0xffffff)).toArray(colors, v * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const materials = {
    lit: new THREE.MeshStandardMaterial({ map, roughness: 0.9, metalness: 0 }),
    flat: new THREE.MeshBasicMaterial({ map, toneMapped: false }),
    bones: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
  };
  geo.computeBoundingBox();
  const box = geo.boundingBox;
  const atlas = map.image;
  const stats = [
    ['Caras', (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3],
    ['Vértices', geo.getAttribute('position').count],
    ['Piezas', countPieces(geo)],
    ['Huesos', `${mesh.skeleton.bones.filter((b) => BONE_NAMES[b.name]).length} (${used.size} con piezas)`],
    ['Altura', `${((box.max.y - box.min.y) * 100).toFixed(0)} cm`],
    ['Ancho', `${((box.max.x - box.min.x) * 100).toFixed(0)} cm`],
    ['Atlas', `${atlas.width} × ${atlas.height} px`],
    ['Archivo', bytes ? `${c.id}.glb · ${(bytes / 1024).toFixed(0)} kB` : `${c.id}.glb`],
  ];

  // what they sit on: a stool for the table, a low bed to get up from
  const props = new THREE.Group();
  actor.root.add(props);
  const stool = new THREE.Group();
  props.add(stool);
  prop(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 16), wood, stool).position.set(0, 0.475, 0.04);
  prop(new THREE.CylinderGeometry(0.025, 0.035, 0.45, 8), wood, stool).position.set(0, 0.225, 0.04);
  const bed = new THREE.Group();
  props.add(bed);
  prop(new THREE.BoxGeometry(0.72, 0.3, 0.95), wood, bed).position.set(0, 0.15, -0.53);
  prop(new THREE.BoxGeometry(0.7, 0.14, 0.93), cloth, bed).position.set(0, 0.38, -0.53);

  return {
    ...c, kind: 'person', actor, root: actor.root, mesh, bones, materials, stats, atlas, props, stool, bed, used,
    height: box.max.y - box.min.y,
    k: i * 1.7,
    pose(pose, dt, t) {
      if (pose === 'stand') actor.walk(false, dt, t + this.k);
      else if (pose === 'walk') actor.walk(true, dt, t + this.k);
      else if (pose === 'sit') actor.sit(t, this.k);
      else actor.perch(riseAt(t + this.k * 0.3), LOW_SEAT, t);
    },
    reset() { actor.reset(); },
    look(look, wire) {
      for (const m of Object.values(materials)) m.wireframe = wire;
      mesh.material = materials[look];
    },
  };
}

async function loadV2(c, i) {
  const url = `${DIR}v2/${c.id}.glb`;
  const [gltf, bytes] = await Promise.all([
    new GLTFLoader().loadAsync(url),
    fetch(url).then((r) => r.arrayBuffer()).then((b) => b.byteLength).catch(() => null),
  ]);
  const root = new THREE.Group();
  root.add(gltf.scene);
  const bones = {};
  let mesh = null;
  gltf.scene.traverse((o) => {
    if (o.isSkinnedMesh) mesh = o;
    else if (o.name) bones[o.name] = o;
  });
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  const { map, side } = mesh.material;
  map.magFilter = THREE.NearestFilter;
  map.colorSpace = THREE.SRGBColorSpace;
  mesh.material.dispose();
  const geo = mesh.geometry;
  // smooth skin: each vertex coloured by the bone that weighs most on it (the first)
  const skin = geo.getAttribute('skinIndex');
  const colors = new Float32Array(skin.count * 3);
  const used = new Set();
  for (let v = 0; v < skin.count; v++) {
    const name = mesh.skeleton.bones[skin.getX(v)].name;
    used.add(name);
    (BONE_COLOR[name] || new THREE.Color(0xffffff)).toArray(colors, v * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const materials = {
    lit: new THREE.MeshStandardMaterial({ map, side, roughness: 0.9, metalness: 0 }),
    flat: new THREE.MeshBasicMaterial({ map, side, toneMapped: false }),
    bones: new THREE.MeshBasicMaterial({ side, vertexColors: true, toneMapped: false }),
  };
  geo.computeBoundingBox();
  const box = geo.boundingBox;
  const clips = Object.fromEntries(gltf.animations.map((a) => [a.name, a]));
  const stats = [
    ['Caras', (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3],
    ['Vértices', geo.getAttribute('position').count],
    ['Piezas', countPieces(geo)],
    ['Huesos', `${mesh.skeleton.bones.length}, piel suave (hasta 4 por vértice)`],
    ['Altura', `${((box.max.y - box.min.y) * 100).toFixed(0)} cm`],
    ['Ancho', `${((box.max.z - box.min.z) * 100).toFixed(0)} cm de fondo, ${((box.max.x - box.min.x) * 100).toFixed(0)} cm de brazo a brazo`],
    ['Atlas', `${map.image.width} × ${map.image.height} px`],
    ['Animaciones', gltf.animations.map((a) => `${CLIP_NAMES[a.name] || a.name} (${a.duration.toFixed(1)} s)`).join(', ')],
    ['Archivo', bytes ? `v2/${c.id}.glb · ${(bytes / 1024).toFixed(0)} kB` : `v2/${c.id}.glb`],
  ];
  // a stool under them when the clip is seated, put where their hips are
  const stool = new THREE.Group();
  root.add(stool);
  const seat = prop(new THREE.CylinderGeometry(0.19, 0.19, 0.05, 16), wood, stool);
  const leg = prop(new THREE.CylinderGeometry(0.025, 0.035, 1, 8), wood, stool);
  const mixer = new THREE.AnimationMixer(gltf.scene);
  let playing; // the clip playing (null: at rest)
  let action = null;
  let time = 0;
  let placeStool = false;
  const tmp = new THREE.Vector3();
  return {
    ...c, id: `${c.id}-nuevo`, base: c.id, kind: 'v2', root, mesh, bones, materials, stats, used, stool,
    atlas: map.image, clips: Object.keys(clips), height: box.max.y - box.min.y, k: i * 1.7,
    clip: undefined, // the clip picked in the panel, over the pose's
    playing: () => playing,
    pose(pose, dt) {
      const want = this.clip !== undefined ? this.clip : POSE_CLIP[pose];
      if (want !== playing) {
        mixer.stopAllAction();
        playing = want;
        time = 0;
        action = want && clips[want] ? mixer.clipAction(clips[want]).play() : null;
        if (!action) mesh.skeleton.pose();
        placeStool = true;
        updateProps();
      }
      if (!action) return;
      time += dt;
      const d = clips[playing].duration;
      action.time = state.steps ? Math.floor((time % d) * STEP_FPS) / STEP_FPS : time % d;
      mixer.update(0);
      if (placeStool) {
        placeStool = false;
        root.updateMatrixWorld(true);
        root.worldToLocal(bones.hips.getWorldPosition(tmp));
        const top = Math.max(0.2, tmp.y - 0.14);
        stool.position.set(tmp.x, 0, tmp.z);
        seat.position.y = top - 0.025;
        leg.scale.y = top - 0.05;
        leg.position.y = (top - 0.05) / 2;
      }
    },
    reset() { this.clip = undefined; },
    look(look, wire) {
      for (const m of Object.values(materials)) m.wireframe = wire;
      mesh.material = materials[look];
    },
  };
}

function loadCat() {
  // two of them, one lit like at the table and one unlit like in town,
  // posed alike; only one shows at a time
  const lit = createCatModel({ lit: true });
  const flat = createCatModel();
  lit.tint([0.34, 0.31, 0.28]);
  const root = new THREE.Group();
  root.add(lit.root, flat.root);
  const meshes = (m) => { const out = []; m.root.traverse((o) => o.isMesh && out.push(o)); return out; };
  for (const o of meshes(lit)) o.castShadow = true;
  const all = meshes(flat);
  const faces = all.reduce((s, o) => s + (o.geometry.index ? o.geometry.index.count : o.geometry.getAttribute('position').count) / 3, 0);
  const verts = all.reduce((s, o) => s + o.geometry.getAttribute('position').count, 0);
  const box = new THREE.Box3().setFromObject(flat.root);
  return {
    ...CAT, kind: 'cat', root, height: box.max.y - box.min.y,
    stats: [
      ['Caras', faces],
      ['Vértices', verts],
      ['Piezas', all.length],
      ['Huesos', 'ninguno: grupos de cuerpo, cabeza, patas y cola'],
      ['Altura', `${((box.max.y - box.min.y) * 100).toFixed(0)} cm`],
      ['Largo', `${((box.max.z - box.min.z) * 100).toFixed(0)} cm`],
      ['Atlas', 'sin textura: colores por vértice'],
      ['Archivo', 'hecho por código en js/city/catmodel.js'],
    ],
    pose(pose, dt, t) {
      for (const m of [lit, flat]) m.pose(pose === 'walk', pose === 'sit', dt, t);
    },
    reset() {},
    look(look, wire) {
      lit.root.visible = look === 'lit';
      flat.root.visible = look !== 'lit';
      for (const m of [lit, flat]) m.root.traverse((o) => { if (o.isMesh) o.material.wireframe = wire; });
    },
    speak() {
      for (const m of [lit, flat]) m.speak();
      unlockAudio();
      meow();
    },
  };
}

// getting up from the bed and sitting back down, over and over
function riseAt(t) {
  const u = t % 7;
  if (u < 1.5) return 0;
  if (u < 3.5) return (u - 1.5) / 2;
  if (u < 5) return 1;
  return 1 - (u - 5) / 2;
}

// ------------------------------------------------------------ state
const state = { pose: 'stand', look: 'lit', wire: false, spin: false, props: true, steps: false, focus: null };
const entries = [];
// the camera: orbiting a target; goal is where it is heading
const view = { target: new THREE.Vector3(0, 0.9, 0), yaw: 0, pitch: 0.12, dist: 8 };
const goal = { target: new THREE.Vector3(0, 0.9, 0), yaw: 0, pitch: 0.12, dist: 8 };
let counter = null; // the table top in front of them when they sit

function frameAll() {
  const width = entries.length * GAP + 0.6;
  const hfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
  goal.target.set(0, 0.8, 0);
  goal.dist = clamp(width / 2 / Math.tan(hfov / 2) + 1, 4, 16);
  goal.pitch = 0.14;
  goal.yaw = 0;
}

function select(id, { fly = true } = {}) {
  const e = entries.find((x) => x.id === id) || null;
  state.focus = e;
  for (const b of document.querySelectorAll('.card')) b.setAttribute('aria-pressed', String(b.dataset.id === e?.id));
  $('#all').setAttribute('aria-pressed', String(!e));
  const url = new URL(location.href);
  if (e) url.searchParams.set('p', e.id);
  else url.searchParams.delete('p');
  history.replaceState(null, '', url);
  if (fly) {
    if (e) {
      // the whole of them in the picture, with a little room around
      const low = (e.kind === 'person' && (state.pose === 'sit' || state.pose === 'rise')) || (e.kind === 'v2' && SEATED.has(e.playing()));
      const tall = (low ? 0.8 : 1.08) * e.height + 0.12;
      const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      goal.target.set(e.root.position.x, tall * 0.5 - 0.06, e.kind === 'cat' ? 0.05 : 0);
      goal.dist = Math.max(tall / 2 / half, 0.45 / (half * camera.aspect)) * 1.5;
      goal.pitch = e.kind === 'cat' ? 0.3 : 0.1;
      if (!state.spin) goal.yaw = Math.round(goal.yaw / (2 * Math.PI)) * 2 * Math.PI + 0.35;
    } else frameAll();
  }
  showInfo(e);
}

function showInfo(e) {
  const info = $('#info');
  if (!e) {
    const people = entries.filter((x) => x.kind === 'person' || x.kind === 'v2');
    const fresh = people.filter((x) => x.kind === 'v2').length;
    info.innerHTML = `<h2>Todos</h2>
      <p>${people.length - fresh} personajes de la mesa${fresh ? `, ${fresh} ${fresh > 1 ? 'nuevos' : 'nuevo'} hecho con Meshy` : ''} y el gato. Elige uno para verlo de cerca.</p>
      <dl>${people.map((p) => `<dt>${p.name}</dt><dd>${p.stats[0][1]} caras · ${p.stats[4][1]}</dd>`).join('')}</dl>`;
    return;
  }
  info.innerHTML = `<h2>${e.name}</h2>
    <p class="about">${e.about}</p>
    <dl>${e.stats.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>
    ${e.kind === 'v2' ? `<h2>Animación</h2><div class="row" id="clips">${[null, ...e.clips].map((n) => `<button class="paper" data-clip="${n || ''}">${n ? CLIP_NAMES[n] || n : 'De pie, en reposo'}</button>`).join('')}</div>
    <p>Los botones de pose también las eligen: caminando y sentado.</p>` : ''}
    ${e.kind === 'person' || e.kind === 'v2' ? `<div class="bones">${BONE_ORDER.filter((n) => e.used.has(n)).map((n) => `<span><i style="background:#${BONE_COLOR[n].getHexString()}"></i>${BONE_NAMES[n]}</span>`).join('')}</div>
    <h2>Atlas de texturas</h2><canvas id="atlas"></canvas>` : '<p>Haz clic en el gato para que maúlle.</p>'}`;
  if (e.kind === 'v2') {
    const mark = () => { for (const b of document.querySelectorAll('#clips button')) b.setAttribute('aria-pressed', String((b.dataset.clip || null) === e.playing())); };
    for (const b of document.querySelectorAll('#clips button')) {
      b.addEventListener('click', () => {
        e.clip = b.dataset.clip || null;
        e.pose(state.pose, 0);
        mark();
        select(e.id);
      });
    }
    mark();
  }
  if (e.atlas) {
    const c = $('#atlas');
    c.width = e.atlas.width;
    c.height = e.atlas.height;
    c.style.width = `${Math.min(348, e.atlas.width * (e.atlas.width > 256 ? 0.68 : 1.36))}px`;
    c.getContext('2d').drawImage(e.atlas, 0, 0);
  }
}

function setPose(pose) {
  state.pose = pose;
  for (const b of document.querySelectorAll('#poses button')) b.setAttribute('aria-pressed', String(b.dataset.pose === pose));
  for (const e of entries) e.reset();
  counter.visible = false;
  counter.userData.pending = pose === 'sit';
  updateProps();
  if (state.focus) select(state.focus.id);
}

function setLook(look) {
  state.look = look;
  for (const b of document.querySelectorAll('#looks button')) b.setAttribute('aria-pressed', String(b.dataset.look === look));
  for (const e of entries) e.look(look, state.wire);
}

function updateProps() {
  for (const e of entries) {
    if (e.kind === 'v2') e.stool.visible = state.props && SEATED.has(e.playing());
    if (e.kind !== 'person') continue;
    e.stool.visible = state.props && state.pose === 'sit';
    e.bed.visible = state.props && state.pose === 'rise';
  }
  counter.visible = state.props && state.pose === 'sit' && !counter.userData.pending;
}

// ------------------------------------------------------------ input
let drag = null;
stage.addEventListener('pointerdown', (ev) => {
  drag = { x: ev.clientX, y: ev.clientY, moved: 0 };
  stage.setPointerCapture(ev.pointerId);
  stage.classList.add('dragging');
});
stage.addEventListener('pointermove', (ev) => {
  if (!drag) return;
  const dx = ev.clientX - drag.x;
  const dy = ev.clientY - drag.y;
  drag.moved += Math.abs(dx) + Math.abs(dy);
  drag.x = ev.clientX;
  drag.y = ev.clientY;
  goal.yaw -= dx * 0.008;
  goal.pitch = clamp(goal.pitch + dy * 0.006, -0.25, 1.35);
  view.yaw = goal.yaw;
  view.pitch = goal.pitch;
});
const raycaster = new THREE.Raycaster();
stage.addEventListener('pointerup', (ev) => {
  stage.classList.remove('dragging');
  const click = drag && drag.moved < 5;
  drag = null;
  if (!click) return;
  const r = renderer.domElement.getBoundingClientRect();
  raycaster.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
  const hit = raycaster.intersectObjects(entries.map((e) => e.hitbox))[0];
  if (!hit) return;
  const e = hit.object.userData.entry;
  if (e.kind === 'cat') e.speak();
  if (state.focus !== e) select(e.id);
});
stage.addEventListener('wheel', (ev) => {
  ev.preventDefault();
  goal.dist = clamp(goal.dist * Math.exp(ev.deltaY * 0.0012), 0.6, 18);
}, { passive: false });
addEventListener('keydown', (ev) => {
  if (ev.target.closest?.('input, select, textarea')) return;
  const i = entries.indexOf(state.focus);
  if (ev.key === 'ArrowRight') select(entries[(i + 1) % entries.length].id);
  else if (ev.key === 'ArrowLeft') select(entries[(i - 1 + entries.length) % entries.length].id);
  else if (ev.key === 'Escape') select(null);
  else return;
  ev.preventDefault();
});
$('#all').addEventListener('click', () => select(null));
for (const b of document.querySelectorAll('#poses button')) b.addEventListener('click', () => setPose(b.dataset.pose));
for (const b of document.querySelectorAll('#looks button')) b.addEventListener('click', () => setLook(b.dataset.look));
$('#wire').addEventListener('change', (ev) => { state.wire = ev.target.checked; setLook(state.look); });
$('#spin').addEventListener('change', (ev) => { state.spin = ev.target.checked; });
$('#props').addEventListener('change', (ev) => { state.props = ev.target.checked; updateProps(); });
$('#steps').addEventListener('change', (ev) => { state.steps = ev.target.checked; });

function resize() {
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (!state.focus) frameAll();
}
addEventListener('resize', resize);

// ------------------------------------------------------------ start
// each Meshy model right after the one it replaces
const list = [];
CHARACTERS.forEach((c, i) => {
  list.push(loadPerson(c, i));
  for (const v of V2.filter((x) => x.id === c.id)) list.push(loadV2(v, i + 0.5));
});
V2.filter((v) => v.alone).forEach((v, k) => list.push(loadV2(v, CHARACTERS.length + k)));
list.push(Promise.resolve().then(loadCat));
const loaded = await Promise.allSettled(list);
for (const r of loaded) {
  if (r.status === 'fulfilled') entries.push(r.value);
  else console.error(r.reason);
}
entries.forEach((e, i) => {
  e.root.position.set((i - (entries.length - 1) / 2) * GAP, 0, 0);
  e.root.rotation.y = 0;
  scene.add(e.root);
  // something to click: the meshes move with the pose, a box does not
  const h = Math.max(0.35, e.height);
  e.hitbox = new THREE.Mesh(new THREE.BoxGeometry(e.kind === 'cat' ? 0.4 : 0.7, h, e.kind === 'cat' ? 0.6 : 0.8), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }));
  e.hitbox.position.set(e.root.position.x, h / 2, 0.1);
  e.hitbox.userData.entry = e;
  scene.add(e.hitbox);
});
const people = entries.filter((e) => e.kind === 'person');
counter = new THREE.Group();
const top = prop(new THREE.BoxGeometry(1, 0.04, 0.55), wood, counter);
top.position.y = -0.02;
scene.add(counter);

$('#cards').innerHTML = entries.map((e) => `<button class="card" data-id="${e.id}" aria-pressed="false">
  ${e.kind === 'cat' ? '<span class="face cat">猫</span>' : e.alone ? '<span class="face cat">闘</span>' : `<img class="face" src="img/personajes/${e.base || e.id}.png" alt="">`}
  <span><b>${e.name}</b>${e.kind === 'v2' ? '<small>Meshy</small>' : ''}</span></button>`).join('');
for (const b of document.querySelectorAll('.card')) b.addEventListener('click', () => select(b.dataset.id));
$('.loading').remove();

setLook(state.look);
setPose(state.pose);
resize();
select(new URLSearchParams(location.search).get('p'), { fly: true });
Object.assign(view, { yaw: goal.yaw, pitch: goal.pitch, dist: goal.dist });
view.target.copy(goal.target);

const clock = new THREE.Clock();
const tmp = new THREE.Vector3();
renderer.setAnimationLoop(() => {
  const dt = Math.min(0.1, clock.getDelta());
  const t = clock.elapsedTime;
  for (const e of entries) e.pose(state.pose, dt, t);
  // the table top goes where their hands came to rest, once they sit
  if (counter.userData.pending && people.length) {
    scene.updateMatrixWorld(true);
    let y = 0;
    let z = 0;
    for (const p of people) {
      for (const s of ['L', 'R']) {
        p.bones[`hand${s}`].getWorldPosition(tmp);
        y += tmp.y;
        z += tmp.z;
      }
    }
    y /= people.length * 2;
    z /= people.length * 2;
    const xs = people.map((p) => p.root.position.x);
    counter.scale.x = Math.max(...xs) - Math.min(...xs) + 0.8;
    counter.position.set((Math.max(...xs) + Math.min(...xs)) / 2, y - 0.035, z + 0.12);
    counter.userData.pending = false;
    updateProps();
  }
  if (state.spin) goal.yaw += dt * 0.5;
  const k = 1 - Math.exp(-dt * 6);
  view.target.lerp(goal.target, k);
  view.yaw += (goal.yaw - view.yaw) * k;
  view.pitch += (goal.pitch - view.pitch) * k;
  view.dist += (goal.dist - view.dist) * k;
  const cp = Math.cos(view.pitch);
  camera.position.set(
    view.target.x + Math.sin(view.yaw) * cp * view.dist,
    view.target.y + Math.sin(view.pitch) * view.dist,
    view.target.z + Math.cos(view.yaw) * cp * view.dist,
  );
  camera.lookAt(view.target);
  renderer.render(scene, camera);
});
