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
//
// On the top, the instruments of a modern Japanese automatic table
// (autopanel.js): the console in the middle with its compass, scores and
// counters and the dice under a dome, which rises to open the way down for
// the tiles of the hand that ended, and the buttons at every seat.
import * as THREE from '../../vendor/three/three.module.min.js';
import { RoundedBoxGeometry } from '../../vendor/three/RoundedBoxGeometry.js';
import { createMachine, machinePhase } from './autoshuffle.js';
import { W, H, D } from './tiles3d.js';
import { AUTO } from './world.js';
import { PANEL, panelState } from './autopanel.js';

const BLOCK = 0.86; // the blocks are a little smaller than the tiles, same proportions
const RADIUS = 9.1; // inside of the tub's wall
const WALL = 0.14; // its thickness
const RIM = -0.34; // top of the tub's wall, just under the table's top
const DISC = -1.9; // the disc's face
const GATE = { width: 1.5, height: 1.05 }; // the openings at the foot of the wall
const SEATS = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
// the tiles start pouring in this long after the hand starts: the time
// they take to be pushed into the opening and drop (table3d.js)
const POUR_DELAY = 0.6;
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const KANJI = '"Zen Kaku Gothic New", "Hiragino Sans", "Yu Gothic", "IPAGothic", sans-serif';
const DIGITS = '"DejaVu Sans Mono", "Consolas", ui-monospace, monospace';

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

function pill(g, x, y, w, h) {
  g.beginPath();
  g.roundRect(x - w / 2, y - h / 2, w, h, h / 2);
}

// The console's face (autopanel.js panelState): dark navy glass with a
// fine grid; round the dome, the compass ring; on every side, facing the
// player sitting there, their wind (the dealer's in red), the round, the
// honba and the deposits, their score in LCD digits, the dealer's lamp
// (親) and the first dealer's mark (起). size: the face's side in world
// units.
function drawFace(g, s, size) {
  const N = g.canvas.width;
  const px = N / size;
  g.save();
  const bg = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N * 0.72);
  bg.addColorStop(0, '#16296a');
  bg.addColorStop(0.5, '#0a1336');
  bg.addColorStop(1, '#040714');
  g.fillStyle = bg;
  g.fillRect(0, 0, N, N);
  g.strokeStyle = 'rgba(53,217,255,0.07)';
  g.lineWidth = 1;
  for (let k = 0; k <= N; k += px / 4) {
    g.beginPath();
    g.moveTo(k, 0);
    g.lineTo(k, N);
    g.moveTo(0, k);
    g.lineTo(N, k);
    g.stroke();
  }
  g.translate(N / 2, N / 2);
  // the diagonals between the sides
  g.strokeStyle = 'rgba(140,210,255,0.22)';
  g.lineWidth = 2;
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2;
    g.beginPath();
    g.moveTo(Math.cos(a) * 1.12 * px, Math.sin(a) * 1.12 * px);
    g.lineTo(Math.cos(a) * (size / 2) * 1.42 * px, Math.sin(a) * (size / 2) * 1.42 * px);
    g.stroke();
  }
  // the compass ring, with a tick every 15 degrees (longer at the four
  // points) and an arrow at the dealer
  g.shadowColor = '#35d9ff';
  g.shadowBlur = 12;
  g.strokeStyle = '#35d9ff';
  g.lineWidth = 4;
  g.beginPath();
  g.arc(0, 0, 0.84 * px, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 1.5;
  g.beginPath();
  g.arc(0, 0, 1.04 * px, 0, Math.PI * 2);
  g.stroke();
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    const out = k % 6 === 0 ? 1.04 : 0.94;
    g.lineWidth = k % 6 === 0 ? 4 : 2;
    g.beginPath();
    g.moveTo(Math.cos(a) * 0.84 * px, Math.sin(a) * 0.84 * px);
    g.lineTo(Math.cos(a) * out * px, Math.sin(a) * out * px);
    g.stroke();
  }
  for (const side of s.sides) {
    g.save();
    g.rotate((-side.rel * Math.PI) / 2);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (side.dealer) {
      g.fillStyle = '#ff4f6d';
      g.shadowColor = '#ff2d55';
      g.beginPath();
      g.moveTo(0, 1.06 * px);
      g.lineTo(-0.1 * px, 0.9 * px);
      g.lineTo(0.1 * px, 0.9 * px);
      g.fill();
    }
    // the wind
    g.font = `700 ${0.5 * px}px ${KANJI}`;
    g.shadowBlur = 20;
    g.shadowColor = side.dealer ? '#ff2d55' : '#35d9ff';
    g.fillStyle = side.dealer ? '#ff8aa0' : '#dcfbff';
    g.fillText(side.wind, 0, 1.34 * px);
    // the round, the honba and the deposits
    g.shadowColor = '#35d9ff';
    g.shadowBlur = 8;
    g.fillStyle = '#a6ecff';
    g.font = `700 ${0.17 * px}px ${KANJI}`;
    g.fillText(s.round, -0.8 * px, 1.34 * px);
    g.font = `500 ${0.135 * px}px ${KANJI}`;
    g.fillText(`${s.honba}本場`, 0.8 * px, 1.25 * px);
    g.fillText(`供託${s.deposits}`, 0.8 * px, 1.44 * px);
    // the score: LCD digits, the unlit segments faintly behind
    g.font = `700 ${0.3 * px}px ${DIGITS}`;
    g.textAlign = 'right';
    g.shadowBlur = 0;
    g.fillStyle = 'rgba(125,252,255,0.1)';
    g.fillText('888888', 0.62 * px, 1.8 * px);
    g.shadowBlur = 14;
    g.fillStyle = '#7dfcff';
    g.fillText(String(side.score), 0.62 * px, 1.8 * px);
    // the dealer's lamp and the first dealer's mark
    g.textAlign = 'center';
    g.shadowColor = '#ff2d55';
    g.shadowBlur = side.dealer ? 16 : 0;
    g.fillStyle = side.dealer ? '#ff2d55' : 'rgba(255,45,85,0.13)';
    pill(g, -1.0 * px, 1.8 * px, 0.38 * px, 0.27 * px);
    g.fill();
    g.shadowBlur = 0;
    g.font = `700 ${0.19 * px}px ${KANJI}`;
    g.fillStyle = side.dealer ? '#fff' : 'rgba(255,140,160,0.35)';
    g.fillText('親', -1.0 * px, 1.81 * px);
    if (side.first) {
      g.shadowColor = '#ffb21a';
      g.shadowBlur = 12;
      g.fillStyle = '#ffb21a';
      pill(g, 1.0 * px, 1.8 * px, 0.38 * px, 0.27 * px);
      g.fill();
      g.shadowBlur = 0;
      g.fillStyle = '#2a1600';
      g.fillText('起', 1.0 * px, 1.81 * px);
    }
    g.restore();
  }
  g.restore();
}

