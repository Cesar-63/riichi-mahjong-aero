// The players sitting at the table: low-poly PS1-style characters built by
// scripts/personajes/build.py (public/models/personajes/README.md). Every
// model is made of rigid pieces hung on a small skeleton that stands in a
// rest pose; all the acting is done here, by code: the sitting posture,
// breathing, where each one looks, a gesture of their own now and then, and
// the right arm that goes with every tile they draw or discard (two-bone
// IK following the tile itself, so hand and tile never part). The player's
// own character is not drawn, only the forearm and hand when they discard.
// Everything runs on the world's clock, so the lab can pause, slow down and
// record it like the rest of the table.
//
// The new models made with Meshy (models/personajes/v2/, js/models.js) have
// smooth skin, a few more bones (spine1, chest, neck, the shoulders, the
// toes: they follow their parent here, unturned) and rest in an A pose; the
// code below poses any rest, so they sit and play the same. They also bring
// animation clips, played on top of all that now and then (a reaction: a
// win, a loss, a rival's dramatic riichi), on the upper body only, with the
// right arm left to the tile in hand. Only the clips made sitting fit here
// (a standing one, sitting, takes the hands under the table). A cinematic
// can also take a whole body for a while (the wrestler's grapple, #136):
// a clip from head to toe, or held up, thrown and lying on the floor.
import * as THREE from '../../vendor/three/three.module.min.js';
import { GLTFLoader } from '../../vendor/three/GLTFLoader.js';
import { TABLE } from './world.js';
import { TUNING } from './tuning.js';
import { characterId } from '../shared/characters.js';
import { modelUrl } from '../models.js';

const SEAT_ANGLE = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
// world units per metre: a tile is 1 wide, the table top 20 over the floor
const SCALE = 29;
const FLOOR = -20;
const HIP_Y = -4.6; // height of the hips of someone sitting, under the table top
const SEAT_DIST = TABLE / 2 + 4.9; // the belly just clear of the table's rail
const CHAIR_DIST = SEAT_DIST + 5.6; // the chair backs, behind them

// How each one plays. lean: how far forward they sit (radians); reach, hold
// and back: seconds to get the hand to the tile, to keep it on a discard
// that has landed and to bring it back; lift: how high the hand swings on
// its way (metres); flick: the wrist snapping up after letting go; carry:
// how fast their tiles travel (1 = the table's speed); left: where the
// other hand waits ('table' or 'lap'); gesture: something they do now and
// then with that hand, [name, first time, every, how long] in seconds;
// glance: how often they look up at the others
const STYLE = {
  // the old regular: unhurried, sets each tile down and takes his time
  genzo: { lean: 0.1, reach: 0.2, hold: 0.12, back: 0.5, lift: 0.03, flick: 0, carry: 0.8, left: 'table', gesture: ['chin', 9, 21, 2.6], glance: 11, sway: 0.6 },
  // cool and lazy: sits back, one quick dry move
  shiro: { lean: -0.03, reach: 0.14, hold: 0.04, back: 0.34, lift: 0.02, flick: 0.25, carry: 1.1, left: 'lap', gesture: ['cheek', 5, 26, 9], glance: 17, sway: 0.3 },
  // the show-off: slaps the tile down and snaps the wrist away
  ryuji: { lean: 0.16, reach: 0.12, hold: 0.2, back: 0.3, lift: 0.07, flick: 1, carry: 1.2, left: 'table', gesture: ['tie', 12, 24, 2.2], glance: 6, sway: 0.8 },
  // neat and quick, both hands close to her tiles
  momo: { lean: 0.07, reach: 0.15, hold: 0.07, back: 0.28, lift: 0.04, flick: 0.1, carry: 1, left: 'table', gesture: ['hair', 7, 19, 1.8], glance: 8, sway: 1 },
  // restless: leaning in, fast hands
  kaito: { lean: 0.2, reach: 0.11, hold: 0.05, back: 0.24, lift: 0.05, flick: 0.5, carry: 1.25, left: 'table', gesture: ['neck', 6, 17, 2.4], glance: 5, sway: 1.3 },
  // the gentleman: upright, slow and exact
  tatsuo: { lean: 0.02, reach: 0.24, hold: 0.16, back: 0.6, lift: 0.025, flick: 0, carry: 0.72, left: 'table', gesture: ['lapel', 14, 28, 2.4], glance: 14, sway: 0.25 },
  // the shrine maiden in a hurry: quick, light hands, rings her bell
  michihime: { lean: 0.12, reach: 0.12, hold: 0.05, back: 0.26, lift: 0.05, flick: 0.4, carry: 1.2, left: 'table', gesture: ['bell', 5, 15, 1.6], glance: 6, sway: 1.1 },
};
// Where a gesture takes the left hand: [joint it is measured from, where
// the fingertips go from it (metres; x to the character's left, z
// forward), which way the fingers point, how much the head tilts to meet
// it, which way the elbow goes (#109: resting on the table for the chin
// and the cheek, up in front for the back of the neck, out to the side for
// the chest)]
const GESTURE = {
  chin: ['head', [0.03, 0.035, 0.12], [-0.35, 0.9, -0.1], 0.06, [0.15, -0.7, 0.7]],
  cheek: ['head', [0.085, 0.07, 0.07], [-0.2, 0.95, -0.1], 0.2, [0.3, -0.75, 0.6]],
  hair: ['head', [0.11, 0.13, 0.04], [-0.3, 0.9, -0.3], -0.08, [0.8, -0.2, 0.5]],
  neck: ['head', [0.07, 0.03, -0.085], [-0.6, 0.6, -0.5], -0.12, [0.5, 0.25, 0.8]],
  tie: ['spine', [0.0, 0.3, 0.15], [-0.7, 0.6, 0], 0, [0.8, -0.6, 0]],
  lapel: ['spine', [0.075, 0.27, 0.14], [-0.5, 0.8, 0], 0, [0.7, -0.7, -0.1]],
  bell: ['head', [0.12, 0.1, 0.01], [-0.3, 0.9, -0.2], -0.1, [0.8, -0.4, 0.4]],
};

