// The people of the town: the same low-poly characters that sit at the
// mahjong table (public/models/personajes/), drawn unlit (texture × one
// colour, the baked light where they stand) and posed by code: standing,
// walking, sitting on a stool with the hands on the table, or sitting on
// something low (a bed) and getting up from it.
//
// The new models made with Meshy (models/personajes/v2/, js/models.js) rest
// in an A pose, with the arms and legs open: their limbs are first brought
// down (home), and the same poses turn them from there. They walk with
// their own clip: 'correr' (the town's pace is a jog) or else 'caminar',
// played as fast as they go.
import * as THREE from '../../vendor/three/three.module.min.js';
import { GLTFLoader } from '../../vendor/three/GLTFLoader.js';
import { modelUrl, newModelsOn } from '../models.js';
import { SPEED } from './logic.js';
import { TUNING } from '../three3d/tuning.js';

const X = new THREE.Vector3(1, 0, 0);
const Z = new THREE.Vector3(0, 0, 1);
const SEAT = 0.58; // height of the hips of someone sitting on a stool
const ease = (u) => { const v = Math.min(1, Math.max(0, u)); return v * v * (3 - 2 * v); };

// fresh: the new model, if the character has one (by default, as the
// player chose)
export async function loadActor(id, { fresh = newModelsOn() } = {}) {
  const gltf = await new GLTFLoader().loadAsync(modelUrl(id, fresh));
  const root = gltf.scene;
  const bones = {};
  let mesh = null;
  root.traverse((o) => {
    if (o.isSkinnedMesh) mesh = o;
    else if (o.name) bones[o.name] = o;
  });
  const { map, side } = mesh.material;
  map.magFilter = THREE.LinearFilter;
  map.colorSpace = THREE.NoColorSpace;
  // unlit: no light of the engine ever touches them (both faces where the
  // model has them: the hair of the new ones)
  mesh.material = new THREE.MeshBasicMaterial({ map, side });
  mesh.frustumCulled = false; // the pose moves it away from its rest bounds
  // Where each limb starts from: unturned for the table's models; for the
  // new ones (with a chest bone, resting in an A pose), turned so the arms
  // hang a little away from the body and the legs stand straight
  const home = {};
  const aPose = !!bones.chest;
  const ankleRest = new THREE.Vector3();
  bones.footL.getWorldPosition(ankleRest);
  if (aPose) {
    for (const s of ['L', 'R']) {
      const out = s === 'L' ? 1 : -1;
      const chain = [[`arm${s}`, `fore${s}`, new THREE.Vector3(out * 0.1, -1, 0)], [`fore${s}`, `hand${s}`], [`thigh${s}`, `shin${s}`, new THREE.Vector3(0, -1, 0)], [`shin${s}`, `foot${s}`]];
      let want = null;
      for (const [bone, child, down] of chain) {
        const dir = bones[child].position.clone().normalize();
        // (the first of a limb to down in its parent's space; the next to
        // where its parent pointed at rest, the line it now continues)
        const goal = down ? down.normalize() : want;
        home[bone] = new THREE.Quaternion().setFromUnitVectors(dir, goal);
        bones[bone].quaternion.copy(home[bone]);
        want = dir;
      }
    }
  }
  // (straight legs are longer: the hips go up so the feet stay on the floor)
  root.updateMatrixWorld(true);
  const ankleNow = new THREE.Vector3();
  bones.footL.getWorldPosition(ankleNow);
  const hipY = bones.hips.position.y + (ankleRest.y - ankleNow.y);
  bones.hips.position.y = hipY;
  // the legs, for keeping the feet on the floor while sitting low
  const hipDrop = -bones.thighL.position.y;
  const thighLen = bones.shinL.position.length();
  const shinLen = bones.footL.position.length();
  const ankleY = hipY - hipDrop - thighLen - shinLen;
  // a bone turned from where it starts (unturned, or its home)
  const turn = (name, angle, axis = X) => {
    bones[name].quaternion.setFromAxisAngle(axis, angle);
    if (home[name]) bones[name].quaternion.multiply(home[name]);
  };
  let phase = 0;
  let stride = 0; // 0 standing, 1 walking

  // ---- the walking clip (the new models): its quaternion tracks by bone,
  // the hips' height, and how fast it walks (m/s: how far each foot slides
  // back over the clip, against its length)
  const walkClip = ['correr', 'caminar'].map((n) => gltf.animations.find((a) => a.name === n)).find(Boolean);
  let walking = null;
  if (walkClip) {
    const tracks = [];
    let hips = null;
    for (const t of walkClip.tracks) {
      const [name, prop] = t.name.split('.');
      if (!bones[name]) continue;
      if (prop === 'quaternion') tracks.push({ bone: bones[name], at: t.createInterpolant() });
      else if (prop === 'position' && name === 'hips') hips = t.createInterpolant();
    }
    // (the bones the clip does not turn stay unturned in it)
    const moved = new Set(tracks.map((t) => t.bone));
    const still = Object.values(bones).filter((b) => b.isBone && !moved.has(b));
    const setClip = (t, k) => {
      for (const { bone, at } of tracks) bone.quaternion.slerp(new THREE.Quaternion().fromArray(at.evaluate(t)), k);
      for (const b of still) b.quaternion.slerp(new THREE.Quaternion(), k);
      if (hips) bones.hips.position.y += (hips.evaluate(t)[1] - bones.hips.position.y) * k;
    };
    // (the foot on the ground slides back as fast as they go: the frames
    // where it is lowest, the clip run through at 90 steps)
    const d = walkClip.duration;
    const steps = [];
    const foot = new THREE.Vector3();
    for (let i = 0; i <= 90; i++) {
      setClip((d * i) / 90, 1);
      root.updateMatrixWorld(true);
      steps.push(root.worldToLocal(bones.footL.getWorldPosition(foot)).clone());
    }
    const low = Math.min(...steps.map((p) => p.y)) + 0.03;
    let back = 0;
    let time = 0;
    for (let i = 1; i < steps.length; i++) {
      if (steps[i].y > low || steps[i - 1].y > low) continue;
      back += steps[i - 1].z - steps[i].z;
      time += d / 90;
    }
    const speed = back > 0 ? back / time : SPEED;
    walking = { setClip, d, t: 0, rate: Math.min(2.5, SPEED / speed) };
  }
  // every bone back where it starts; then each pose turns its own
  const joints = Object.values(bones).filter((b) => b.isBone);
  const unturn = () => {
    for (const b of joints) b.quaternion.copy(home[b.name] || new THREE.Quaternion());
  };
  const reset = () => {
    bones.hips.position.z = 0;
    bones.hips.position.y = hipY;
    unturn();
  };
  reset();

  return {
    id,
    root,
    place(x, z, facing) {
      root.position.set(x, 0, z);
      root.rotation.y = facing;
    },
    // the light where they stand, as [r, g, b]
    tint(rgb) {
      mesh.material.color.setRGB(rgb[0], rgb[1], rgb[2]);
    },
    // standing or walking; t in seconds, for the breathing
    walk(moving, dt, t) {
      stride += ((moving ? 1 : 0) - stride) * Math.min(1, dt * 10);
      unturn();
      phase += dt * 9.5 * stride;
      const s = Math.sin(phase) * stride;
      const c = Math.cos(phase) * stride;
      bones.hips.position.y = hipY - 0.025 * stride + Math.abs(c) * 0.03 * stride;
      bones.hips.position.z = 0;
      bones.footL.quaternion.identity();
      bones.footR.quaternion.identity();
      turn('spine', 0.06 * stride + Math.sin(t * 1.7) * 0.012);
      turn('head', -0.03 * stride);
      turn('thighL', -s * 0.62);
      turn('thighR', s * 0.62);
      turn('shinL', Math.max(0, c) * 0.9 * stride + 0.04);
      turn('shinR', Math.max(0, -c) * 0.9 * stride + 0.04);
      turn('armL', s * 0.5);
      turn('armR', -s * 0.5);
      turn('foreL', -0.12 - 0.3 * stride);
      turn('foreR', -0.12 - 0.3 * stride);
      // the new models: their own walk, as much as they are walking (at a
      // few frames a second if the table's tuning says so)
      if (walking && stride > 0.001) {
        walking.t = (walking.t + dt * walking.rate * stride) % walking.d;
        const fps = TUNING.people.clipFps;
        walking.setClip(fps > 0 ? Math.floor(walking.t * fps) / fps : walking.t, stride);
      }
    },
    // sitting at a table, forearms on it
    sit(t = 0, k = 0) {
      unturn();
      bones.hips.position.y = SEAT;
      bones.hips.position.z = 0;
      turn('spine', 0.1 + Math.sin(t * 1.3 + k) * 0.015);
      turn('head', 0.22 + Math.sin(t * 0.4 + k * 2) * 0.05);
      for (const s of ['L', 'R']) {
        turn(`thigh${s}`, -1.5);
        turn(`shin${s}`, 1.5);
        turn(`arm${s}`, -0.25);
        turn(`fore${s}`, -1.55);
      }
      bones.head.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(Z, Math.sin(t * 0.27 + k) * 0.04));
    },
    // Sitting on something low with the feet on the floor where the actor
    // stands (rise 0), getting up (in between) or on their feet (1). seat:
    // { height } of what they sit on and { back }, how far behind the feet
    // the hips rest. First they lean forward and bring the hips over the
    // feet, then they push up.
    perch(rise, seat, t = 0) {
      unturn();
      const back = seat.back * (1 - ease(rise / 0.6));
      const up = ease((rise - 0.25) / 0.75);
      const hy = seat.height + 0.12 + (hipY - seat.height - 0.12) * up;
      bones.hips.position.set(bones.hips.position.x, hy, -back);
      // each leg: hip joint to ankle, the knee bending forward
      const vz = back;
      const vy = hy - hipDrop - ankleY;
      const L = Math.min(thighLen + shinLen - 1e-4, Math.max(1e-3, Math.hypot(vz, vy)));
      const a = Math.atan2(vz, vy);
      const b = Math.acos(Math.min(1, (thighLen * thighLen + L * L - shinLen * shinLen) / (2 * thighLen * L)));
      const knee = Math.PI - Math.acos(Math.max(-1, Math.min(1, (thighLen * thighLen + shinLen * shinLen - L * L) / (2 * thighLen * shinLen))));
      const thigh = a + b;
      for (const s of ['L', 'R']) {
        turn(`thigh${s}`, -thigh);
        turn(`shin${s}`, knee);
        turn(`foot${s}`, thigh - knee); // flat on the floor
      }
      // hunched while sitting, a lean forward to get up, upright at the end
      const breath = Math.sin(t * 1.5) * 0.012 * (1 - rise);
      turn('spine', 0.28 * (1 - rise) + 0.5 * Math.sin(Math.PI * Math.min(1, rise / 0.8)) + breath);
      turn('head', 0.3 * (1 - up) - 0.1 * Math.sin(Math.PI * rise));
      // hands on the knees, then down at the sides
      const arms = 1 - up;
      for (const s of ['L', 'R']) {
        turn(`arm${s}`, -0.75 * arms);
        turn(`fore${s}`, -0.12 - 0.55 * arms);
      }
    },
    reset,
    dispose() {
      root.removeFromParent();
      mesh.geometry.dispose();
      map.dispose();
      mesh.material.dispose();
    },
  };
}
