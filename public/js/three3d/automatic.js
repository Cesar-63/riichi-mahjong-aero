// The automatic table's machine (venue 'auto'), seen through the table's
// see-through top (world.js): a round tub whose floor is a spinning disc,
// four lifts (one under each wall, behind a gate at the foot of the tub's
// wall) and the other set of tiles, shuffled by the machine while the
// hand is played. Those tiles are plain blocks, black to grey, with the
// proportions of a tile and nothing on them that tells one from another.
//
// Every hand: the tiles of the hand that ended pour in through the middle,
// the machine shuffles them for a minute (autoshuffle.js SHUFFLE_SECONDS),
// or until the hand ends if it ends sooner, and then its gates draw them
// into the lifts, from where the next hand's walls rise (table3d.js).
import * as THREE from '../../vendor/three/three.module.min.js';
import { RoundedBoxGeometry } from '../../vendor/three/RoundedBoxGeometry.js';
import { createMachine, machinePhase } from './autoshuffle.js';
import { W, H, D } from './tiles3d.js';
import { AUTO } from './world.js';

const BLOCK = 0.86; // the blocks are a little smaller than the tiles, same proportions
const RADIUS = 9.1; // inside of the tub's wall
const WALL = 0.14; // its thickness
const RIM = -0.34; // top of the tub's wall, just under the table's top
const DISC = -1.9; // the disc's face
const GATE = { width: 1.5, height: 1.05 }; // the openings at the foot of the wall
const SEATS = [0, Math.PI / 2, Math.PI, -Math.PI / 2];

// Pearly disc with blue ribs and a darker cone in the middle; its LEDs on
// a second canvas (they glow).
function discTextures() {
  const N = 512;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d');
  const m = N / 2;
  const grad = g.createRadialGradient(m, m, 0, m, m, m);
  grad.addColorStop(0, '#c9d6ee');
  grad.addColorStop(0.28, '#e9eefa');
  grad.addColorStop(0.3, '#f6f8ff');
  grad.addColorStop(1, '#dfe6f6');
  g.fillStyle = grad;
  g.fillRect(0, 0, N, N);
  g.strokeStyle = 'rgba(96,140,210,.55)';
  g.lineWidth = 5;
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    g.beginPath();
    g.moveTo(m + Math.cos(a) * m * 0.32, m + Math.sin(a) * m * 0.32);
    g.lineTo(m + Math.cos(a) * m * 0.97, m + Math.sin(a) * m * 0.97);
    g.stroke();
  }
  g.lineWidth = 2;
  for (const r of [0.3, 0.62, 0.97]) {
    g.beginPath();
    g.arc(m, m, m * r, 0, Math.PI * 2);
    g.stroke();
  }
  const led = document.createElement('canvas');
  led.width = led.height = N;
  const l = led.getContext('2d');
  l.fillStyle = '#000';
  l.fillRect(0, 0, N, N);
  for (let k = 0; k < 48; k++) {
    const a = (k / 48) * Math.PI * 2;
    l.fillStyle = k % 2 ? '#7ff3ff' : '#ff8fe0';
    l.beginPath();
    l.arc(m + Math.cos(a) * m * 0.9, m + Math.sin(a) * m * 0.9, 5, 0, Math.PI * 2);
    l.fill();
  }
  return [c, led].map((x) => {
    const t = new THREE.CanvasTexture(x);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  });
}