// a button's top: a die's five on orange, or 親 on the dealer's lamp
function buttonTexture(kind) {
  const N = 128;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d');
  if (kind === 'dice') {
    g.fillStyle = '#ff8a1f';
    g.fillRect(0, 0, N, N);
    g.fillStyle = '#fff6e8';
    for (const [x, y] of [[40, 40], [88, 40], [64, 64], [40, 88], [88, 88]]) {
      g.beginPath();
      g.arc(x, y, 10, 0, Math.PI * 2);
      g.fill();
    }
  } else {
    g.fillStyle = '#ff2d55';
    g.fillRect(0, 0, N, N);
    g.fillStyle = '#fff';
    g.font = `700 88px ${KANJI}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('親', N / 2, N / 2 + 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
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
  // ------------------------------------------------------- the console
  // In the middle of the top: dark glass in a chrome bezel, the dice in a
  // clear dome in its middle. The head rises on its column, and the
  // opening round it leads down into the machine.
  const consoleGroup = new THREE.Group();
  group.add(consoleGroup);
  const head = new THREE.Group();
  consoleGroup.add(head);
  const bezel = new THREE.Mesh(new RoundedBoxGeometry(2 * PANEL.half, PANEL.height, 2 * PANEL.half, 4, 0.06), chrome);
  bezel.position.y = PANEL.height / 2;
  bezel.castShadow = true;
  bezel.receiveShadow = true;
  head.add(bezel);
  const FACE = 2 * (PANEL.half - 0.1);
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = faceCanvas.height = 1024;
  const faceMap = new THREE.CanvasTexture(faceCanvas);
  faceMap.colorSpace = THREE.SRGBColorSpace;
  faceMap.anisotropy = 8;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(FACE, FACE).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: faceMap, toneMapped: false }));
  screen.position.y = PANEL.height + 0.003;
  head.add(screen);
  // the glass over it catches a faint reflection of the room
  const sheen = new THREE.Mesh(new THREE.PlaneGeometry(FACE, FACE).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.05, transparent: true, opacity: 0.1, depthWrite: false }));
  sheen.position.y = PANEL.height + 0.006;
  head.add(sheen);
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(PANEL.dome, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshPhysicalMaterial({ color: 0xe8fbff, roughness: 0.02, metalness: 0, clearcoat: 1, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }),
  );
  dome.position.y = PANEL.height;
  dome.renderOrder = 2;
  head.add(dome);
  const domeRing = new THREE.Mesh(new THREE.TorusGeometry(PANEL.dome + 0.03, 0.045, 10, 64).rotateX(Math.PI / 2), chrome);
  domeRing.position.y = PANEL.height + 0.01;
  head.add(domeRing);
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 1, 32, 1, true), chrome);
  const opening = new THREE.Mesh(new THREE.CircleGeometry(PANEL.opening, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x02030a }));
  opening.position.y = 0.004;
  const openingRim = new THREE.Mesh(new THREE.TorusGeometry(PANEL.opening, 0.05, 8, 96).rotateX(Math.PI / 2), chrome);
  openingRim.position.y = 0.02;
  consoleGroup.add(column, opening, openingRim);
  let lifted = -1;
  function lift(x) {
    const k = Math.max(0, Math.min(1, x));
    if (k === lifted) return;
    lifted = k;
    head.position.y = k * PANEL.lift;
    column.visible = opening.visible = openingRim.visible = k > 0.01;
    column.scale.y = Math.max(0.001, k * PANEL.lift);
    column.position.y = (k * PANEL.lift) / 2;
  }
  lift(0);
  let faceKey = '';
  let faceState = null;
  function showFace(s) {
    faceState = s;
    if (s.key === faceKey) return;
    faceKey = s.key;
    drawFace(faceCanvas.getContext('2d'), s, FACE);
    faceMap.needsUpdate = true;
  }
  // the web fonts may come after the first drawing
  if (document.fonts) {
    document.fonts.load(`700 40px ${KANJI}`, '東南西北親起局本場供託').then(() => {
      if (faceState) {
        faceKey = '';
        showFace(faceState);
      }
    }).catch(() => {});
  }

  // --------------------------------------------------- the seats' buttons
  // At every seat, by the player's left hand next to the rail: the dice
  // button (orange, a die's five on it), a cyan one, and the dealer's
  // lamp. The dealer's lamp is lit; the dice button goes down and glows
  // when the dealer rolls.
  const podGlass = new THREE.MeshStandardMaterial({ color: 0x101a3a, metalness: 0.3, roughness: 0.15 });
  const capSide = new THREE.MeshStandardMaterial({ color: 0xd9e2f2, metalness: 0.9, roughness: 0.2 });
  const diceTop = buttonTexture('dice');
  const lampTop = buttonTexture('dealer');
  const pods = SEATS.map((a) => {
    const pod = new THREE.Group();
    const frame = new THREE.Mesh(new RoundedBoxGeometry(1.8, 0.07, 0.76, 3, 0.03), chrome);
    frame.position.y = 0.035;
    const base = new THREE.Mesh(new RoundedBoxGeometry(1.66, 0.1, 0.62, 3, 0.04), podGlass);
    base.position.y = 0.05;
    const diceMat = new THREE.MeshStandardMaterial({ map: diceTop, emissive: 0xffffff, emissiveMap: diceTop, emissiveIntensity: 0.15, roughness: 0.3 });
    const dice = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 28), [capSide, diceMat, capSide]);
    dice.position.set(-0.48, 0.13, 0);
    const up = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.07, 24), new THREE.MeshStandardMaterial({ color: 0x35d9ff, emissive: 0x35d9ff, emissiveIntensity: 0.35, roughness: 0.3 }));
    up.position.set(0.02, 0.12, 0);
    const lampMat = new THREE.MeshStandardMaterial({ map: lampTop, emissive: 0xffffff, emissiveMap: lampTop, emissiveIntensity: 0.04, roughness: 0.4 });
    const lamp = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.06, 0.32, 2, 0.025), capSide);
    lamp.position.set(0.52, 0.12, 0);
    const lampFace = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.24).rotateX(-Math.PI / 2), lampMat);
    lampFace.position.set(0.52, 0.152, 0);
    pod.add(frame, base, dice, up, lamp, lampFace);
    pod.position.set(-11.2, 0, 14.2).applyAxisAngle(Y_AXIS, a);
    pod.rotation.y = a;
    group.add(pod);
    return { dice, diceMat, lampMat, pressed: -Infinity };
  });
  function pressAnim(now) {
    for (const p of pods) {
      const t = (now - p.pressed) / 1000;
      p.dice.position.y = 0.13 - (t >= 0 && t < 0.3 ? Math.sin((t / 0.3) * Math.PI) * 0.035 : 0);
      p.diceMat.emissiveIntensity = t >= 0 && t < 2.2 ? 0.15 + 1.4 * (1 - t / 2.2) * (0.6 + 0.4 * Math.cos(t * 18)) : 0.15;
    }
  }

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
      sim.pour(POUR_DELAY);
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
      if (!v || !v.players || v.players.length !== 4) return;
      // the console (Washizu: the hole is there instead) and the lamps
      consoleGroup.visible = !(v.config && v.config.washizu);
      const s = panelState(v);
      showFace(s);
      for (const side of s.sides) pods[side.rel].lampMat.emissiveIntensity = side.dealer ? 1.3 : 0.04;
      if (!v.wall) return;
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
      pressAnim(now);
    },
    // the dealer (rel: in my frame) presses the dice button
    press(rel, now = performance.now()) {
      pods[rel].pressed = now;
    },
    // the console's head up (1) or down (0)
    lift,
    // a tile down in the machine, out of sight (Washizu's hole goes through it)
    under: () => AUTO.floor - 1,
  };
}