const PARENT = { spine: 'hips', head: 'spine', armL: 'spine', foreL: 'armL', handL: 'foreL', armR: 'spine', foreR: 'armR', handR: 'foreR', thighL: 'hips', shinL: 'thighL', footL: 'shinL', thighR: 'hips', shinR: 'thighR', footR: 'shinR' };
// the joint (or tip) each bone points at
const CHILD = { hips: 'spine', spine: 'head', head: 'headTop', armL: 'foreL', foreL: 'handL', handL: 'handLTip', armR: 'foreR', foreR: 'handR', handR: 'handRTip', thighL: 'shinL', shinL: 'footL', footL: 'footLTip', thighR: 'shinR', shinR: 'footR', footR: 'footRTip' };
const ORDER = ['hips', 'spine', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
// The bones a clip moves at the table (the legs stay under it, the hips on
// the chair), and those of the right arm, which a tile in hand takes back
const CLIP_BONES = ['spine', 'spine1', 'chest', 'neck', 'head', 'shoulderL', 'armL', 'foreL', 'handL', 'shoulderR', 'armR', 'foreR', 'handR'];
const RIGHT_ARM = new Set(['shoulderR', 'armR', 'foreR', 'handR']);
// How much of each clip's head to take (the rest: the head keeps looking
// where it looked, whatever the clip does with the back). The finger wag
// bows the head; the others need theirs (hands on it, a fist pump).
const CLIP_HEAD = { burla: 0.2 };
// The grapple (#136): the clips it plays; where it happens (metres): v
// stands `out` behind their seat, w `apart` to v's left and `back` further
// out, and v lands with the hips `land` past where w's hand comes down
// (their legs clear of his feet); and when (seconds of the 'azote' clip)
// the hand gets to the neck and the throw comes down
const GRAPPLE_CLIPS = ['levantarse', 'azote', 'pecho'];
const GRAPPLE = { out: 0.42, apart: 0.55, back: 0.1, land: 0.9, grab: [0.5, 0.75], slam: [3.35, 3.6] };
// The long version, when the model also brings these: up onto the table
// ('saltar'), to the crowd ('saludar') and a dive from it onto the one on
// the floor ('plancha', its flight with the arms open). Where he lands
// (metres): across their chest, `chest` past their hips, his hips `pile`
// over the floor; how high the flight goes over the straight line, and how
// much flatter than the clip he flies and lies
const DIVE_CLIPS = ['saltar', 'saludar', 'plancha'];
// pitch: what the clip lacks to fly flat (it leans 47° at most, at 1.9 s)
const DIVE = { chest: 0.18, pile: 0.4, arc: 0.35, pitch: 0.75, edge: 2.5, from: 1.55, to: 1.9 };
const lerpAngle = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
const FWD = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// A rotation that takes y to d and z as near f as it can
const mB = new THREE.Matrix4();
function basis(d, f, out = new THREE.Quaternion()) {
  const y = d.clone().normalize();
  const x = y.clone().cross(f);
  if (x.lengthSq() < 1e-8) x.set(1, 0, 0);
  x.normalize();
  const z = x.clone().cross(y);
  return out.setFromRotationMatrix(mB.makeBasis(x, y, z));
}

// One character. own: the player's own, of which only the right forearm
// and hand are ever shown.
function makeRig(gltf, id, rel, own) {
  const root = gltf.scene;
  const style = STYLE[id];
  const side = SEAT_ANGLE[rel];
  root.scale.setScalar(SCALE);
  root.position.set(Math.sin(side) * SEAT_DIST, FLOOR, Math.cos(side) * SEAT_DIST);
  root.rotation.y = side + Math.PI; // facing the table
  root.updateMatrixWorld(true);
  const toLocal = root.matrixWorld.clone().invert();
  // a point given as the seat sees the table (x to its right, y up, z
  // towards itself, in world units; table3d's place()) → character space
  const seatPoint = (x, y, z) => V(x, y, z).applyAxisAngle(UP, side).applyMatrix4(toLocal);

  const bones = {};
  let mesh = null;
  root.traverse((o) => {
    if (o.isSkinnedMesh) mesh = o;
    else if (o.name) bones[o.name] = o;
  });
  // every bone's turn at rest (the extra ones of the new models stay so)
  const restQ = Object.values(bones).map((b) => [b, b.quaternion.clone()]);
  // matte like everything in the parlour, the texture's pixels kept sharp
  // (both faces where the model has them: the hair of the new ones)
  const { map, side: faces } = mesh.material;
  map.magFilter = THREE.NearestFilter;
  map.colorSpace = THREE.SRGBColorSpace;
  // the lamp hangs over the middle of the table and barely reaches the
  // seats: a little light of their own keeps the faces readable in the dark
  mesh.material = new THREE.MeshStandardMaterial({ map, side: faces, roughness: 0.9, metalness: 0, envMapIntensity: 0.2, emissive: 0xffe2c0, emissiveMap: map, emissiveIntensity: TUNING.light.people });
  mesh.castShadow = !own;
  mesh.frustumCulled = false; // the pose moves it away from its rest bounds
  if (own) {
    // only the pieces of the right forearm and hand (with smooth skin, the
    // triangles that weigh on them most: a vertex's first bone is its heaviest)
    const keep = new Set(['foreR', 'handR'].map((n) => mesh.skeleton.bones.indexOf(bones[n])));
    const skin = mesh.geometry.getAttribute('skinIndex');
    const index = mesh.geometry.index.array;
    const kept = [];
    for (let i = 0; i < index.length; i += 3) if (keep.has(skin.getX(index[i]))) kept.push(index[i], index[i + 1], index[i + 2]);
    mesh.geometry.setIndex(kept);
    root.visible = false;
  }

  // the rest pose: where every joint is and which way every bone points
  const rest = {};
  const place = (name) => {
    if (rest[name]) return rest[name];
    const parent = bones[name].parent;
    return (rest[name] = bones[name].position.clone().add(parent === root ? V(0, 0, 0) : place(parent.name)));
  };
  Object.keys(bones).forEach(place);
  const unbind = {};
  for (const name of ORDER) {
    const d0 = rest[CHILD[name]].clone().sub(rest[name]);
    unbind[name] = basis(d0, name.startsWith('foot') ? UP : FWD).invert();
  }
  const len = (a, b) => rest[a].distanceTo(rest[b]);
  const q = Object.fromEntries(ORDER.map((n) => [n, new THREE.Quaternion()])); // each bone's turn, in character space
  const at = Object.fromEntries(ORDER.map((n) => [n, V(0, 0, 0)])); // and where its joint is
  const tmpQ = new THREE.Quaternion();
  // points a bone along d, its front (the thumb's side of an arm) towards f
  function aim(name, d, f) {
    basis(d, f, q[name]).multiply(unbind[name]);
    const parent = PARENT[name];
    if (parent) {
      at[name].copy(rest[name]).sub(rest[parent]).applyQuaternion(q[parent]).add(at[parent]);
      bones[name].quaternion.copy(tmpQ.copy(q[parent]).invert()).multiply(q[name]);
    } else bones[name].quaternion.copy(q[name]);
  }
  const jointAt = (name, parent) => rest[name].clone().sub(rest[parent]).applyQuaternion(q[parent]).add(at[parent]);

  // ------------------------------------------------------------ arms
  const upper = len('armR', 'foreR');
  const fore = len('foreR', 'handR');
  const hand = len('handR', 'handRTip');
  // What an arm can do (#109): the pieces are rigid, so past these they go
  // through each other. The elbow never closes under MIN_ELBOW; the
  // forearm turns on its axis (the hand's palm up or down) at most MAX_ROLL
  // away from where the elbow's hinge leaves it; the wrist bends at most
  // MAX_FLEX towards the palm or the back of the hand, and MAX_DEVIATE
  // towards the thumb or the little finger.
  const MIN_ELBOW = THREE.MathUtils.degToRad(42);
  const MAX_ROLL = THREE.MathUtils.degToRad(80);
  const MAX_FLEX = THREE.MathUtils.degToRad(70);
  const MAX_DEVIATE = THREE.MathUtils.degToRad(25);
  const ROLL_SPEED = 5; // radians per second
  const FLEX_SPEED = 9;
  const minReach = Math.sqrt(upper * upper + fore * fore - 2 * upper * fore * Math.cos(MIN_ELBOW));
  const smooth01 = (x, a, b) => ease((x - a) / (b - a));
  // Which way each elbow points and how far each forearm is turned, eased
  // frame to frame: a quick change (the hand setting off, the thumb asked
  // for crossing the forearm) turns them round fast but never in one jump.
  // armDt: the frame's time, set by step().
  const armWas = { L: null, R: null };
  let armDt = 0;
  // Shoulder s, wrist w: the elbow bends towards pole, or towards pole2
  // while the arm points nearly along pole (there the way it bends is
  // undecided and would spin round). The hand points along fingers, its
  // thumb as near thumb as the forearm can turn.
  function arm(s, wrist, pole, pole2, fingers, thumb) {
    const S = jointAt(`arm${s}`, 'spine');
    const to = wrist.clone().sub(S);
    const c = clamp(to.length(), minReach, upper + fore - 0.004);
    to.normalize();
    const along = (upper * upper + c * c - fore * fore) / (2 * c);
    const out = Math.sqrt(Math.max(0, upper * upper - along * along));
    const b1 = pole.clone().normalize();
    b1.addScaledVector(to, -b1.dot(to));
    const b2 = pole2.clone().normalize();
    b2.addScaledVector(to, -b2.dot(to));
    const k = 1 - smooth01(b1.length(), 0.25, 0.6); // (the length: the sine between arm and pole)
    const bend = b1.normalize().multiplyScalar(1 - k).addScaledVector(b2.normalize(), k).normalize();
    const was = armWas[s];
    const follow = 1 - Math.exp(-armDt * 22);
    // (no time gone by, nothing moves: a frame drawn twice)
    if (was) {
      bend.lerp(was.bend, 1 - follow);
      bend.addScaledVector(to, -bend.dot(to)).normalize();
    }
    const elbow = S.clone().addScaledVector(to, along).addScaledVector(bend, out);
    const W = S.clone().addScaledVector(to, c);
    const foreDir = W.clone().sub(elbow).normalize();
    // (the arm's front faces the way the elbow folds, steady even when straight)
    aim(`arm${s}`, elbow.clone().sub(S), bend.clone().negate());
    // The forearm's front as the hinge leaves it (the inner side of the
    // elbow), turned towards the thumb asked for, within MAX_ROLL; the
    // turn fades out when the thumb lies along the forearm (undecided).
    const hinge = bend.clone().negate().addScaledVector(foreDir, bend.dot(foreDir)).normalize();
    const want = thumb.clone().normalize();
    want.addScaledVector(foreDir, -want.dot(foreDir));
    const sure = smooth01(want.length(), 0.1, 0.4);
    want.normalize();
    let roll = clamp(Math.atan2(hinge.clone().cross(want).dot(foreDir), hinge.dot(want)), -MAX_ROLL, MAX_ROLL) * sure;
    // (the forearm turns on its axis at most ROLL_SPEED)
    if (was) roll = was.roll + clamp((roll - was.roll) * follow, -ROLL_SPEED * armDt, ROLL_SPEED * armDt);
    const front = hinge.applyAxisAngle(foreDir, roll);
    aim(`fore${s}`, foreDir, front);
    // the wrist: the hand turns with the forearm and bends within its limits
    const side = foreDir.clone().cross(front); // the palm's (or the back's) normal
    // (as the elbow, the fingers asked for are eased: the hand gets to a new
    // bend quickly, not at once)
    const f = fingers.clone().normalize();
    if (was) f.lerp(was.fingers, 1 - follow).normalize();
    const deviate = clamp(Math.asin(clamp(f.dot(front), -1, 1)), -MAX_DEVIATE, MAX_DEVIATE);
    let flex = Math.atan2(f.dot(side), f.dot(foreDir));
    // fingers asked to point back along the forearm: bent the way it was
    // already bending, not flipped to the other side from one frame to the next
    if (was && Math.abs(flex) > Math.PI / 2 && was.flex * flex < 0) flex = -flex;
    flex = clamp(flex, -MAX_FLEX, MAX_FLEX);
    if (was) flex = was.flex + clamp(flex - was.flex, -FLEX_SPEED * armDt, FLEX_SPEED * armDt);
    const handDir = foreDir.clone().multiplyScalar(Math.cos(flex)).addScaledVector(side, Math.sin(flex))
      .multiplyScalar(Math.cos(deviate)).addScaledVector(front, Math.sin(deviate));
    armWas[s] = { bend: bend.clone(), roll, fingers: f.clone(), flex };
    aim(`hand${s}`, handDir, front);
    return S.distanceTo(wrist) - (upper + fore); // how far out of reach (negative: within)
  }
  // the wrist that puts the fingertips on a point, coming from above
  const wristFor = (point, fingers) => point.clone().addScaledVector(fingers, -hand * 0.8).add(V(0, 0.012, 0));

  // --------------------------------------------------------- the pose
  const hip = V(0, (HIP_Y - FLOOR) / SCALE, 0);
  // the right hand: resting on the rail by the end of the hand row, or
  // (own) out of sight under the bottom of the screen
  const restR = own ? seatPoint(11, -2, 21) : seatPoint(6.3, 1.25, 15.7);
  const restL = style.left === 'lap' ? V(0.1, hip.y + 0.09, 0.2) : seatPoint(-6.3, 1.25, 15.7);
  const flatFingers = V(0.18, -0.05, 1).normalize(); // lying on the rail, a little turned in
  const gripFingers = V(0.1, -0.85, 0.5).normalize(); // over a tile: from above, reaching forward
  const ownFingers = V(0.35, -0.55, 0.75).normalize();
  const raiseFingers = V(-0.15, 1, 0.35).normalize(); // holding a tile up high
  const look = V(0, -0.5, 1).normalize(); // where the face points, smoothed
  const downAtHand = seatPoint(-1, 0.6, 9);
  const headAt = () => at.head;
  // a small repeatable source of chance, so a scene looks the same every run
  let seed = (rel + 1) * 7919 + id.length * 104729;
  const chance = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

  const play = { on: null, w: 0, grip: restR.clone(), t: 0 };
  const attention = { obj: null, point: V(0, 0, 1), left: 0 };
  let glanceIn = style.glance * (0.5 + chance());
  const gesture = { name: style.gesture[0], wait: style.gesture[1] + rel * 1.7, every: style.gesture[2], length: style.gesture[3], t: -1 };
  let time = rel * 1.3;
  let leanNow = style.lean;
  let clear = 0; // 0: hands on the rail; 1: off the table, sitting back (hands being shown)
  let clearGoal = 0;
  const lapR = V(-0.11, hip.y + 0.09, 0.2);
  const lapL = V(0.11, hip.y + 0.09, 0.2);
  let twistNow = 0;

  function step(dt) {
    time += dt;
    armDt = dt;
    mesh.material.emissiveIntensity = TUNING.light.people;
    // ---- the tile in hand: reach it, go with it, let go, come back
    let w = 0;
    let lift = 0;
    let flick = 0;
    const p = play.on;
    if (p) {
      p.t += dt;
      const end = p.lead + p.dur + p.hold;
      if (p.t <= end) {
        // sets off so as to be on the tile right when it starts to move
        const u = (p.t - (p.lead - p.reach)) / p.reach;
        w = p.w0 + (1 - p.w0) * ease(u);
        lift = Math.sin(Math.PI * clamp(u, 0, 1)) * (1 - p.w0);
      } else {
        const u = (p.t - end) / p.back;
        w = 1 - ease(u);
        lift = Math.sin(Math.PI * clamp(u, 0, 1));
        flick = Math.sin(Math.PI * clamp(u * 1.6, 0, 1)) * style.flick;
        if (u >= 1) play.on = null;
      }
      if (p.t <= end + 0.05) {
        const target = p.obj.position.clone().applyMatrix4(toLocal);
        // snaps to the tile while it travels (it moves fast), eases otherwise
        play.grip.lerp(target, p.t > p.lead ? 1 : 1 - Math.exp(-dt * 40));
      }
    }
    play.w = w;
    if (own) {
      root.visible = w > 0.01;
      if (!root.visible) return;
      // no body: the forearm comes in from under the screen's edge
      const fingers = ownFingers;
      const wrist = restR.clone().lerp(wristFor(play.grip, fingers), w);
      wrist.y += lift * style.lift;
      // the forearm, from the elbow: in from the right of the screen, as the
      // player sees their own arm
      const dir = V(0.62, 0.12 + flick * 0.25, 0.78).normalize();
      bones.armR.quaternion.identity();
      bones.spine.quaternion.identity();
      bones.hips.quaternion.identity();
      q.armR.identity();
      at.armR.copy(wrist).addScaledVector(dir, -fore).sub(rest.foreR).add(rest.armR);
      bones.armR.position.copy(at.armR).sub(rest.armR).add(bones.armR.userData.home);
      aim('foreR', dir, V(1, 0.3, 0));
      aim('handR', fingers.clone().add(V(0, flick * 0.5, 0)), V(1, 0.2, 0));
      return;
    }

    // ---- the body
    const breath = Math.sin(time * 1.9) * 0.008;
    const sway = Math.sin(time * 0.37 + rel) * 0.012 * style.sway;
    const raising = !!(p && p.kind === 'riichi');
    const far = w > 0 && !raising ? clamp((jointAt('armR', 'spine').distanceTo(wristFor(play.grip, gripFingers)) - (upper + fore) * 0.9) / 0.3, 0, 1) : 0;
    clear += (clearGoal - clear) * (1 - Math.exp(-dt * 6));
    leanNow += (style.lean - clear * (0.12 + Math.max(0, style.lean)) + far * w * 0.5 - leanNow) * (1 - Math.exp(-dt * 12));
    twistNow += (far * w * 0.3 - twistNow) * (1 - Math.exp(-dt * 12));
    at.hips.copy(hip);
    bones.hips.position.copy(hip);
    aim('hips', UP, FWD);
    const lean = leanNow + breath;
    aim('spine', V(sway, Math.cos(lean), Math.sin(lean)), V(Math.sin(twistNow), 0, Math.cos(twistNow)));

    // ---- the left hand: waiting, or at its gesture
    let g = 0;
    gesture.wait -= dt;
    if (gesture.wait <= 0 && gesture.t < 0 && !reaction.clip) {
      gesture.t = 0;
      gesture.wait = gesture.every * (0.8 + 0.4 * chance());
    }
    if (gesture.t >= 0) {
      gesture.t += dt;
      g = Math.min(ease(gesture.t / 0.6), ease((gesture.length - gesture.t) / 0.6));
      if (gesture.t >= gesture.length) gesture.t = -1;
    }
    const [from, offset, gFingers, tilt, gPole] = GESTURE[gesture.name];

    // ---- the head: at the tile in hand, at what just happened on the
    // table, a glance at someone, or down at the hand
    let target = downAtHand;
    if (w > 0.25) target = play.grip;
    else if (attention.left > 0) {
      attention.left -= dt;
      if (attention.obj) attention.point.copy(attention.obj.position).applyMatrix4(toLocal);
      target = attention.point;
    }
    glanceIn -= dt;
    if (glanceIn < 0) {
      glanceIn = style.glance * (0.6 + 0.8 * chance());
      const who = [1, 2, 3][Math.floor(chance() * 3)];
      // the face of the player `who` seats round
      const a = SEAT_ANGLE[who];
      attention.obj = null;
      attention.point.set(-Math.sin(a) * SEAT_DIST / SCALE, hip.y + 0.6, (1 - Math.cos(a)) * SEAT_DIST / SCALE);
      attention.left = 1.1 + chance();
    }
    const head = jointAt('head', 'spine');
    const want = target.clone().sub(head).normalize();
    want.y = clamp(want.y, -0.42, raising && w > 0.25 ? 0.55 : 0.3);
    want.x = clamp(want.x, -0.8, 0.8);
    want.z = Math.max(want.z, 0.35);
    look.lerp(want.normalize(), 1 - Math.exp(-dt * 7)).normalize();
    const headUp = V(g * tilt + Math.sin(time * 0.23 + rel * 2) * 0.02 * style.sway, 1, 0);
    aim('head', headUp.addScaledVector(look, -headUp.dot(look)), look);

    // ---- arms
    // a riichi tile held up high (cinema.js): the fingers point up, the
    // tile shown to the table
    const shoulderR = jointAt('armR', 'spine');
    const up = raising ? ease((play.grip.y - shoulderR.y) / (upper + fore) * 2.5) : 0;
    const holdFingers = gripFingers.clone().lerp(raiseFingers, up).normalize();
    // (held up, the fingers pinch it from behind and below, not through its face)
    const gripWrist = wristFor(play.grip, holdFingers).addScaledVector(V(0, -0.45, -1).normalize(), up * 0.035);
    const wristR = restR.clone().lerp(lapR, clear).lerp(gripWrist, w);
    wristR.y += lift * style.lift * (1 - up) + breath * 0.3;
    const fingersR = flatFingers.clone().lerp(holdFingers, w).add(V(0, flick * 0.9, 0)).normalize();
    // (the elbow out, down and back; forward and down when the hand goes up
    // to the face or over the head)
    arm('R', wristR, V(-0.7, -0.6, -0.3), V(-0.35, -0.55, 0.75), fingersR, V(1, 0, 0).lerp(V(0.8, 0.3, -0.4), w));
    // (the fingertips on the point, the wrist below them: not the fist in the face)
    const gesturePoint = (from === 'head' ? headAt() : at.spine).clone().add(V(...offset).applyQuaternion(q[from]))
      .addScaledVector(V(...gFingers).normalize(), -hand * 0.9);
    const wristL = restL.clone().lerp(lapL, clear).lerp(gesturePoint, g);
    wristL.y += Math.sin(Math.PI * g) * 0.04 + breath * 0.3 + (g > 0.9 ? Math.sin(time * 9) * 0.004 : 0);
    const lapFingers = style.left === 'lap' ? V(-0.3, -0.2, 0.9) : V(-0.18, -0.05, 1);
    arm('L', wristL, V(0.7, -0.6, -0.3).lerp(V(...gPole), g), V(0.35, -0.55, 0.75), lapFingers.normalize().lerp(V(...gFingers).normalize(), g).normalize(), V(-1, 0, 0).lerp(V(-0.4, 0, -0.9), g));
  }

  // ---- legs: set once, they stay under the table
  for (const b of ORDER) bones[b].userData.home = bones[b].position.clone();
  if (!own) {
    at.hips.copy(hip);
    aim('hips', UP, FWD);
    for (const s of ['L', 'R']) {
      const out = s === 'L' ? 1 : -1;
      aim(`thigh${s}`, V(out * 0.12, -0.04, 1), UP);
      const knee = jointAt(`shin${s}`, `thigh${s}`);
      const shin = len(`shin${s}`, `foot${s}`);
      // shins as upright as the floor allows, feet tucked back otherwise
      const drop = knee.y - rest[`foot${s}`].y - 0.01;
      const tuck = Math.acos(clamp(drop / shin, 0, 1));
      aim(`shin${s}`, V(0, -Math.cos(tuck), -Math.sin(tuck)), FWD);
      aim(`foot${s}`, V(out * 0.1, -0.3, 1), UP);
    }
  }

  // ---- clips (the new models): each one's quaternion tracks, by bone
  const clips = {};
  if (!own) {
    for (const a of gltf.animations) {
      const tracks = {};
      for (const t of a.tracks) {
        const [name, prop] = t.name.split('.');
        if (prop === 'quaternion' && (CLIP_BONES.includes(name) || name === 'hips')) tracks[name] = t.createInterpolant();
      }
      clips[a.name] = { name: a.name, tracks, duration: a.duration };
    }
  }
  const reaction = { clip: null, t: 0, wait: 0 };
  const fromQ = new THREE.Quaternion();
  const clipQ = new THREE.Quaternion();
  const hipsQ = new THREE.Quaternion();
  const sample = (track, t, out) => out.fromArray(track.evaluate(t));
  // the clip over the pose step() just set, by how far into it they are
  function layer(dt, w) {
    if (!reaction.clip) return;
    if (reaction.wait > 0) {
      reaction.wait -= dt;
      return;
    }
    const c = reaction.clip;
    reaction.t += dt;
    if (reaction.t >= c.duration) {
      reaction.clip = null;
      return;
    }
    const r = Math.min(ease(reaction.t / 0.4), ease((c.duration - reaction.t) / 0.6));
    // the clip's own frames, or a few a second (the lab's tuning)
    const fps = TUNING.people.clipFps;
    const t = fps > 0 ? Math.floor(reaction.t * fps) / fps : reaction.t;
    // (the torso as the clip has it in the room: its hips' turn goes into
    // the spine, the hips themselves stay on the chair)
    if (c.tracks.hips) sample(c.tracks.hips, t, hipsQ);
    else hipsQ.identity();
    for (const name of CLIP_BONES) {
      const bone = bones[name];
      if (!bone) continue;
      if (c.tracks[name]) sample(c.tracks[name], t, clipQ);
      else clipQ.identity();
      if (name === 'spine') clipQ.premultiply(hipsQ);
      let k = RIGHT_ARM.has(name) ? r * (1 - w) : r;
      if (name === 'head') {
        // (the head as step() turned it, in the room, under the back as it now is)
        fromQ.identity();
        for (let p = bone.parent; p && p !== root; p = p.parent) fromQ.premultiply(p.quaternion);
        bone.quaternion.copy(fromQ.invert()).multiply(q.head);
        k *= CLIP_HEAD[c.name] ?? 1;
      }
      bone.quaternion.slerp(clipQ, k);
    }
  }

  // ---- the whole body, for a cinematic (#136): one of the model's clips
  // played head to toe (the hips too) wherever the cinematic puts it; or
  // standing, held up by someone, thrown down and lying on the floor.
  // Meanwhile step() leaves it alone, and giveBack() puts everything back.
  const whole = {};
  for (const a of gltf.animations) {
    const tracks = a.tracks.map((t) => {
      const [name, prop] = t.name.split('.');
      return [bones[name], prop, t.createInterpolant()];
    }).filter(([b, prop]) => b && (prop === 'quaternion' || prop === 'position'));
    whole[a.name] = { tracks, duration: a.duration };
  }
  let saved = null;
  function takeOver() {
    if (saved) return;
    saved = { pos: root.position.clone(), quat: root.quaternion.clone(), visible: root.visible, bones: Object.values(bones).map((b) => [b, b.position.clone(), b.quaternion.clone()]) };
    reaction.clip = null;
    play.on = null;
    gesture.t = -1;
    root.visible = true;
  }
  function giveBack() {
    if (!saved) return;
    root.position.copy(saved.pos);
    root.quaternion.copy(saved.quat);
    root.visible = saved.visible;
    for (const [b, p, r] of saved.bones) {
      b.position.copy(p);
      b.quaternion.copy(r);
    }
    saved = null;
    armWas.L = armWas.R = null;
  }
  // the clip `name` at t seconds, the root (the feet) at `at` (world)
  // turned yaw; inPlace: the hips kept over `at` instead (the clip walks);
  // hipsAt: the hips right there (world), whatever the clip does with them;
  // pitch: tipped forward that much more (radians: a dive)
  const pitchQ = new THREE.Quaternion();
  function perform(name, t, at, yaw, { inPlace = false, sink = 0, hipsAt = null, pitch = 0 } = {}) {
    const c = whole[name];
    if (!c) return;
    takeOver();
    const tt = clamp(t, 0, c.duration);
    for (const [b, prop, track] of c.tracks) b[prop].fromArray(track.evaluate(tt));
    root.quaternion.setFromAxisAngle(UP, yaw).multiply(pitchQ.setFromAxisAngle(V(1, 0, 0), pitch));
    const h = bones.hips.position;
    if (hipsAt) root.position.copy(hipsAt).sub(h.clone().multiplyScalar(SCALE).applyQuaternion(root.quaternion));
    else {
      root.position.copy(at);
      if (inPlace) root.position.sub(V(h.x, 0, h.z).applyAxisAngle(UP, yaw).multiplyScalar(SCALE));
    }
    root.position.y += sink;
    root.updateMatrixWorld(true);
  }
  // Standing straight, the root (the feet) at `feet` (world) turned yaw,
  // then tipped by tilt (a world rotation: lying, thrown down). kick: the
  // legs kicking in the air; grab: a world point both hands hold on to (the
  // hand at the neck); limp: lying, arms spread out on the floor.
  function dangle(dt, { feet, yaw, tilt = null, kick = 0, grab = null, limp = 0 }) {
    takeOver();
    time += dt;
    armDt = dt;
    root.position.copy(feet);
    root.quaternion.setFromAxisAngle(UP, yaw);
    if (tilt) root.quaternion.premultiply(tilt);
    root.updateMatrixWorld(true);
    for (const [b, r] of restQ) b.quaternion.copy(r);
    at.hips.copy(rest.hips);
    bones.hips.position.copy(bones.hips.userData.home);
    aim('hips', UP, FWD);
    const writhe = Math.sin(time * 6) * 0.12 * kick;
    // (the back arched and the head thrown back, choking)
    aim('spine', V(writhe * 0.4, 1, -0.1 * (1 - limp)), FWD);
    aim('head', V(writhe * 0.3, 1, -0.5 * (1 - limp)), V(0, 0.4, 1));
    for (const s of ['L', 'R']) {
      const out = s === 'L' ? 1 : -1;
      const ph = Math.sin(time * 12 + (s === 'L' ? 0 : 2.4));
      aim(`thigh${s}`, V(out * (0.07 + 0.12 * limp), -1, 0.05 + 0.3 * kick * ph), FWD);
      aim(`shin${s}`, V(0, -1, -0.05 - 0.4 * kick * (1 + ph)), FWD);
      aim(`foot${s}`, V(out * 0.1, -0.5 + 0.5 * limp, 1), UP);
    }
    const toHere = root.matrixWorld.clone().invert();
    for (const s of ['L', 'R']) {
      const out = s === 'L' ? 1 : -1;
      const S = jointAt(`arm${s}`, 'spine');
      const spread = S.clone().add(V(out * 0.5, -0.12, -0.08));
      const wrist = grab ? grab.clone().applyMatrix4(toHere).add(V(out * 0.04, -0.04, -0.03)).lerp(spread, limp) : spread;
      const fingers = V(-out * 0.2, 0.7, 0.6).lerp(V(out, -0.1, 0.2), limp).normalize();
      arm(s, wrist, V(out * 0.8, -0.5, -0.1), V(out * 0.35, -0.55, 0.75), fingers, V(-out, 0.3, 0).lerp(V(0, 0, 1), limp));
    }
  }

  return {
    root,
    id,
    own,
    style,
    step(dt) {
      if (saved) return;
      step(dt);
      if (!own) layer(dt, play.w);
    },
    // the whole body, for a cinematic (#136): see perform() and dangle()
    has: (name) => !!whole[name],
    perform,
    dangle,
    giveBack,
    // where a clip puts the hips at t (character space, metres)
    clipHips(name, t) {
      const c = whole[name];
      const hips = c && c.tracks.find(([b, prop]) => b === bones.hips && prop === 'position');
      return hips ? V(...hips[2].evaluate(clamp(t, 0, c.duration))) : rest.hips.clone();
    },
    // standing at rest: how high the neck (the head's joint) and the hips are (metres)
    neckHeight: rest.head.y,
    hipHeight: rest.hips.y,
    handWorld: (out = V(0, 0, 0)) => bones.handR.getWorldPosition(out),
    hipsWorld: (out = V(0, 0, 0)) => bones.hips.getWorldPosition(out),
    // plays one of the model's clips (if it has it), after wait seconds
    react(name, wait = 0) {
      if (!clips[name]) return;
      reaction.clip = clips[name];
      reaction.t = 0;
      reaction.wait = wait;
      gesture.t = -1;
    },
    // a tile this character moves: the hand goes to it during waitMs (it
    // has not set off yet), travels with it for durMs and comes back
    play(obj, waitMs, durMs, kind) {
      const lead = Math.max(0, waitMs) / 1000;
      play.on = {
        obj, kind, t: 0, lead, dur: durMs / 1000, w0: play.w,
        reach: clamp(lead, 0.06, style.reach),
        // a drawn tile is let go at once; a discard is pressed down a moment
        hold: kind === 'discard' || kind === 'riichi' ? Math.max(style.hold, own ? 0.12 : 0) : 0.03,
        back: style.back,
      };
      if (play.w < 0.05) play.grip.copy(obj.position).applyMatrix4(toLocal);
    },
    // hands off the table and sitting back, so nothing covers the tiles
    // laid on it; gone altogether when the camera stands where they sit
    setClear(on, hidden) {
      clearGoal = on ? 1 : 0;
      // a tile still in hand is let go at once: the arm comes back now
      if (on && play.on) play.on.t = Math.max(play.on.t, play.on.lead + play.on.dur + play.on.hold);
      if (!own) root.visible = !hidden;
    },
    // where the head and the right shoulder are, in the world, and how long
    // the arm is (for the cinematics' cameras, cinema.js)
    headWorld: (out = V(0, 0, 0)) => bones.head.getWorldPosition(out),
    shoulderWorld: (out = V(0, 0, 0)) => bones.armR.getWorldPosition(out),
    armLength: (upper + fore) * SCALE,
    // something to follow with the eyes for a moment (a tile on its way)
    attend(obj, secs) {
      attention.obj = obj;
      attention.left = secs;
    },
    dispose() {
      root.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.map.dispose();
      mesh.material.dispose();
    },
  };
}

export function createCharacters(world) {
  const group = new THREE.Group();
  world.scene.add(group);
  const loader = new GLTFLoader();
  const rigs = [null, null, null, null]; // by relative seat (0 = the player)
  let cast = [null, null, null, null];
  let urls = [null, null, null, null]; // the model each one wears (js/models.js)
  let ready = Promise.resolve();
  let generation = 0;
  let revealing = { on: false, hide: null };
  // the broadcast view (#87): the player's own character sits whole at the
  // table too, not just its forearm
  let wholeSelf = false;

  world.onTick((dt) => {
    if (!group.visible) return;
    for (const r of rigs) if (r) r.step(dt);
  });

  const chairHome = world.chairs.map((c) => c.position.clone());
  const moveChairs = (on) => world.chairs.forEach((c, i) => {
    const h = chairHome[i];
    const k = on ? CHAIR_DIST / Math.hypot(h.x, h.z) : 1;
    c.position.set(h.x * k, h.y, h.z * k);
  });

  return {
    get ready() {
      return ready;
    },
    // who sits where: character ids by relative seat (0 = the player,
    // whose character only lends its forearm). Loads what changed.
    setCast(ids) {
      const next = ids.map((id) => (id ? characterId(id) : null));
      const nextUrls = next.map((id) => (id ? modelUrl(id) : null));
      if (nextUrls.every((u, i) => u === urls[i]) && !(rigs[0] && rigs[0].own !== !wholeSelf)) return ready;
      const mine = ++generation;
      const changed = nextUrls.map((u, i) => u !== urls[i] || (i === 0 && !!rigs[0] && rigs[0].own !== !wholeSelf));
      cast = next;
      urls = nextUrls;
      ready = Promise.all(next.map(async (id, rel) => {
        if (!changed[rel]) return;
        const gltf = id ? await loader.loadAsync(nextUrls[rel]) : null;
        if (mine !== generation) return;
        if (rigs[rel]) rigs[rel].dispose();
        rigs[rel] = gltf ? makeRig(gltf, id, rel, rel === 0 && !wholeSelf) : null;
        if (rigs[rel]) {
          group.add(rigs[rel].root);
          rigs[rel].setClear(revealing.on, revealing.on && rel === revealing.hide);
        }
      })).then(() => {
        if (mine === generation) moveChairs(group.visible);
      });
      return ready;
    },
    // the broadcast view: the player's own character whole (or back to its forearm)
    setWholeSelf(on) {
      wholeSelf = !!on;
      return this.setCast(cast);
    },
    setVisible(on) {
      group.visible = on;
      moveChairs(on && rigs.some(Boolean));
    },
    // The player at relative seat rel moves a tile (obj): its hand goes
    // with it. The others look at a discard when it lands.
    play(rel, kind, obj, waitMs, durMs) {
      if (!group.visible) return;
      if (rigs[rel]) rigs[rel].play(obj, waitMs, durMs, kind);
      if (kind !== 'discard' && kind !== 'riichi') return;
      rigs.forEach((r, i) => {
        if (r && i !== rel && (i !== 0 || wholeSelf)) r.attend(obj, (waitMs + durMs) / 1000 + 0.9);
      });
    },
    // the player at rel reacts with a clip of their model, if it has it
    // ('ganar', 'perder'…), after wait seconds
    react(rel, name, wait = 0) {
      if (group.visible && rigs[rel] && !rigs[rel].own) rigs[rel].react(name, wait);
    },
    // the models worn changed (js/models.js): loads them again
    refresh() {
      return this.setCast(cast);
    },
    // how fast this seat's tiles travel, against the table's speed
    pace: (rel) => (group.visible && rigs[rel] ? rigs[rel].style.carry : 1),
    // Hands are being shown on the table (a win, a draw): everybody takes
    // theirs off it and sits back. hide: the relative seat the camera
    // looks from (it would be inside that character), or null.
    reveal(on, hide = null) {
      revealing = { on, hide };
      rigs.forEach((r, i) => r && r.setClear(on, on && i === hide));
    },
    seated: (rel) => group.visible && !!rigs[rel],
    // a whole character sits at rel (not the player's own forearm): its
    // head, right shoulder and arm length for the cinematics, or null
    body(rel) {
      const r = group.visible && rigs[rel];
      if (!r || r.own) return null;
      return { head: r.headWorld(), shoulder: r.shoulderWorld(), arm: r.armLength };
    },
    // the model at rel brings what the grapple needs (#136)
    grapples: (rel) => group.visible && !!rigs[rel] && GRAPPLE_CLIPS.every((c) => rigs[rel].has(c)),
    // The grapple (#136, cinema.js): the player at w gets up, grabs the one
    // at v (who dealt in), lifts them by the neck and throws them down on
    // the floor beside the table, behind v's chair. Each beat poses both
    // at a moment of its clip (seconds); end() sits them back down.
    grapple(w, v) {
      if (!this.grapples(w) || !rigs[v]) return null;
      // (looked up every time: the player's own may be loaded again, whole)
      const body = (rel) => (rigs[rel] && !rigs[rel].own ? rigs[rel] : null);
      const W = () => rigs[w];
      const a = SEAT_ANGLE[v];
      const out = V(Math.sin(a), 0, Math.cos(a));
      const along = V(Math.cos(a), 0, -Math.sin(a)); // v's right as they sit
      // v stands out behind their chair, facing w, who has them on his right
      // and faces the table
      const spot = out.clone().multiplyScalar(SEAT_DIST + GRAPPLE.out * SCALE).setY(FLOOR);
      const wAt = spot.clone().addScaledVector(along, -GRAPPLE.apart * SCALE).addScaledVector(out, GRAPPLE.back * SCALE);
      const wYaw = a + Math.PI;
      const vYaw = Math.atan2(-along.x, -along.z);
      const tiltAxis = UP.clone().cross(along).normalize();
      const sw = SEAT_ANGLE[w];
      const seat = V(Math.sin(sw) * SEAT_DIST, FLOOR, Math.cos(sw) * SEAT_DIST);
      // getting up: the clip's chair is higher than ours
      const sitting = W().clipHips('levantarse', 0).y;
      const chair = world.chairs[v];
      const chairShown = chair.visible;
      chair.visible = false;
      // where the hand comes down and v lands, lying (the hips, on the floor)
      W().perform('azote', GRAPPLE.slam[1], wAt, wYaw);
      const landing = W().handWorld().addScaledVector(along, GRAPPLE.land * SCALE).setY(FLOOR + 0.13 * SCALE);
      let last = null;
      let hips0 = null;
      // jolt: how hard they are hit lying there (the dive)
      const victim = (t, jolt = 0) => {
        const dt = last === null ? 0 : Math.max(0, t - last);
        last = t;
        const B = body(v);
        if (!B) return;
        const [g0, g1] = GRAPPLE.grab;
        const [s0, s1] = GRAPPLE.slam;
        const hand = W().handWorld();
        if (t < s0) {
          // standing, then hanging from the hand at the neck
          const held = hand.clone().addScaledVector(along, 0.07 * SCALE).add(V(0, -B.neckHeight * SCALE, 0));
          held.y = Math.max(FLOOR, held.y);
          const feet = spot.clone().lerp(held, ease((t - g0) / (g1 - g0)));
          B.dangle(dt, { feet, yaw: vYaw, kick: clamp((feet.y - FLOOR) / (0.08 * SCALE), 0, 1), grab: hand });
          hips0 = null;
          return;
        }
        // thrown down on the back, the head away from w
        if (!hips0) hips0 = B.hipsWorld();
        const k = clamp((t - s0) / (s1 - s0), 0, 1) ** 2;
        const hips = hips0.clone().lerp(landing, k);
        const after = clamp((t - s1) / 0.3, 0, 1);
        hips.y += Math.sin(Math.PI * after) * 0.05 * SCALE - jolt * 0.04 * SCALE;
        const tilt = new THREE.Quaternion().setFromAxisAngle(tiltAxis, (k * Math.PI) / 2);
        const feet = hips.clone().sub(V(0, B.hipHeight * SCALE, 0).applyQuaternion(tilt));
        B.dangle(dt, { feet, yaw: vYaw, tilt, grab: k < 1 ? hand : null, limp: Math.max(k * 0.5, after) * (1 - jolt * 0.6), kick: jolt });
      };
      const down = GRAPPLE.slam[1] + 1; // v lying still
      // the dive: from the table's edge on v's side, across v's chest
      const dives = DIVE_CLIPS.every((c) => W().has(c));
      const chest = landing.clone().addScaledVector(along, DIVE.chest * SCALE);
      const edge = TABLE / 2 - DIVE.edge;
      const perch = out.clone().multiplyScalar(edge).addScaledVector(along, clamp(chest.dot(along), -edge, edge)).setY(0);
      const dir = chest.clone().sub(perch).setY(0).normalize();
      const dYaw = Math.atan2(dir.x, dir.z);
      const hYaw = Math.atan2(perch.x - wAt.x, perch.z - wAt.z);
      const pile = chest.clone().setY(FLOOR + DIVE.pile * SCALE);
      let flyFrom = null;
      return {
        // world points for the cameras; m: world units per metre
        spot, wAt, landing, along, out, m: SCALE,
        head: (who) => (who === 'w' ? W() : rigs[v] || W()).headWorld(),
        arm: (who) => (who === 'w' ? W() : body(v) || W()).armLength,
        // w gets up from his chair (v still sitting)
        rise(t) {
          const sink = (HIP_Y - FLOOR - sitting * SCALE) * (1 - ease((t - 1.3) / 1.5));
          W().perform('levantarse', t, seat, sw + Math.PI, { inPlace: true, sink });
        },
        // w already beside v's chair, about to grab (v still sitting)
        ready(t) {
          W().perform('azote', t, wAt, wYaw);
        },
        // the grab, the lift and the throw
        wrestle(t) {
          W().perform('azote', t, wAt, wYaw);
          victim(t);
        },
        // w pounds his chest over v on the floor, turned half to them
        pound(t) {
          W().perform('pecho', t, wAt, wYaw - Math.PI / 4, { inPlace: true });
          victim(down);
        },
        // the long version: the dive from the table (when the model has it)
        dives, perch, chest, dir,
        hips: () => W().hipsWorld(),
        // up onto the table (the clip jumps on the spot: carried there)
        hop(t) {
          const at = wAt.clone().lerp(perch, ease((t - 0.45) / 0.6));
          at.y = FLOOR + (perch.y - FLOOR) * ease((t - 0.5) / 0.55);
          W().perform('saltar', t, at, lerpAngle(wYaw, hYaw, ease((t - 0.1) / 0.4)), { inPlace: true });
          victim(down);
        },
        // up there, both arms up to the crowd, turning to v
        cheer(t) {
          W().perform('saludar', t, perch, lerpAngle(hYaw, dYaw, ease(t / 0.6)), { inPlace: true });
          victim(down);
        },
        // crouched at the edge, about to jump
        crouch(t) {
          W().perform('plancha', t, perch, dYaw, { inPlace: true });
          flyFrom = null;
          victim(down);
        },
        // the flight, k from 0 (off the edge) to 1 (on v)
        fly(k) {
          if (!flyFrom) flyFrom = W().hipsWorld();
          const hipsAt = flyFrom.clone().lerp(pile, k).add(V(0, 4 * k * (1 - k) * DIVE.arc * SCALE, 0));
          W().perform('plancha', DIVE.from + (DIVE.to - DIVE.from) * k, null, dYaw, { hipsAt, pitch: DIVE.pitch * ease(k) });
          victim(down);
        },
        // lying across v: u seconds after the hit
        pin(u) {
          const hit = Math.exp(-u * 7) * Math.sin(Math.min(Math.PI, u * 14));
          const hipsAt = pile.clone().add(V(0, -Math.max(0, hit) * 0.05 * SCALE, 0));
          W().perform('plancha', DIVE.to, null, dYaw, { hipsAt, pitch: DIVE.pitch });
          victim(down + u, clamp(1 - u * 2.5, 0, 1));
        },
        end() {
          for (const r of rigs) if (r) r.giveBack();
          chair.visible = chairShown;
        },
      };
    },
    // the player's own character is whole for now (a cinematic of their riichi)
    wholeSelf: () => wholeSelf,
    visible: () => group.visible,
  };
}