// strip: { x0, x1, z0, z1 } where a wall stands, in its owner's frame
// (the player's own wall at +z); the lifts and their gates turn with each
// seat. Call follow(view) with every view and tick(dt) every frame.
export function createAutoMachine({ scene, strip, rand = Math.random }) {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);
  const chrome = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.08 });
  const gunmetal = new THREE.MeshStandardMaterial({ color: 0x46507a, metalness: 0.55, roughness: 0.4 });

  // ------------------------------------------------------------ the tub
  const [discMap, ledMap] = discTextures();
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(RADIUS, 96).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: discMap, emissive: 0xffffff, emissiveMap: ledMap, emissiveIntensity: 1.4, roughness: 0.32, metalness: 0.1 }),
  );
  disc.position.y = DISC;
  disc.receiveShadow = true;
  group.add(disc);
  // the wall: smoked aqua acrylic, a full ring above the gates and four
  // arcs between them, with a chrome rim
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x67b4dd, metalness: 0.25, roughness: 0.22, side: THREE.DoubleSide });
  const R = RADIUS + WALL / 2;
  const below = DISC + GATE.height;
  const upper = new THREE.Mesh(new THREE.CylinderGeometry(R, R, RIM - below, 128, 1, true), wallMat);
  upper.position.y = (RIM + below) / 2;
  group.add(upper);
  const gapA = GATE.width / R;
  for (const a of SEATS) {
    const arc = new THREE.Mesh(new THREE.CylinderGeometry(R, R, GATE.height, 32, 1, true, a + gapA / 2, Math.PI / 2 - gapA), wallMat);
    arc.position.y = DISC + GATE.height / 2;
    group.add(arc);
  }
  // the gates' doors: closed while shuffling, they sink into the floor to let the tiles out
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x1d2430, metalness: 0.5, roughness: 0.3, side: THREE.DoubleSide });
  const doors = SEATS.map((a) => {
    const d = new THREE.Mesh(new THREE.CylinderGeometry(R, R, GATE.height, 8, 1, true, a - gapA / 2, gapA), doorMat);
    group.add(d);
    return d;
  });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(RADIUS + WALL / 2, 0.11, 12, 160).rotateX(Math.PI / 2), chrome);
  rim.position.y = RIM;
  group.add(rim);

  // ----------------------------------------------------------- the lifts
  // a box under each wall, its lid flush with the table's face: brushed
  // silver in a chrome frame. The wall rises through it.
  const sw = strip.x1 - strip.x0;
  const sd = strip.z1 - strip.z0;
  const lid = new THREE.MeshStandardMaterial({ color: 0xc9d3e6, metalness: 0.7, roughness: 0.32 });
  const boxH = -AUTO.floor - 0.06;
  for (const a of SEATS) {
    const lift = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(sw, boxH, sd), gunmetal);
    box.position.y = AUTO.floor + boxH / 2;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.06, sd), lid);
    plate.position.y = -0.027;
    plate.receiveShadow = true;
    lift.add(box, plate);
    const t = 0.07;
    for (const [w, d, x, z] of [[sw + 2 * t, t, 0, -(sd + t) / 2], [sw + 2 * t, t, 0, (sd + t) / 2], [t, sd, -(sw + t) / 2, 0], [t, sd, (sw + t) / 2, 0]]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), chrome);
      bar.position.set(x, -0.015, z);
      lift.add(bar);
    }
    lift.position.set((strip.x0 + strip.x1) / 2, 0, (strip.z0 + strip.z1) / 2).applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
    lift.rotation.y = a;
    group.add(lift);
  }
  // a chrome ring printed round the opening in the middle, where the tiles go in
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.34, 64).rotateX(-Math.PI / 2), chrome);
  ring.position.y = 0.003;
  group.add(ring);

  // ---------------------------------------------------------- the blocks
  const bw = W * BLOCK;
  const bh = H * BLOCK;
  const bd = D * BLOCK;
  const sim = createMachine({
    hw: bw / 2, hh: bh / 2, radius: RADIUS, rand,
    // into each lift, under its wall: straight out through the gate in front of it
    gates: SEATS.map((a) => [Math.sin(a), Math.cos(a)]),
    exit: (strip.z0 + strip.z1) / 2,
  });
  const blocks = new THREE.InstancedMesh(
    new RoundedBoxGeometry(bw, bd, bh, 2, 0.07),
    new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, envMapIntensity: 0.4 }),
    sim.tiles.length,
  );
  const black = new THREE.Color(0x050506);
  const grey = new THREE.Color(0x2c2e33);
  const tint = new THREE.Color();
  for (let i = 0; i < sim.tiles.length; i++) blocks.setColorAt(i, tint.copy(black).lerp(grey, rand()));
  blocks.castShadow = true;
  blocks.receiveShadow = true;
  blocks.frustumCulled = false;
  group.add(blocks);
  const mat = new THREE.Matrix4();
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  function draw() {
    sim.tiles.forEach((t, i) => {
      if (t.state === 'out' || t.state === 'wait') {
        blocks.setMatrixAt(i, hidden);
        return;
      }
      mat.makeRotationY(t.yaw);
      mat.setPosition(t.x, DISC + t.y + bd / 2, t.z);
      blocks.setMatrixAt(i, mat);
    });
    blocks.instanceMatrix.needsUpdate = true;
    disc.rotation.y = sim.angle;
    for (const d of doors) d.position.y = DISC + GATE.height / 2 - sim.door * (GATE.height + 0.05);
  }
  draw();

  // ------------------------------------------------------------ the hand
  // start: performance.now() when the hand started (null: not known);
  // ended: when it ended (null while it lasts)
  let hand = { key: null, start: null, ended: null };
  function begin(now, fresh) {
    const since = hand.start === null ? Infinity : now - hand.start;
    const over = hand.ended !== null || machinePhase(since).phase === 'drain';
    if (over) sim.clear();
    else if (fresh && since < 2000) {
      // the hand has just started: they are still pouring in
      sim.pour();
      for (let t = 0; t < since / 1000; t += 1 / 30) sim.step(1 / 30);
    } else sim.scatter();
    draw();
  }

  return {
    setVisible(on) {
      group.visible = !!on;
    },
    // What the view says: a new hand (from its handMs, or from its deal's
    // animation, intro), and when it ends (the result, or the game's end).
    follow(v, now = performance.now()) {
      if (!v || !v.wall) return;
      const key = `${v.round}-${v.kyokuNum}-${v.honba}`;
      const at = typeof v.handMs === 'number' ? now - v.handMs : v.intro ? now - (v.intro.total - v.intro.left) : null;
      // the same hand seen again keeps its start, unless it moved a lot
      // (a replay going back, the next game starting with the same hand)
      const moved = at !== null && (hand.start === null || Math.abs(at - hand.start) > 5000);
      if (key !== hand.key || moved) {
        hand = { key, start: at, ended: null };
        begin(now, !!v.intro);
      }
      if ((v.phase === 'result' || v.phase === 'end') && hand.ended === null) hand.ended = now;
    },
    tick(dt, now = performance.now()) {
      if (!group.visible) return;
      if (hand.start !== null && sim.mode === 'spin') {
        const since = now - hand.start;
        if (machinePhase(since, hand.ended === null ? null : hand.ended - hand.start).phase === 'drain') sim.drain();
      }
      if (sim.mode !== 'idle' || sim.inside() || Math.abs(sim.omega) > 0.001) sim.step(dt);
      draw();
    },
    // a tile down in the machine, out of sight (Washizu's hole goes through it)
    under: () => AUTO.floor - 1,
  };
}
