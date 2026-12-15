// "Rinshan": a 60 s scene in an old, empty classroom at sunset. Kaika calls
// three kans in a row and wins on the replacement tile; then Shizuka adds up
// the three games in her notebook and finds Kaika's total is exactly 0.
//
// Everything is a pure function of the time t (seconds), so a recorder can
// ask for any frame: window.cine.frame(t) draws it.
import * as THREE from 'three';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const LENGTH = 60;
const QS0 = new URLSearchParams(location.search);
// Chibi (SD) characters: rigged 1.05 m tall, drawn at CHIBI_SCALE, on raised chairs with a cushion, pulled in toward the table.
const CHIBI_SCALE = Number(QS0.get('cs') ?? 1.35);
const SEAT_UP = Number(QS0.get('seat') ?? 0.5); // wooden seat height of the two used chairs
const CUSHION = 0.07;
const SEAT_Z = Number(QS0.get('sz') ?? 0.6);
const W = 1280, HGT = 720;

// ---------------------------------------------------------------- helpers
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (u) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(u));
const smooth = (a, b, t) => ease((t - a) / (b - a));
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const grad = new THREE.DataTexture(new Uint8Array([110, 110, 110, 255, 185, 185, 185, 255, 255, 255, 255, 255]), 3, 1);
grad.minFilter = grad.magFilter = THREE.NearestFilter;
grad.needsUpdate = true;
const toon = (color, o = {}) => new THREE.MeshToonMaterial({ color, gradientMap: grad, ...o });

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.userData.canvas = c;
  return t;
}
function box(w, h, d, mat, x, y, z, { cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = cast; m.receiveShadow = receive;
  return m;
}

// ---------------------------------------------------------------- renderer
const stage = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, HGT);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
stage.prepend(renderer.domElement);
const effect = new OutlineEffect(renderer, { defaultThickness: 0.0032, defaultColor: [0.12, 0.07, 0.08] });

const scene = new THREE.Scene();
scene.background = new THREE.Color('#1b1420');
const camera = new THREE.PerspectiveCamera(40, W / HGT, 0.02, 80);

// ---------------------------------------------------------------- light
const SUN_DIR = V(1, -0.17, 0.12).normalize(); // the way the light travels
const sun = new THREE.DirectionalLight('#ffb070', 3.1);
sun.position.copy(SUN_DIR.clone().multiplyScalar(-14));
sun.target.position.set(0, 0, 0);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.camera.left = -6; sun.shadow.camera.right = 6;
sun.shadow.camera.top = 4; sun.shadow.camera.bottom = -4;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 30;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.01;
scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight('#7f8fc4', '#7a5238', 1.25));
const fill = new THREE.DirectionalLight('#9aa6ff', 0.45);
fill.position.set(6, 3, 4);
scene.add(fill);

// ---------------------------------------------------------------- room
const RX = 4.5, RZ = 3.6, RH = 3.0;
const room = new THREE.Group();
scene.add(room);

const floorTex = canvasTex(1024, 1024, (g, w, h) => {
  const r = rng(7);
  const n = 12;
  for (let i = 0; i < n; i++) {
    const base = 0.55 + r() * 0.12;
    g.fillStyle = `rgb(${150 * base + 40},${100 * base + 25},${60 * base + 12})`;
    g.fillRect((i * w) / n, 0, w / n, h);
    for (let k = 0; k < 40; k++) {
      g.strokeStyle = `rgba(60,30,10,${0.05 + r() * 0.08})`;
      g.lineWidth = 1 + r() * 2;
      const x = (i * w) / n + r() * (w / n);
      g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 6, h * 0.3, x - 6, h * 0.6, x + 3, h); g.stroke();
    }
    let y = r() * h;
    g.fillStyle = 'rgba(40,20,8,0.55)';
    while (y < h * 2) { g.fillRect((i * w) / n, y % h, w / n, 3); y += 300 + r() * 400; }
    g.fillStyle = 'rgba(30,15,5,0.7)';
    g.fillRect((i * w) / n, 0, 3, h);
  }
  // scuffs and dust
  for (let k = 0; k < 220; k++) {
    g.fillStyle = `rgba(220,200,170,${r() * 0.06})`;
    g.beginPath(); g.ellipse(r() * w, r() * h, 10 + r() * 60, 4 + r() * 20, r() * 3, 0, 7); g.fill();
  }
}, [3, 2.5]);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(RX * 2, RZ * 2), toon('#ffffff', { map: floorTex }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
room.add(floor);

const ceilTex = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#d9d2c3'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(90,80,70,0.35)'; g.lineWidth = 3;
  for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo((i * w) / 4, 0); g.lineTo((i * w) / 4, h); g.stroke(); g.beginPath(); g.moveTo(0, (i * h) / 4); g.lineTo(w, (i * h) / 4); g.stroke(); }
  const r = rng(3);
  for (let k = 0; k < 30; k++) { g.fillStyle = `rgba(120,100,70,${r() * 0.12})`; g.beginPath(); g.arc(r() * w, r() * h, 10 + r() * 40, 0, 7); g.fill(); }
}, [6, 5]);
const ceil = new THREE.Mesh(new THREE.PlaneGeometry(RX * 2, RZ * 2), toon('#ffffff', { map: ceilTex, side: THREE.DoubleSide }));
ceil.rotation.x = Math.PI / 2;
ceil.position.y = RH;
room.add(ceil);

const wallMat = toon('#e6dcc6');
const wainMat = toon('#7c5a3c');
const frameMat = toon('#b9b4aa');
const woodMat = toon('#a77a4f');
const darkWood = toon('#5e3f27');
const metalMat = toon('#8e9298');
const T = 0.18; // wall thickness
const WAIN = 0.95;

function wallZ(z, sign) { // north/south walls (along x)
  room.add(box(RX * 2 + T * 2, RH - WAIN, T, wallMat, 0, WAIN + (RH - WAIN) / 2, z + (sign * T) / 2));
  room.add(box(RX * 2 + T * 2, WAIN, T, wainMat, 0, WAIN / 2, z + (sign * T) / 2));
}
wallZ(-RZ, -1);
wallZ(RZ, 1);
// east wall: corridor side, doors and transom windows
room.add(box(T, RH - WAIN, RZ * 2, wallMat, RX + T / 2, WAIN + (RH - WAIN) / 2, 0));
room.add(box(T, WAIN, RZ * 2, wainMat, RX + T / 2, WAIN / 2, 0));
// west wall with three windows
const WIN_Y0 = 0.95, WIN_Y1 = 2.55, WIN_W = 1.8;
const WINS = [-2.2, 0, 2.2];
{
  const x = -RX - T / 2;
  room.add(box(T, WIN_Y0, RZ * 2, wainMat, x, WIN_Y0 / 2, 0));
  room.add(box(T, RH - WIN_Y1, RZ * 2, wallMat, x, (RH + WIN_Y1) / 2, 0));
  const edges = [-RZ, ...WINS.flatMap((c) => [c - WIN_W / 2, c + WIN_W / 2]), RZ];
  for (let i = 0; i < edges.length; i += 2) {
    const a = edges[i], b = edges[i + 1];
    if (b - a > 0.01) room.add(box(T, WIN_Y1 - WIN_Y0, b - a, wallMat, x, (WIN_Y0 + WIN_Y1) / 2, (a + b) / 2));
  }
  for (const c of WINS) {
    const fx = -RX - 0.06;
    const fr = 0.035;
    room.add(box(0.06, fr, WIN_W, frameMat, fx, WIN_Y0 + fr / 2, c));
    room.add(box(0.06, fr, WIN_W, frameMat, fx, WIN_Y1 - fr / 2, c));
    room.add(box(0.06, fr * 0.8, WIN_W, frameMat, fx, 2.05, c)); // transom
    for (const dz of [-WIN_W / 2 + fr / 2, -0.01, 0.01, WIN_W / 2 - fr / 2]) room.add(box(0.06, WIN_Y1 - WIN_Y0, fr * 0.8, frameMat, fx + (Math.abs(dz) < 0.02 ? 0.03 * Math.sign(dz + 0.001) : 0), (WIN_Y0 + WIN_Y1) / 2, c + dz));
    room.add(box(0.16, 0.03, WIN_W + 0.1, toon('#cfc6b4'), -RX + 0.05, WIN_Y0 - 0.015, c)); // sill
    // dusty glass
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(WIN_W, WIN_Y1 - WIN_Y0), new THREE.MeshBasicMaterial({ color: '#ffd9a8', transparent: true, opacity: 0.07, depthWrite: false }));
    glass.rotation.y = Math.PI / 2;
    glass.position.set(-RX - 0.07, (WIN_Y0 + WIN_Y1) / 2, c);
    glass.userData.outlineParameters = { visible: false };
    room.add(glass);
  }
}

// curtains, half drawn and a little torn
function curtain(z, width, seed) {
  const r = rng(seed);
  const geo = new THREE.PlaneGeometry(width, 1.95, 40, 12);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), v = p.getY(i);
    p.setZ(i, Math.sin(u * 38 + seed) * 0.035 + Math.sin(u * 13) * 0.02 + (v < -0.8 ? (r() - 0.5) * 0.01 : 0));
    if (v < -0.85) p.setY(i, v + Math.sin(u * 23 + seed) * 0.04);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, toon('#ece2c8', { side: THREE.DoubleSide }));
  m.rotation.y = Math.PI / 2;
  m.position.set(-RX + 0.1, 2.72 - 1.95 / 2, z);
  m.castShadow = true; m.receiveShadow = true;
  room.add(m);
}
curtain(-2.2 - 0.62, 0.55, 1);
curtain(2.2 + 0.55, 0.7, 2);
curtain(-0.0 - 0.72, 0.38, 3);
room.add(box(0.03, 0.03, RZ * 2 - 0.4, metalMat, -RX + 0.1, 2.74, 0)); // rail

// sky through the windows
const skyTex = canvasTex(2048, 1024, (g, w, h) => {
  const sk = g.createLinearGradient(0, 0, 0, h);
  sk.addColorStop(0, '#26285e');
  sk.addColorStop(0.25, '#5b4a8f');
  sk.addColorStop(0.42, '#c86a86');
  sk.addColorStop(0.52, '#ff9a5c');
  sk.addColorStop(0.6, '#ffc874');
  sk.addColorStop(1, '#ffb070');
  g.fillStyle = sk; g.fillRect(0, 0, w, h);
  const sx = 0.542 * w, sy = 466;
  let glow = g.createRadialGradient(sx, sy, 0, sx, sy, 520);
  glow.addColorStop(0, 'rgba(255,240,200,1)');
  glow.addColorStop(0.08, 'rgba(255,220,150,0.95)');
  glow.addColorStop(0.3, 'rgba(255,160,90,0.45)');
  glow.addColorStop(1, 'rgba(255,120,80,0)');
  g.fillStyle = glow; g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff6e0'; g.beginPath(); g.arc(sx, sy, 34, 0, 7); g.fill();
  // clouds lit from below
  const r = rng(11);
  for (let k = 0; k < 26; k++) {
    const cx = r() * w, cy = 120 + r() * 360, cw = 120 + r() * 380;
    g.fillStyle = `rgba(${200 + r() * 55},${110 + r() * 50},${120 + r() * 40},${0.35 + r() * 0.3})`;
    g.beginPath(); g.ellipse(cx, cy, cw, 10 + r() * 16, 0, 0, 7); g.fill();
    g.fillStyle = `rgba(255,210,150,${0.25 + r() * 0.3})`;
    g.beginPath(); g.ellipse(cx + 10, cy + 8, cw * 0.8, 5, 0, 0, 7); g.fill();
  }
  // town: rooftops, a water tower, trees
  const town = (base, color, seed, hmax) => {
    const q = rng(seed);
    g.fillStyle = color;
    g.beginPath(); g.moveTo(0, h);
    let x = 0;
    while (x < w) {
      const bw = 30 + q() * 90, bh = 10 + q() * hmax;
      g.lineTo(x, base - bh);
      if (q() < 0.3) { g.lineTo(x + bw / 2, base - bh - 18); }
      g.lineTo(x + bw, base - bh);
      x += bw;
    }
    g.lineTo(w, h); g.closePath(); g.fill();
  };
  town(610, '#7a4a6a', 5, 70);
  town(640, '#4c2c4a', 6, 50);
  g.fillStyle = '#3a2038';
  for (let k = 0; k < 40; k++) { g.beginPath(); g.arc(r() * w, 650 + r() * 10, 18 + r() * 30, 0, 7); g.fill(); }
  g.fillRect(0, 660, w, h);
  // power lines
  g.strokeStyle = 'rgba(40,20,40,0.8)'; g.lineWidth = 2;
  for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(0, 520 + k * 14); g.quadraticCurveTo(w / 2, 560 + k * 14, w, 515 + k * 14); g.stroke(); }
  g.fillStyle = '#3a2038'; g.fillRect(0.2 * w, 470, 10, 200); g.fillRect(0.2 * w - 40, 488, 90, 6);
});
const sky = new THREE.Mesh(new THREE.PlaneGeometry(40, 16), new THREE.MeshBasicMaterial({ map: skyTex, toneMapped: false }));
sky.rotation.y = Math.PI / 2;
sky.position.set(-14, 3, 0);
sky.userData.outlineParameters = { visible: false };
scene.add(sky);
// a branch of the cherry tree outside, in silhouette
const branchTex = canvasTex(1024, 512, (g, w, h) => {
  g.strokeStyle = '#2e1a26'; g.lineCap = 'round';
  const r = rng(21);
  const limb = (x, y, a, len, wid, d) => {
    if (d > 6 || wid < 1) return;
    const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
    g.lineWidth = wid; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
    if (d > 2) { g.fillStyle = 'rgba(46,26,38,0.9)'; for (let k = 0; k < 4; k++) { g.beginPath(); g.ellipse(x2 + (r() - 0.5) * 30, y2 + (r() - 0.5) * 20, 9, 5, r() * 3, 0, 7); g.fill(); } }
    limb(x2, y2, a - 0.3 - r() * 0.3, len * 0.72, wid * 0.65, d + 1);
    limb(x2, y2, a + 0.25 + r() * 0.3, len * 0.7, wid * 0.6, d + 1);
  };
  limb(w, 60, Math.PI * 0.94, 260, 26, 0);
});
const branch = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshBasicMaterial({ map: branchTex, transparent: true, toneMapped: false }));
branch.rotation.y = Math.PI / 2;
branch.position.set(-8, 3.2, 1.2);
branch.userData.outlineParameters = { visible: false };
scene.add(branch);

// chalkboard
const boardTex = canvasTex(1536, 512, (g, w, h) => {
  g.fillStyle = '#2f4a3a'; g.fillRect(0, 0, w, h);
  const r = rng(9);
  for (let k = 0; k < 90; k++) { // erased chalk smears
    g.fillStyle = `rgba(220,230,220,${0.02 + r() * 0.05})`;
    g.beginPath(); g.ellipse(r() * w, r() * h, 60 + r() * 200, 12 + r() * 30, (r() - 0.5) * 0.4, 0, 7); g.fill();
  }
  g.fillStyle = 'rgba(235,240,230,0.55)';
  g.font = '700 46px Hand';
  g.fillText('6/14', w - 190, 70);
  g.font = '700 38px Hand';
  g.fillStyle = 'rgba(235,240,230,0.25)';
  g.fillText('club de mahjong — sala provisoria', 80, 90);
  g.fillStyle = 'rgba(235,240,230,0.18)';
  for (let k = 0; k < 5; k++) g.fillRect(90 + k * 14, 150, 4, 40); // tally marks
  g.save(); g.translate(80, 194); g.rotate(-0.5); g.fillRect(0, 0, 90, 4); g.restore();
});
{
  const bw = 3.6, bh = 1.15;
  const b = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), toon('#ffffff', { map: boardTex }));
  b.position.set(0.2, 1.55, -RZ + 0.025);
  b.receiveShadow = true;
  room.add(b);
  room.add(box(bw + 0.1, 0.05, 0.04, darkWood, 0.2, 1.55 + bh / 2 + 0.02, -RZ + 0.02));
  room.add(box(bw + 0.1, 0.05, 0.04, darkWood, 0.2, 1.55 - bh / 2 - 0.02, -RZ + 0.02));
  room.add(box(0.05, bh + 0.1, 0.04, darkWood, 0.2 - bw / 2 - 0.03, 1.55, -RZ + 0.02));
  room.add(box(0.05, bh + 0.1, 0.04, darkWood, 0.2 + bw / 2 + 0.03, 1.55, -RZ + 0.02));
  room.add(box(bw, 0.03, 0.08, darkWood, 0.2, 1.55 - bh / 2 - 0.05, -RZ + 0.05)); // chalk tray
  // clock, stopped
  const clockTex = canvasTex(256, 256, (g) => {
    g.fillStyle = '#f2ede0'; g.beginPath(); g.arc(128, 128, 120, 0, 7); g.fill();
    g.strokeStyle = '#333'; g.lineWidth = 10; g.stroke();
    g.fillStyle = '#333';
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.fillRect(128 + Math.cos(a) * 96 - 4, 128 + Math.sin(a) * 96 - 4, 8, 8); }
    g.lineWidth = 9; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(-Math.PI / 2 + 5.3 * Math.PI / 6) * 60, 128 + Math.sin(-Math.PI / 2 + 5.3 * Math.PI / 6) * 60); g.stroke();
    g.lineWidth = 6; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(-Math.PI / 2 + 3.4 * Math.PI / 6 * 2) * 92, 128 + Math.sin(-Math.PI / 2 + 3.4 * Math.PI / 6 * 2) * 92); g.stroke();
  });
  const clock = new THREE.Mesh(new THREE.CircleGeometry(0.17, 40), toon('#ffffff', { map: clockTex }));
  clock.position.set(0.2, 2.55, -RZ + 0.02);
  room.add(clock);
}

// lockers on the back wall
const lockerTex = canvasTex(1024, 256, (g, w, h) => {
  g.fillStyle = '#9b7a56'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 12; i++) for (let j = 0; j < 3; j++) {
    const x = (i * w) / 12, y = (j * h) / 3;
    g.fillStyle = '#3a2618'; g.fillRect(x + 6, y + 6, w / 12 - 12, h / 3 - 12);
    g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(x + 6, y + 6, w / 12 - 12, 4);
  }
});
{
  const lw = 5.4, lh = 1.1;
  const lk = new THREE.Mesh(new THREE.BoxGeometry(lw, lh, 0.4), [woodMat, woodMat, woodMat, woodMat, toon('#ffffff', { map: lockerTex }), woodMat]);
  lk.position.set(-0.4, lh / 2, RZ - 0.2);
  lk.castShadow = lk.receiveShadow = true;
  room.add(lk);
  // faded notices
  const r = rng(31);
  for (let k = 0; k < 7; k++) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.25 + r() * 0.15, 0.3 + r() * 0.15), toon(['#efe6cf', '#e8d9b8', '#dfe6df'][k % 3]));
    p.position.set(-2.2 + k * 0.62 + r() * 0.1, 1.75 + r() * 0.3, RZ - 0.01);
    p.rotation.set(0, Math.PI, (r() - 0.5) * 0.12);
    room.add(p);
  }
}
// east wall: two sliding doors and a corkboard
for (const z of [-2.6, 2.4]) {
  room.add(box(0.06, 1.95, 0.95, toon('#8a6038'), RX - 0.03, 0.975, z));
  room.add(box(0.07, 0.55, 0.6, toon('#cfd8dc'), RX - 0.035, 1.55, z));
}
room.add(box(0.03, 0.9, 1.6, toon('#b98a5a'), RX - 0.015, 1.55, 0));
for (let x = 0; x < 3; x++) room.add(box(0.035, 0.05, 1.5 - x * 0.2, frameMat, RX - 0.02, 2.62 + x * 0, 0)); // a ledge
// fluorescent fixtures, off
for (const x of [-2, 0.5, 3]) for (const z of [-1.6, 1.6]) room.add(box(1.25, 0.06, 0.16, toon('#e9e7e1'), x, RH - 0.04, z, { cast: false }));

// school furniture
function desk() {
  const g = new THREE.Group();
  g.add(box(0.6, 0.025, 0.45, toon('#c79b67'), 0, 0.7, 0));
  g.add(box(0.56, 0.12, 0.38, metalMat, 0, 0.62, 0.02));
  for (const [x, z] of [[-0.27, -0.19], [0.27, -0.19], [-0.27, 0.19], [0.27, 0.19]]) g.add(box(0.025, 0.69, 0.025, metalMat, x, 0.345, z));
  return g;
}
function chair(seat = 0.44, cushion = null) {
  // seat: height of the wooden seat; cushion: [colour, thickness] of a flat cushion on it
  const g = new THREE.Group();
  const up = seat - 0.44;
  g.add(box(0.4, 0.02, 0.38, toon('#c79b67'), 0, seat, 0));
  g.add(box(0.38, 0.22, 0.015, toon('#c79b67'), 0, 0.74 + up, 0.19));
  for (const x of [-0.18, 0.18]) {
    g.add(box(0.022, seat, 0.022, metalMat, x, seat / 2, -0.17));
    g.add(box(0.022, 0.86 + up, 0.022, metalMat, x, (0.86 + up) / 2, 0.18));
  }
  if (cushion) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, cushion[1], 24), toon(cushion[0]));
    c.scale.z = 0.95; c.position.y = seat + 0.01 + cushion[1] / 2;
    c.castShadow = c.receiveShadow = true;
    g.add(c);
  }
  return g;
}
const furniture = new THREE.Group();
room.add(furniture);
{
  const r = rng(41);
  // pushed-back desks with chairs upside down on them, along the east wall and the back
  const spots = [[3.6, -1.2], [3.6, -0.5], [3.6, 0.2], [3.0, -1.1], [3.0, -0.3], [2.4, 2.6], [1.7, 2.65], [1.0, 2.7], [3.4, 1.4], [3.6, 2.2]];
  spots.forEach(([x, z], i) => {
    const d = desk();
    d.position.set(x, 0, z);
    d.rotation.y = (r() - 0.5) * 0.25 + (i % 2) * Math.PI;
    furniture.add(d);
    if (r() < 0.75) {
      const c = chair();
      c.rotation.set(Math.PI, (r() - 0.5) * 0.5, 0);
      c.position.set(x + (r() - 0.5) * 0.05, 0.71 + 0.88, z);
      furniture.add(c);
    }
  });
  // a pile under a dust sheet
  const sheet = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), toon('#e9e4d8'));
  sheet.scale.set(0.9, 0.85, 0.6);
  sheet.position.set(-3.3, 0.2, 2.6);
  sheet.castShadow = sheet.receiveShadow = true;
  furniture.add(sheet);
  // cardboard boxes in the corner by the board
  for (let k = 0; k < 6; k++) {
    const s = 0.32 + r() * 0.15;
    const b = box(s, s * 0.8, s, toon(['#b8895a', '#a97b4e', '#c49a68'][k % 3]), -3.9 + (k % 3) * 0.42, (s * 0.8) / 2 + (k > 2 ? 0.36 : 0), -3.2 + (k % 2) * 0.1);
    b.rotation.y = (r() - 0.5) * 0.4;
    furniture.add(b);
  }
  // teacher's desk
  const td = new THREE.Group();
  td.add(box(1.3, 0.04, 0.65, toon('#8d6a45'), 0, 0.74, 0));
  td.add(box(1.26, 0.72, 0.6, toon('#7a5a3a'), 0, 0.36, 0.02));
  td.position.set(2.2, 0, -2.75);
  furniture.add(td);
}

// light shafts from the windows, and dust floating in them
const shaftMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  uniforms: { strength: { value: 0.16 } },
  vertexShader: 'attribute float f; varying float vf; varying vec3 vp; void main(){ vf=f; vp=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: 'uniform float strength; varying float vf; varying vec3 vp; void main(){ float a = strength * smoothstep(0.0,0.08,vf) * pow(1.0-vf, 1.6) * (0.75+0.25*sin(vp.z*9.0+vp.y*3.0)); gl_FragColor=vec4(vec3(1.0,0.72,0.42)*a, 1.0); }',
});
for (const c of WINS) {
  const L = 6.5;
  const x0 = -RX;
  const corners = [V(x0, WIN_Y0, c - WIN_W / 2), V(x0, WIN_Y0, c + WIN_W / 2), V(x0, WIN_Y1, c + WIN_W / 2), V(x0, WIN_Y1, c - WIN_W / 2)];
  const far = corners.map((p) => p.clone().addScaledVector(SUN_DIR, L));
  const pos = [], f = [];
  const quad = (a, b, cc, d, fa, fb, fc, fd) => { pos.push(...a, ...b, ...cc, ...a, ...cc, ...d); f.push(fa, fb, fc, fa, fc, fd); };
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    quad(corners[i].toArray(), corners[j].toArray(), far[j].toArray(), far[i].toArray(), 0, 0, 1, 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('f', new THREE.Float32BufferAttribute(f, 1));
  const m = new THREE.Mesh(geo, shaftMat);
  m.userData.outlineParameters = { visible: false };
  scene.add(m);
}
const DUST = 700;
const dustBase = new Float32Array(DUST * 4);
{
  const r = rng(77);
  for (let i = 0; i < DUST; i++) {
    const w = WINS[i % 3];
    const s = r() * 5.5;
    const p = V(-RX, WIN_Y0 + r() * (WIN_Y1 - WIN_Y0), w + (r() - 0.5) * WIN_W).addScaledVector(SUN_DIR, s);
    dustBase.set([p.x, p.y, p.z, r() * 100], i * 4);
  }
}
const dustGeo = new THREE.BufferGeometry();
dustGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(DUST * 3), 3));
const dustSprite = canvasTex(64, 64, (g) => {
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,235,200,1)'); gr.addColorStop(1, 'rgba(255,200,140,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
});
const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ map: dustSprite, size: 0.012, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
dust.userData.outlineParameters = { visible: false };
scene.add(dust);
function updateDust(t) {
  const p = dustGeo.attributes.position;
  for (let i = 0; i < DUST; i++) {
    const [x, y, z, ph] = dustBase.subarray(i * 4, i * 4 + 4);
    p.setXYZ(i, x + Math.sin(t * 0.21 + ph) * 0.08, y + Math.sin(t * 0.13 + ph * 1.7) * 0.06 - ((t * 0.006 + ph * 0.01) % 0.3), z + Math.cos(t * 0.17 + ph * 0.6) * 0.08);
  }
  p.needsUpdate = true;
}

// ---------------------------------------------------------------- mahjong table
const TT = 0.7; // felt height
{
  const g = new THREE.Group();
  const feltTex = canvasTex(512, 512, (c, w, h) => {
    c.fillStyle = '#2f6b4c'; c.fillRect(0, 0, w, h);
    const r = rng(5);
    for (let k = 0; k < 5000; k++) { c.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${r() * 0.05})`; c.fillRect(r() * w, r() * h, 2, 2); }
    c.strokeStyle = 'rgba(255,255,255,0.06)'; c.lineWidth = 3; c.strokeRect(150, 150, 212, 212);
  });
  const felt = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), toon('#ffffff', { map: feltTex }));
  felt.rotation.x = -Math.PI / 2;
  felt.position.y = TT;
  felt.receiveShadow = true;
  felt.userData.outlineParameters = { visible: false };
  g.add(felt);
  g.add(box(0.8, 0.06, 0.8, darkWood, 0, TT - 0.031, 0));
  for (const s of [-1, 1]) {
    g.add(box(0.9, 0.03, 0.05, toon('#6b4429'), 0, TT + 0.005, s * 0.425));
    g.add(box(0.05, 0.03, 0.8, toon('#6b4429'), s * 0.425, TT + 0.005, 0));
  }
  g.add(box(0.7, 0.12, 0.7, toon('#4a3020'), 0, TT - 0.12, 0));
  for (const [x, z] of [[-0.38, -0.38], [0.38, -0.38], [-0.38, 0.38], [0.38, 0.38]]) g.add(box(0.05, TT - 0.06, 0.05, darkWood, x, (TT - 0.06) / 2, z));
  room.add(g);
  // the four chairs: two taken, two empty and pushed a bit aside
  const seats = [[0, SEAT_Z + 0.03, 0, '#d98a8a'], [0, -SEAT_Z - 0.03, Math.PI, '#7f93c9'], [0.8, 0.05, Math.PI / 2 - 0.25], [-0.78, -0.08, -Math.PI / 2 + 0.18]];
  for (const [x, z, a, cush] of seats) {
    const c = cush ? chair(SEAT_UP, [cush, CUSHION]) : chair();
    c.position.set(x, 0, z);
    c.rotation.y = a;
    room.add(c);
  }
}

// ---------------------------------------------------------------- tiles
const TW = 0.0205, TH = 0.0275, TD = 0.016, GAP = 0.0007;
const FACE = { m: 'Man', p: 'Pin', s: 'Sou' };
const HON = { E: 'Ton', S: 'Nan', W: 'Shaa', N: 'Pei', P: 'Haku', F: 'Hatsu', C: 'Chun' };
const svgName = (k) => (HON[k] ? HON[k] : FACE[k[1]] + k[0] + (k[2] === '*' ? '-Dora' : ''));
const faceTex = new Map();
async function loadFaces(kinds) {
  const img = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  const front = await img('tiles/Front.svg');
  for (const k of kinds) {
    const face = await img(`tiles/${svgName(k)}.svg`);
    faceTex.set(k, canvasTex(300, 400, (g, w, h) => {
      g.drawImage(front, 0, 0, w, h);
      g.drawImage(face, 0, 0, w, h);
      g.strokeStyle = 'rgba(120,100,70,0.5)'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
    }));
  }
}
const ivory = toon('#efe7d2');
const backMat = toon('#2f6fb3');
const tileBodyGeo = new THREE.BoxGeometry(TW, TH, TD * 0.68);
const tileBackGeo = new THREE.BoxGeometry(TW, TH, TD * 0.32);
const tilesGroup = new THREE.Group();
scene.add(tilesGroup);
const tiles = [];
function makeTile(kind) {
  const g = new THREE.Group();
  const faceMat = kind ? toon('#ffffff', { map: faceTex.get(kind) }) : ivory;
  const body = new THREE.Mesh(tileBodyGeo, [ivory, ivory, ivory, ivory, faceMat, ivory]);
  body.position.z = TD * 0.16;
  const back = new THREE.Mesh(tileBackGeo, backMat);
  back.position.z = -TD * 0.34;
  for (const m of [body, back]) { m.castShadow = true; m.receiveShadow = true; m.userData.outlineParameters = { thickness: 0.0016 }; }
  g.add(body, back);
  tilesGroup.add(g);
  const tile = { kind, obj: g, keys: [] };
  tiles.push(tile);
  return tile;
}
// poses: stand (upright, face towards yaw), up (lying face up), down (face down)
const qPose = (kind, yaw, side = false) => {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw + (side ? Math.PI / 2 : 0), 0));
  if (kind === 'up') q.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2));
  if (kind === 'down') q.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2));
  return q;
};
const pose = (x, y, z, kind, yaw, side) => ({ p: V(x, y, z), q: qPose(kind, yaw, side) });
const Y_STAND = TT + TH / 2, Y_LIE = TT + TD / 2, Y_LIE2 = TT + TD * 1.5;
const events = []; // for the sound track
function put(tile, t, ps) { tile.keys.push({ t, p: ps.p.clone(), q: ps.q.clone() }); tile.keys.sort((a, b) => a.t - b.t); }
function poseAt(tile, t) {
  const k = tile.keys;
  if (t <= k[0].t) return k[0];
  for (let i = 1; i < k.length; i++) {
    if (t < k[i].t) {
      const a = k[i - 1], b = k[i];
      const x = (t - a.t) / (b.t - a.t);
      const u = b.ease === 'in' ? x * x : b.ease === 'out' ? 1 - (1 - x) * (1 - x) : ease(x);
      const p = a.p.clone().lerp(b.p, u);
      p.y += Math.sin(Math.PI * u) * (b.lift ?? 0);
      return { p, q: a.q.clone().slerp(b.q, u) };
    }
  }
  return k[k.length - 1];
}
function move(tile, t0, t1, ps, { lift = 0.03, sound = 'clack' } = {}) {
  const from = poseAt(tile, t0);
  tile.keys = tile.keys.filter((k) => k.t <= t0);
  tile.keys.push({ t: t0, p: from.p.clone(), q: from.q.clone() });
  tile.keys.push({ t: t1, p: ps.p.clone(), q: ps.q.clone(), lift });
  if (sound) events.push({ t: t1, kind: sound });
}

// append a key (keeps the earlier ones): for multi-step motions
function key(tile, t, ps, easeKind) { tile.keys.push({ t, p: ps.p.clone(), q: ps.q.clone(), ease: easeKind }); tile.keys.sort((a, b) => a.t - b.t); }
// a tile moving by itself: it rises, hangs a moment while turning, glides over and settles
function glide(tile, t0, t1, ps, { rise = 0.05, sound = 'clack' } = {}) {
  const from = poseAt(tile, t0), d = t1 - t0;
  tile.keys = tile.keys.filter((k) => k.t <= t0);
  tile.keys.push({ t: t0, p: from.p.clone(), q: from.q.clone() });
  tile.keys.push({ t: t0 + 0.3 * d, p: from.p.clone().add(V(0, rise, 0)), q: from.q.clone().slerp(ps.q, 0.45), ease: 'out' });
  tile.keys.push({ t: t0 + 0.78 * d, p: ps.p.clone().add(V(0, rise * 0.45, 0)), q: ps.q.clone() });
  tile.keys.push({ t: t1, p: ps.p.clone(), q: ps.q.clone(), ease: 'in' });
  if (sound) events.push({ t: t1, kind: sound });
}
const SLAM_T = 29.8; // the tsumo tile hits the table
const auras = []; // { who, tile, t0, t1 }
const aura = (who, tile, t0, t1) => { auras.push({ who, tile, t0, t1 }); events.push({ t: t0, kind: 'aura', who }); };

// ---------------------------------------------------------------- the hand
// Kaika (south, z+) faces -z; her tiles face +z (yaw 0). Shizuka (north) yaw π.
const HAND_Z = 0.345;
const handX = (i) => -0.13 + i * (TW + GAP);
const DRAW_GAP = 0.012;
const MELD_Z = 0.372;
const MELD_R = 0.39; // right end of Kaika's melds (her right is +x)
const WALL_IN = 0.205;
const stackPos = (side, i) => { // centre of stack i (0..16) of a wall; side: S, N, E, W
  const a = -0.183 + i * (TW + GAP) + TW / 2;
  if (side === 'S') return { x: -a, z: WALL_IN, yaw: 0 };
  if (side === 'N') return { x: a, z: -WALL_IN, yaw: Math.PI };
  if (side === 'E') return { x: WALL_IN, z: a, yaw: Math.PI / 2 };
  return { x: -WALL_IN, z: -a, yaw: -Math.PI / 2 };
};
const wallTile = (side, i, top, kind) => {
  const s = stackPos(side, i);
  const t = makeTile(kind);
  put(t, 0, pose(s.x, top ? Y_LIE2 : Y_LIE, s.z, 'down', s.yaw));
  return t;
};

const script = {};
function buildTable() {
  // walls still standing (stacks of two, face down)
  const keep = { S: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], N: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16], W: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], E: [] };
  for (const side of 'SNW') for (const i of keep[side]) { wallTile(side, i, false); wallTile(side, i, true); }
  // the live wall's next tile: top of south stack 13, Kaika's 3m
  const S13 = stackPos('S', 13);
  // dead wall on the east side, stacks 10..16; the far end (16) holds the replacement tiles
  const dead = {};
  for (let i = 10; i <= 16; i++) { dead[`b${i}`] = wallTile('E', i, false); dead[`t${i}`] = wallTile('E', i, true); }
  // the dora indicator, already face up: top of stack 14
  const ind = [['t14', '1s'], ['t13', 'N'], ['t12', '2p'], ['t11', '8s']];
  for (const [k, kind] of ind) {
    const old = dead[k];
    old.obj.visible = false; tiles.splice(tiles.indexOf(old), 1);
    const i = Number(k.slice(1));
    const s = stackPos('E', i);
    const t = makeTile(kind);
    put(t, 0, pose(s.x, Y_LIE2, s.z, k === 't14' ? 'up' : 'down', s.yaw));
    dead[k] = t;
  }
  // the replacement tiles: 7s (top 16), red 5p (bottom 16), 8m (top 15)
  for (const [k, kind] of [['t16', '7s'], ['b16', '5p*'], ['t15', '8m']]) {
    const old = dead[k];
    const s = stackPos('E', Number(k.slice(1)));
    old.obj.visible = false; tiles.splice(tiles.indexOf(old), 1);
    const t = makeTile(kind);
    put(t, 0, pose(s.x, k[0] === 't' ? Y_LIE2 : Y_LIE, s.z, 'down', s.yaw));
    dead[k] = t;
  }
  // the 3m on top of south stack 13 (replaces the blank one there)
  const top13 = tiles.find((t) => t.keys[0].p.distanceTo(V(S13.x, Y_LIE2, S13.z)) < 1e-4);
  top13.obj.visible = false; tiles.splice(tiles.indexOf(top13), 1);
  const draw3m = makeTile('3m');
  put(draw3m, 0, pose(S13.x, Y_LIE2, S13.z, 'down', 0));

  // rivers (face up), six to a row
  const river = (kinds, who) => kinds.map((k, i) => {
    const row = Math.floor(i / 6), col = i % 6;
    const t = makeTile(k);
    const x = -0.062 + col * (TW + GAP) + TW / 2;
    const z = 0.072 + row * (TH + GAP) + TH / 2;
    if (who === 'K') put(t, 0, pose(x, Y_LIE, z, 'up', 0, false));
    else put(t, 0, pose(-x, Y_LIE, -z, 'up', Math.PI, false));
    return t;
  });
  river(['N', '1s', 'W', '9s', '2m', '4p', '1p', '8s', 'C', '2s', '6p'], 'K');
  const sRiver = river(['E', '9m', 'S', '1m', 'P', '3s', '4s', '8p', '2p', '6s'], 'S');

  // Kaika's hand: 3m3m3m 6m7m 9p9p 7s7s7s, and a pon of 5p (called from Shizuka: middle tile sideways)
  const kinds = ['3m', '3m', '3m', '6m', '7m', '9p', '9p', '7s', '7s', '7s'];
  const hand = kinds.map((k, i) => { const t = makeTile(k); put(t, 0, pose(handX(i), Y_STAND, HAND_Z, 'stand', 0)); return t; });
  const ponX = [MELD_R - TW / 2, MELD_R - TW - TH / 2, MELD_R - TW - TH - TW / 2];
  const pon = ponX.map((x, i) => { const t = makeTile('5p'); put(t, 0, pose(x, Y_LIE, i === 1 ? MELD_Z + (TH - TW) / 2 : MELD_Z, 'up', 0, i === 1)); return t; });
  // Shizuka's hand, 13 tiles standing towards her, and the tile she is about to throw
  const sHand = [];
  for (let i = 0; i < 13; i++) { const t = makeTile(i === 9 ? 'F' : 'P'); put(t, 0, pose(-handX(i) - 0.01, Y_STAND, -HAND_Z, 'stand', Math.PI)); sHand.push(t); }
  // the last tile of south stack 14 (bottom): Shizuka's draw
  const s14 = wallTile('S', 14, false, 'P');
  Object.assign(script, { dead, draw3m, hand, pon, sHand, sRiver, s14 });
}

// ---------------------------------------------------------------- the action
const LINES = [];
const say = (t0, t1, who, text) => LINES.push({ t0, t1, who, text });
const CALLS = [];
const call = (t0, t1, text) => CALLS.push({ t0, t1, text });
const reaches = { K: [], S: [] }; // hand IK jobs: { t0, t1, tile, pre, post }
const reach = (who, t0, t1, tile, extra = {}) => reaches[who].push({ t0, t1, tile, pre: 0.4, post: 0.45, ...extra });

function choreograph() {
  const { dead, draw3m, hand, pon, sHand, sRiver, s14 } = script;
  // Rules of this cut: anything taken from or turned over on the wall moves by itself, wrapped in the player's aura
  // (Kaika blue, Shizuka pink); calls (kan) and sorting the hand are done by hand.

  // 9.0: Shizuka draws (by aura) the last tile of south stack 14 to her draw slot
  const sDraw = pose(-handX(13) - 0.01 - DRAW_GAP, Y_STAND, -HAND_Z, 'stand', Math.PI);
  glide(s14, 9.0, 9.75, sDraw);
  aura('S', s14, 9.0, 9.75);
  // 10.6: she throws a Hatsu (her 10th tile) to her river, row 2 col 4 — a discard, by hand
  {
    const t = sHand[9];
    const x = -(-0.062 + 4 * (TW + GAP) + TW / 2), z = -(0.072 + (TH + GAP) + TH / 2);
    move(t, 10.6, 11.15, pose(x, Y_LIE, z, 'up', Math.PI), { lift: 0.04 });
    reach('S', 10.6, 11.15, t);
    // and sorts: tiles 10..12 close the gap, the drawn tile goes to the end
    for (let i = 10; i < 13; i++) move(sHand[i], 11.3, 11.6, pose(-handX(i - 1) - 0.01, Y_STAND, -HAND_Z, 'stand', Math.PI), { lift: 0, sound: null });
    move(s14, 11.35, 11.75, pose(-handX(12) - 0.01, Y_STAND, -HAND_Z, 'stand', Math.PI), { lift: 0.012 });
    reach('S', 11.35, 11.75, s14, { pre: 0.3, post: 0.4 });
  }
  say(7.0, 10.2, 'S', 'Última mano. Vamos parejas: 25.000 cada una.');
  // 12.9: Kaika draws the 3m — by aura
  const drawPos = (n) => pose(handX(n) + DRAW_GAP, Y_STAND, HAND_Z, 'stand', 0);
  glide(draw3m, 12.9, 13.7, drawPos(10));
  aura('K', draw3m, 12.9, 13.7);
  say(14.0, 15.4, 'K', 'Kan.');
  call(14.0, 15.0, 'カン');
  events.push({ t: 14.0, kind: 'call' });

  const kanX = (start, j) => start - TW / 2 - j * (TW + GAP);
  const GATHER_Z = HAND_Z - 0.058; // in front of the hand, where a call is shown before it goes to the edge
  // closed kan: the three from the hand come forward and lie face up, the fourth joins them, then her hand
  // pushes the four to the edge of the table, turning the two ends face down
  const GATHER_R = Number(QS0.get('gx') ?? 0.075); // right end of the row shown in front of the hand
  const ankan = (fromHand, extra, R, t0) => {
    const tiles = [extra, ...fromHand]; // right to left
    fromHand.forEach((t, k) => {
      const j = k + 1;
      move(t, t0 + k * 0.06, t0 + 0.42 + k * 0.06, pose(kanX(GATHER_R, j), Y_LIE, GATHER_Z, 'up', 0), { lift: 0.035, sound: k === 2 ? 'clack' : null });
    });
    reach('K', t0, t0 + 0.54, fromHand[1]);
    move(extra, t0 + 0.55, t0 + 0.92, pose(kanX(GATHER_R, 0), Y_LIE, GATHER_Z, 'up', 0), { lift: 0.03 });
    reach('K', t0 + 0.55, t0 + 0.92, extra, { pre: 0.1, post: 0.15 });
    const p0 = t0 + 1.3; // a beat with the four face up in front of her
    // pushed as one row: out to the right in front of the hand, then in to the edge, the ends turning over
    tiles.forEach((t, j) => {
      const mid = pose(kanX(R, j), Y_LIE, GATHER_Z, 'up', 0);
      move(t, p0, p0 + 0.45, mid, { lift: 0.002, sound: null });
      move(t, p0 + 0.5 + j * 0.03, p0 + 0.8 + j * 0.03, pose(kanX(R, j), Y_LIE, MELD_Z, j === 0 || j === 3 ? 'down' : 'up', 0), { lift: j === 0 || j === 3 ? 0.012 : 0.003, sound: j === 3 ? 'kan' : null });
    });
    reach('K', p0, p0 + 0.9, tiles[1], { pre: 0.15, off: V(-0.03, 0, 0.02) });
    return p0 + 0.9;
  };
  // 15.2: ankan of 3m, left of the pon
  const kan1R = MELD_R - 2 * TW - TH - 0.008;
  const end1 = ankan([hand[2], hand[1], hand[0]], draw3m, kan1R, 15.2);
  // sorting by hand: 6m 7m 9p 9p 7s 7s 7s close up to slots 0..6
  let rest = hand.slice(3);
  rest.forEach((t, j) => move(t, end1 + 0.05, end1 + 0.4, pose(handX(j), Y_STAND, HAND_Z, 'stand', 0), { lift: 0, sound: null }));
  reach('K', end1 + 0.05, end1 + 0.4, rest[1], { pre: 0.25, post: 0.35 });
  // new dora indicator and the replacement tile: by aura
  const flip = (tile, t0) => {
    const s = poseAt(tile, t0);
    glide(tile, t0, t0 + 0.6, { p: s.p, q: qPose('up', Math.PI / 2) }, { rise: 0.035, sound: 'flip' });
    aura('K', tile, t0, t0 + 0.6);
  };
  flip(dead.t13, 16.75);
  glide(dead.t16, 17.5, 18.35, drawPos(7));
  aura('K', dead.t16, 17.5, 18.35);

  say(19.15, 20.5, 'K', 'Kan.');
  call(19.15, 20.1, 'カン');
  events.push({ t: 19.15, kind: 'call' });
  // 20.7: ankan of 7s
  const kan2R = kanX(kan1R, 3) - TW / 2 - 0.008;
  ankan([rest[6], rest[5], rest[4]], dead.t16, kan2R, 20.7);
  rest = rest.slice(0, 4); // 6m 7m 9p 9p
  flip(dead.t12, 22.25);
  glide(dead.b16, 22.85, 23.55, drawPos(4));
  aura('K', dead.b16, 22.85, 23.55);

  say(23.75, 25.2, 'S', '¿Otra...?');
  say(25.5, 26.8, 'K', 'Kan.');
  call(25.5, 26.5, 'カン');
  events.push({ t: 25.5, kind: 'call' });
  // 26.0: added kan — the red 5p is shown in front of the pon, then her hand slides it in next to the sideways tile
  {
    const fx = MELD_R - TW - TH / 2, fz = MELD_Z + (TH - TW) / 2 - TW - GAP;
    move(dead.b16, 26.0, 26.4, pose(fx, Y_LIE, GATHER_Z - 0.01, 'up', 0, true), { lift: 0.035 });
    reach('K', 26.0, 26.4, dead.b16);
    move(dead.b16, 26.62, 26.95, pose(fx, Y_LIE, fz, 'up', 0, true), { lift: 0.004, sound: 'kan' });
    reach('K', 26.62, 26.95, dead.b16, { pre: 0.2 });
  }
  flip(dead.t11, 27.25);
  glide(dead.t15, 27.85, 28.6, drawPos(4));
  aura('K', dead.t15, 27.85, 28.6);

  // 29.2: tsumo — she lifts the 8m and slams it face up on the table; it bounces, a shock wave runs over the felt
  say(29.3, 30.6, 'K', 'Tsumo.');
  const WIN_Z = HAND_Z - 0.004;
  const slamP = pose(handX(4) + DRAW_GAP, Y_LIE, WIN_Z, 'up', 0);
  {
    const T = dead.t15, x = handX(4) + DRAW_GAP;
    const high = { p: V(x, TT + 0.11, HAND_Z - 0.035), q: qPose('up', 0).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.35)) };
    const higher = { p: V(x, TT + 0.125, HAND_Z - 0.03), q: qPose('up', 0).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.5)) };
    move(T, 29.15, 29.5, high, { lift: 0, sound: null });
    move(T, 29.5, 29.72, higher, { lift: 0, sound: null });
    key(T, SLAM_T, slamP, 'in'); // falls, accelerating
    key(T, SLAM_T + 0.08, { p: slamP.p.clone().add(V(0, 0.009, 0)), q: slamP.q }, 'out');
    key(T, SLAM_T + 0.16, slamP, 'in');
    key(T, SLAM_T + 0.2, { p: slamP.p.clone().add(V(0, 0.002, 0)), q: slamP.q }, 'out');
    key(T, SLAM_T + 0.24, slamP, 'in');
    events.push({ t: SLAM_T, kind: 'slam' });
    reach('K', 29.15, SLAM_T + 0.25, T, { pre: 0.3, post: 0.5, off: V(0.02, 0.0, 0.045) }); // holds it from behind, the face stays in view
    // the standing tiles next to it jump
    rest.forEach((t, j) => { const s = poseAt(t, SLAM_T); move(t, SLAM_T + 0.01 + j * 0.01, SLAM_T + 0.13 + j * 0.01, { p: s.p, q: s.q }, { lift: 0.006 - j * 0.001, sound: null }); });
  }
  say(30.8, 32.6, 'K', 'Rinshan kaihou.');
  call(30.8, 32.4, '嶺上開花');
  events.push({ t: 30.8, kind: 'win' });
  rest.forEach((t, j) => move(t, 31.05 + j * 0.05, 31.5 + j * 0.05, pose(handX(j), Y_LIE, WIN_Z, 'up', 0), { lift: 0.006, sound: j === 3 ? 'reveal' : null }));
  say(33.0, 35.6, 'S', 'Sankantsu, rinshan kaihou, aka dora...');
  say(35.8, 37.4, 'S', 'Mangan. 8.000.');
  void pon; void sRiver;
}

// ---------------------------------------------------------------- aura and impact effects
const AURA_COL = { K: new THREE.Color('#3f9bff'), S: new THREE.Color('#ff6fb5') };
const softTex = canvasTex(128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.75)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
});
const fxPool = [];
function fxSprite() {
  const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  m.userData.outlineParameters = { visible: false }; m.visible = false; m.renderOrder = 5;
  scene.add(m); fxPool.push(m); return m;
}
for (let i = 0; i < 40; i++) fxSprite();
const ringMat = (op) => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
const rings = [0, 1, 2].map((i) => {
  const r = new THREE.Mesh(new THREE.RingGeometry(i === 2 ? 0.8 : 0.9, 1, 96), ringMat(0));
  r.rotation.x = -Math.PI / 2; r.userData.outlineParameters = { visible: false }; r.visible = false; r.renderOrder = 4;
  scene.add(r); return r;
});
const WIND = 14; // streaks of air thrown out by the tsumo
const windRnd = rng(91), windDirs = Array.from({ length: WIND }, (_, i) => [(i / WIND) * Math.PI * 2 + windRnd() * 0.3, 0.6 + windRnd() * 0.6]);
function updateFX(t) {
  let n = 0;
  const spr = () => { const m = fxPool[n++] || fxSprite(); m.visible = true; return m; };
  for (const m of fxPool) m.visible = false;
  // auras: a glow round the tile and a short trail behind it while it moves
  for (const a of auras) {
    const w = smooth(a.t0 - 0.25, a.t0, t) * (1 - smooth(a.t1, a.t1 + 0.45, t));
    if (w <= 0) continue;
    const col = AURA_COL[a.who];
    const p = poseAt(a.tile, t).p;
    const pulse = 1 + 0.12 * Math.sin(t * 18 + a.t0 * 7);
    let m = spr(); m.position.copy(p); m.scale.setScalar(0.085 * pulse); m.material.color.copy(col); m.material.opacity = 0.85 * w;
    m = spr(); m.position.copy(p); m.scale.setScalar(0.04); m.material.color.copy(col).lerp(new THREE.Color(1, 1, 1), 0.6); m.material.opacity = 0.6 * w;
    if (t > a.t0 && t < a.t1 + 0.1) for (let k = 1; k <= 6; k++) {
      m = spr(); m.position.copy(poseAt(a.tile, t - k * 0.03).p); m.scale.setScalar(0.05 * (1 - k / 8)); m.material.color.copy(col); m.material.opacity = 0.45 * w * (1 - k / 7);
    }
    // a soft flash on the wall where it left from
    const f0 = smooth(a.t0 - 0.1, a.t0 + 0.05, t) * (1 - smooth(a.t0 + 0.1, a.t0 + 0.5, t));
    if (f0 > 0) { m = spr(); m.position.copy(poseAt(a.tile, a.t0).p); m.scale.setScalar(0.06 + 0.05 * smooth(a.t0, a.t0 + 0.5, t)); m.material.color.copy(col); m.material.opacity = 0.7 * f0; }
  }
  // tsumo: shock rings over the felt, streaks of wind, a flash at the impact
  const u = t - SLAM_T;
  for (const r of rings) r.visible = false;
  if (u >= 0 && u < 1.0) {
    const c = poseAt(script.dead.t15, SLAM_T).p;
    [[0.5, 0.32, 0.9], [0.75, 0.2, 0.6], [0.35, 0.12, 1.0]].forEach(([dur, rad, op], i) => {
      const k = clamp(u / dur); if (k >= 1) return;
      const r = rings[i]; r.visible = true;
      r.position.set(c.x, TT + 0.002 + i * 0.001, c.z);
      r.scale.setScalar(0.01 + rad * (1 - (1 - k) ** 3));
      r.material.opacity = op * (1 - k) ** 1.5;
      r.material.color.copy(i === 1 ? AURA_COL.K : new THREE.Color(1, 0.95, 0.85));
    });
    const fl = 1 - clamp(u / 0.18);
    if (fl > 0) { const m = spr(); m.position.copy(c).add(V(0, 0.01, 0)); m.scale.setScalar(0.06 + 0.12 * (1 - fl)); m.material.color.set(1, 0.97, 0.9); m.material.opacity = fl; }
    for (const [ang, sp] of windDirs) {
      const k = clamp(u / (0.45 * sp)); if (k >= 1) continue;
      for (let j = 0; j < 3; j++) {
        const d = 0.02 + (0.22 * sp) * (1 - (1 - k) ** 2) - j * 0.012;
        if (d < 0.015) continue;
        const m = spr(); m.position.set(c.x + Math.cos(ang) * d, TT + 0.006 + 0.01 * k, c.z + Math.sin(ang) * d);
        m.scale.setScalar(0.014 * (1 - j * 0.25)); m.material.color.set(0.85, 0.92, 1); m.material.opacity = 0.7 * (1 - k) * (1 - j * 0.3);
      }
    }
  }
}

// ---------------------------------------------------------------- the notebook
const pad = { w: 0.15, h: 0.2 };
const padCanvas = document.createElement('canvas');
padCanvas.width = 600; padCanvas.height = 800;
const padTex = new THREE.CanvasTexture(padCanvas);
padTex.colorSpace = THREE.SRGBColorSpace;
padTex.anisotropy = 8;
const padMesh = new THREE.Mesh(new THREE.PlaneGeometry(pad.w, pad.h), toon('#ffffff', { map: padTex }));
padMesh.rotation.set(-Math.PI / 2, 0, Math.PI + 0.12);
padMesh.position.set(-0.29, TT + 0.006, -0.3);
padMesh.receiveShadow = true;
padMesh.userData.outlineParameters = { thickness: 0.0016 };
scene.add(padMesh);
const padBase = box(pad.w + 0.008, 0.005, pad.h + 0.008, toon('#3a3550'), 0, 0, 0);
padBase.rotation.y = 0.12 + Math.PI;
padBase.position.set(-0.29, TT + 0.0028, -0.3);
scene.add(padBase);
const pen = box(0.009, 0.009, 0.16, toon('#c9d6e8'), 0, 0, 0);
pen.userData.outlineParameters = { thickness: 0.002 };
scene.add(pen);
// written entries: [text, x, y, t0 (when the pen starts), dur]
const ROWS = [
  ['Kaika', 250, 120, -1, 0], ['Shizuka', 420, 120, -1, 0],
  ['1ª', 80, 230, -1, 0], ['-20', 260, 230, -1, 0], ['+10', 440, 230, -1, 0],
  ['2ª', 80, 330, -1, 0], ['+7', 270, 330, -1, 0], ['-17', 440, 330, -1, 0],
  ['3ª', 80, 430, 38.6, 0.5], ['+13', 260, 430, 39.3, 0.7], ['-23', 440, 430, 40.2, 0.7],
  ['Total', 60, 580, 41.6, 0.8], ['0', 285, 580, 42.8, 0.4], ['-30', 440, 580, 43.5, 0.7],
];
const CIRCLE = { x: 295, y: 562, t0: 44.6, dur: 0.7 };
function drawPad(t) {
  const g = padCanvas.getContext('2d');
  const w = padCanvas.width, h = padCanvas.height;
  g.fillStyle = '#f7f2e4'; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(80,120,190,0.35)'; g.lineWidth = 2;
  for (let y = 160; y < h; y += 50) { g.beginPath(); g.moveTo(0, y + 30); g.lineTo(w, y + 30); g.stroke(); }
  g.strokeStyle = 'rgba(200,60,60,0.4)'; g.beginPath(); g.moveTo(190, 0); g.lineTo(190, h); g.stroke();
  g.strokeStyle = '#273047'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(40, 500); g.lineTo(560, 500); g.stroke();
  g.fillStyle = '#273047';
  g.font = '700 64px Hand';
  for (const [text, x, y, t0, dur] of ROWS) {
    if (t0 >= 0 && t < t0) continue;
    const u = t0 < 0 ? 1 : clamp((t - t0) / dur);
    const tw = g.measureText(text).width;
    g.save();
    g.beginPath(); g.rect(x - 4, y - 70, (tw + 8) * u, 100); g.clip();
    g.fillText(text, x, y);
    g.restore();
  }
  if (t > CIRCLE.t0) {
    const u = clamp((t - CIRCLE.t0) / CIRCLE.dur);
    g.strokeStyle = '#b8282e'; g.lineWidth = 6;
    g.beginPath(); g.ellipse(CIRCLE.x, CIRCLE.y - 20, 58, 52, -0.2, -2.2, -2.2 + u * Math.PI * 2.15); g.stroke();
  }
  padTex.needsUpdate = true;
}
// where the pen tip is (in pad pixels) at time t, or null when it rests
function penTip(t) {
  for (const [text, x, y, t0, dur] of ROWS) {
    if (t0 >= 0 && t >= t0 && t <= t0 + dur) {
      const g = padCanvas.getContext('2d'); g.font = '700 64px Hand';
      const u = (t - t0) / dur;
      return [x + g.measureText(text).width * u, y - 18 + Math.sin(u * 40) * 14, true];
    }
  }
  if (t >= CIRCLE.t0 && t <= CIRCLE.t0 + CIRCLE.dur) {
    const a = -2.2 + ((t - CIRCLE.t0) / CIRCLE.dur) * Math.PI * 2.15;
    return [CIRCLE.x + Math.cos(a) * 58, CIRCLE.y - 20 + Math.sin(a) * 52, true];
  }
  return null;
}
const padPoint = (px, py, lift = 0) => {
  const local = V((px / 600 - 0.5) * pad.w, (0.5 - py / 800) * pad.h, lift);
  padMesh.updateMatrixWorld();
  return local.applyMatrix4(padMesh.matrixWorld);
};
for (const [, , , t0, dur] of ROWS) if (t0 >= 0) events.push({ t: t0, kind: 'write', dur });
events.push({ t: CIRCLE.t0, kind: 'write', dur: CIRCLE.dur });
say(44.9, 47.0, 'S', '...¿Cero? ¿Otra vez cero?');
say(47.6, 51.2, 'K', 'Perdón... es la costumbre.');
say(52.6, 56.2, 'S', 'Otra partida. Y esta vez, en serio.');


// ---------------------------------------------------------------- eyes
// blinks every 2.6..5 s (deterministic), plus held expressions
const BLINK_LEN = 0.13;
const blinks = {};
for (const [id, seed] of [['kaika', 3], ['shizuka', 11]]) {
  const list = []; let x = seed, t = 0.8 + seed * 0.07;
  while (t < 62) { list.push(t); x = (x * 9301 + 49297) % 233280; t += 2.6 + 2.4 * (x / 233280); }
  blinks[id] = list;
}
const EXPRESSIONS = {
  kaika: [[48.3, 50.7, 'smile'], [55.3, 58.6, 'smile']],
  shizuka: [[52.5, 53.15, 'closed']],
};
function eyeMode(id, t) {
  for (const [a, b, m] of EXPRESSIONS[id] || []) if (t >= a && t < b) return m;
  for (const b of blinks[id] || []) if (t >= b && t < b + BLINK_LEN) return 'closed';
  return 'open';
}

// ---------------------------------------------------------------- characters
const loader = new GLTFLoader();
const GESTURE_FILES = {
  kaika: { rascar: ['modelos/kaika_rascar.glb', /^(Spine|neck|Head)/] },
  shizuka: { lentes: 'modelos/shizuka_lentes.glb' },
};
// [t0, t1, gesture, clip time at t0 (or a function of the time since t0), speed, fade in, fade out]
const scratch = (u) => (u < 0.8 ? 1.3 + u * 1.1 : 2.18 + 0.3 * (0.5 - 0.5 * Math.cos((Math.min(u, 2.6) - 0.8) * 8)));
const GESTURES = {
  kaika: [
    [47.9, 51.1, 'rascar', scratch, 1, 0.5, 0.7],
    [55.0, 58.9, 'Sitting_Clap', 0.1, 0.85, 0.4, 0.6],
  ],
  shizuka: [
    [23.5, 25.45, 'lentes', 0.15, 1.0, 0.3, 0.45],
    [45.6, 47.45, 'Sit_Hands_on_Head_Lean_Back', 0.6, 1.45, 0.4, 0.6],
    [52.35, 60.5, 'Sit_on_Chair_Arms_Crossed', 1.2, 0.5, 0.9, 0.5],
  ],
};
// procedural head tilts: [t0, t1, roll (toward her right +), pitch (down +)]
const HEAD = {
  kaika: [[48.0, 51.0, 0.2, 0.12], [30.6, 31.6, 0, -0.08]],
  shizuka: [[44.7, 45.7, 0, 0.12], [52.6, 53.4, 0, 0.1]],
};
function headTilt(p, t) {
  const h = p.bones.Head; if (!h) return;
  for (const [a, b, roll, pitch] of HEAD[p.id] || []) {
    if (t < a || t > b) continue;
    const w = Math.min(smooth(a, a + 0.35, t), 1 - smooth(b - 0.4, b, t));
    const fwd = V(0, 0, 1).applyQuaternion(p.holder.quaternion);
    const left = V(1, 0, 0).applyQuaternion(p.holder.quaternion); // pitch about it: + is down
    h.rotateOnWorldAxis(fwd, roll * w);
    h.rotateOnWorldAxis(left, pitch * w);
  }
}
let gestureForce = null;
const _gq = new THREE.Quaternion();
// blends the active gesture over the current pose; returns its weight (arms IK is scaled by 1 - weight)
function applyGesture(p, t) {
  let g = null, w = 0, ct = 0;
  if (gestureForce && gestureForce[p.id]) { const f = gestureForce[p.id]; g = p.gestures[f[0]]; w = 1; ct = f[1]; }
  else for (const [a, b, name, c0, sp = 1, fi = 0.4, fo = 0.5] of GESTURES[p.id] || []) {
    if (t < a || t > b) continue;
    g = p.gestures[name]; ct = typeof c0 === 'function' ? c0(t - a) : c0 + (t - a) * sp;
    w = Math.min(smooth(a, a + fi, t), 1 - smooth(b - fo, b, t));
  }
  if (!g || w <= 0) return 0;
  ct = clamp(ct, 0, g.duration);
  for (const { bone, interp } of g.tracks) {
    const b = p.bones[bone]; if (!b) continue;
    const v = interp.evaluate(ct);
    _gq.set(v[0], v[1], v[2], v[3]);
    b.quaternion.slerp(_gq, w);
  }
  p.root.updateMatrixWorld(true);
  return w;
}
const people = {};
// Character shading (anime / Persona-style): the characters do not take the room's lights or shadows.
// Each one is lit by a matcap redrawn every frame from the sun direction seen from the camera:
// one flat lit tone, one cool shadow tone with a hard edge, and a warm rim on the window side.
const OLD_SHADE = QS0.get('shade') === 'old';
const CHAR_LIGHT = { lit: [0.9, 0.85, 0.8], shadow: [0.7, 0.6, 0.7], rim: [1.0, 0.78, 0.5], edge: -0.12 };
function makeMatcap() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return { c, g: c.getContext('2d'), tex, img: null };
}
const _lv = new THREE.Vector3(), _uv3 = new THREE.Vector3();
function drawMatcap(m, cam) {
  // light direction in view space: the sun, pulled toward the camera and up so faces stay mostly lit
  _lv.copy(SUN_DIR).negate().transformDirection(cam.matrixWorldInverse);
  _uv3.set(0, 1, 0).transformDirection(cam.matrixWorldInverse);
  const L = _lv.clone().multiplyScalar(1.0).add(V(0, 0, 0.75)).addScaledVector(_uv3, 0.45).normalize();
  const rimDir = V(_lv.x, _lv.y, 0); if (rimDir.lengthSq() < 1e-4) rimDir.set(1, 0, 0); rimDir.normalize();
  const N = 128, img = m.img || (m.img = m.g.createImageData(N, N));
  const { lit, shadow, rim, edge } = CHAR_LIGHT;
  const sRGB = (x) => Math.round(255 * Math.pow(clamp(x), 1 / 2.2));
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    let x = (i + 0.5) / N * 2 - 1, y = 1 - (j + 0.5) / N * 2;
    let r2 = x * x + y * y; if (r2 > 1) { const k = 1 / Math.sqrt(r2); x *= k; y *= k; r2 = 1; }
    const z = Math.sqrt(1 - r2);
    const d = x * L.x + y * L.y + z * L.z;
    const l = clamp((d - edge) / 0.06 + 0.5);
    let r = shadow[0] + (lit[0] - shadow[0]) * l, g = shadow[1] + (lit[1] - shadow[1]) * l, b = shadow[2] + (lit[2] - shadow[2]) * l;
    // rim: grazing normals on the sun side
    const side = (x * rimDir.x + y * rimDir.y) / Math.max(1e-3, Math.sqrt(r2));
    const rm = clamp(((1 - z) - 0.62) / 0.06) * clamp((side - 0.15) / 0.2) * 0.85;
    r += (rim[0] - r) * rm; g += (rim[1] - g) * rm; b += (rim[2] - b) * rm;
    const o = (j * N + i) * 4;
    img.data[o] = sRGB(r); img.data[o + 1] = sRGB(g); img.data[o + 2] = sRGB(b); img.data[o + 3] = 255;
  }
  m.g.putImageData(img, 0, 0); m.tex.needsUpdate = true;
}
function updateMatcaps(cam) {
  cam.updateMatrixWorld(true);
  for (const p of Object.values(people)) if (p.matcap) drawMatcap(p.matcap, cam);
}
// Character outline: our own inverted hull (instead of OutlineEffect) so the thickness can vary per vertex.
// On the front of the face (skin texels, weighted to the head, facing forward) it fades out, so the
// mesh's folds at the mouth and nose do not get drawn as lines; silhouettes, hair and clothes keep it.
const OUTLINE = { thickness: 0.0045, color: new THREE.Color(0.1, 0.05, 0.06) };
function outlineWeights(mesh, faceSkin) {
  const g = mesh.geometry, pos = g.attributes.position, nrm = g.attributes.normal, uv = g.attributes.uv;
  const si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const bones = mesh.skeleton.bones, headIdx = bones.findIndex((b) => b.name === 'Head'), frontIdx = bones.findIndex((b) => b.name === 'headfront');
  const bindPos = (i) => new THREE.Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[i].clone().invert());
  const headP = bindPos(headIdx), fwd = bindPos(frontIdx).sub(headP); fwd.y = 0; fwd.normalize();
  // texture pixels to tell skin apart
  const img = mesh.material.map.image, N = 512;
  const cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g2 = cv.getContext('2d', { willReadFrequently: true }); g2.drawImage(img, 0, 0, N, N);
  const px = g2.getImageData(0, 0, N, N).data;
  const w = new Float32Array(pos.count);
  const n = new THREE.Vector3();
  let faded = 0;
  for (let i = 0; i < pos.count; i++) {
    let head = 0;
    for (let k = 0; k < 4; k++) { const b = si.getComponent(i, k); if (b === headIdx || b === frontIdx) head += sw.getComponent(i, k); }
    n.fromBufferAttribute(nrm, i);
    const facing = clamp((n.dot(fwd) - 0.15) / 0.35);
    const x = Math.min(N - 1, Math.floor(uv.getX(i) * N)), y = Math.min(N - 1, Math.floor(uv.getY(i) * N));
    const o = (y * N + x) * 4, r = px[o], gg = px[o + 1], b = px[o + 2];
    const skin = faceSkin(r, gg, b) ? 1 : 0;
    const f = clamp((head - 0.5) / 0.3) * facing * skin;
    w[i] = 1 - f;
    if (f > 0.5) faded++;
  }
  const mit = g.userData.mitten;
  if (mit) for (let i = 0; i < w.length; i++) if (mit[i] > 0) w[i] = Math.min(w[i], 1 - 2.2 * mit[i]);
  g.setAttribute('aOutline', new THREE.BufferAttribute(w, 1));
  return faded;
}
// Softer jaw: Meshy gave both a long V chin. Below the mouth, widen the face and pull the chin up a bit.
// Heights are measured from the Head bone in bind space (metres): mouth and chin bottom.
const JAW = {
  kaika: { mouth: 0.037, chin: 0.0, widen: Number(QS0.get('kw') ?? 0.24), lift: Number(QS0.get('kl') ?? 0.06), tipLift: Number(QS0.get('kt') ?? 0.22), tipR: Number(QS0.get('kr') ?? 0.03) },
  shizuka: { mouth: 0.03, chin: -0.01, widen: 0.3, lift: 0.18 },
};
function softenJaw(mesh, cfg) {
  if (!cfg || QS0.get('jaw') !== 'on') return 0; // the chibi faces need no jaw fix
  const g = mesh.geometry, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const bones = mesh.skeleton.bones, hi = bones.findIndex((b) => b.name === 'Head'), fi = bones.findIndex((b) => b.name === 'headfront');
  const bp = (i) => new THREE.Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[i].clone().invert());
  const H = bp(hi), fwd = bp(fi).sub(H); fwd.y = 0; fwd.normalize();
  const lat = V(0, 1, 0).cross(fwd).normalize();
  const v = V(0, 0, 0); let moved = 0;
  for (let i = 0; i < pos.count; i++) {
    let head = 0;
    for (let k = 0; k < 4; k++) { const b = si.getComponent(i, k); if (b === hi || b === fi) head += sw.getComponent(i, k); }
    if (head < 0.05) continue;
    v.fromBufferAttribute(pos, i).sub(H);
    const y = v.y, x = v.dot(lat), f = v.dot(fwd);
    if (y > cfg.mouth + 0.012 || y < cfg.chin - 0.03) continue;
    // front of the face only (not the hair behind or at the sides)
    const front = clamp((f + 0.01) / 0.03) * (1 - clamp((Math.abs(x) - 0.07) / 0.015));
    if (front <= 0) continue;
    const t = clamp((cfg.mouth + 0.012 - y) / (cfg.mouth + 0.012 - cfg.chin));
    const w = head * front;
    // widen more toward the bottom (convex jaw), lift the centre most (blunt, rounded tip)
    const tw = Math.sin(t * Math.PI / 2);
    const dx = x * cfg.widen * tw * w;
    const tipW = Math.exp(-((x / (cfg.tipR || 0.03)) ** 2));
    const dy = (cfg.mouth + 0.012 - y) * (cfg.lift + (cfg.tipLift || 0) * tipW) * t * w;
    v.addScaledVector(lat, dx); v.y += dy; v.add(H);
    pos.setXYZ(i, v.x, v.y, v.z); moved++;
  }
  pos.needsUpdate = true; g.computeBoundingSphere();
  return moved;
}
// Chibi hands without fingers: Meshy modelled fingers anyway, so at load time the hand vertices past the
// wrist are pushed onto an ellipsoid fitted to the hand (a mitten). For Kaika it is also shrunk back into the sleeve.
const MITTEN = {
  // paint: 'skin' (a flat skin texel) or 'sleeve' (a texel of the forearm cloth: the hand reads as the end of the sleeve)
  kaika: { start: Number(QS0.get('mk0') ?? 0.1), size: Number(QS0.get('mks') ?? 0.55), back: Number(QS0.get('mkb') ?? 0.3), paint: 'sleeve' },
  shizuka: { start: Number(QS0.get('ms0') ?? 0.2), size: Number(QS0.get('mss') ?? 0.8), back: Number(QS0.get('msb') ?? 0.12), paint: 'skin' },
};
// Meshy's auto-skinning gave the arm bones a lot of hair (and some body) that hangs beside the arms in the A-pose,
// so raising an arm dragged and stretched those parts. Vertices far from the arm (shoulder to past the hand) hand their
// arm weight over to the chest bone; the sleeve itself (within ARM_R of the bones) keeps it, with a soft edge.
// [inner radius: below it a vertex always stays on the arm; outer radius: past it, always off the arm; hair texel test in between]
const ARM_R = {
  kaika: [Number(QS0.get('akr') ?? 0.04), 0.075, (r, g, b) => (r + g + b) / 3 < 85],
  shizuka: [Number(QS0.get('asr') ?? 0.035), 0.075, (r, g, b) => { const l = (r + g + b) / 3, s = Math.max(r, g, b) - Math.min(r, g, b); return l > 165 && l < 234 && s < 30; }],
};
function fixArmWeights(mesh, cfg) {
  if (!cfg || QS0.get('armfix') === 'off') return 0;
  const [R, R2, isHair] = cfg;
  const texel = texelReader(mesh.material.map.image), uvA = mesh.geometry.attributes.uv;
  const g = mesh.geometry, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const bones = mesh.skeleton.bones, B = (n) => bones.findIndex((b) => b.name === n);
  const bp = (i) => new THREE.Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[i].clone().invert());
  const chest = B('Spine');
  const seg = (v, a, b) => { const ab = b.clone().sub(a); const t = clamp(v.clone().sub(a).dot(ab) / ab.lengthSq()); return v.distanceTo(a.clone().addScaledVector(ab, t)); };
  const sides = ['Left', 'Right'].map((side) => {
    const ids = ['Shoulder', 'Arm', 'ForeArm', 'Hand'].map((n) => B(side + n));
    const A = bp(B(side + 'Arm')), E = bp(B(side + 'ForeArm')), H = bp(B(side + 'Hand'));
    const T = H.clone().addScaledVector(H.clone().sub(E).normalize(), 0.09); // past the hand: the hand itself
    return { ids, A, E, H, T };
  });
  const v = new THREE.Vector3(); let changed = 0;
  for (let i = 0; i < pos.count; i++) {
    const inf = new Map();
    for (let k = 0; k < 4; k++) { const b = si.getComponent(i, k), w = sw.getComponent(i, k); if (w > 0) inf.set(b, (inf.get(b) || 0) + w); }
    v.fromBufferAttribute(pos, i);
    let moved = false;
    for (const sd of sides) {
      let wa = 0; for (const id of sd.ids) wa += inf.get(id) || 0;
      if (wa <= 0) continue;
      const d = Math.min(seg(v, sd.A, sd.E), seg(v, sd.E, sd.H), seg(v, sd.H, sd.T));
      let keep = 1 - clamp((d - R2) / 0.015);
      if (d > R && keep > 0 && isHair(...texel(uvA.getX(i), uvA.getY(i)))) keep = 1 - clamp((d - R) / 0.01);
      if (keep >= 1) continue;
      for (const id of sd.ids) { const w = inf.get(id); if (w) { inf.set(id, w * keep); inf.set(chest, (inf.get(chest) || 0) + w * (1 - keep)); } }
      moved = true;
    }
    if (!moved) continue;
    const top = [...inf.entries()].filter((e) => e[1] > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = top.reduce((a, e) => a + e[1], 0);
    for (let k = 0; k < 4; k++) { si.setComponent(i, k, top[k] ? top[k][0] : 0); sw.setComponent(i, k, top[k] ? top[k][1] / sum : 0); }
    changed++;
  }
  si.needsUpdate = true; sw.needsUpdate = true;
  return changed;
}
function texelReader(img) {
  const N = 1024, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, N, N);
  const px = g.getImageData(0, 0, N, N).data;
  return (u, v) => { const x = Math.min(N - 1, Math.floor(u * N)), y = Math.min(N - 1, Math.floor(v * N)), o = (y * N + x) * 4; return [px[o], px[o + 1], px[o + 2]]; };
}
function mittenHands(mesh, cfg) {
  const uvA = mesh.geometry.attributes.uv;
  const texel = texelReader(mesh.material.map.image);
  const mit = new Float32Array(uvA.count), mcol = new THREE.BufferAttribute(new Float32Array(uvA.count * 3), 3);
  if (!cfg || QS0.get('mitten') === 'off') return 0;
  const g = mesh.geometry, pos = g.attributes.position, nrm = g.attributes.normal, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const bones = mesh.skeleton.bones;
  const bp = (i) => new THREE.Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[i].clone().invert());
  let moved = 0;
  for (const side of ['Left', 'Right']) {
    const hi = bones.findIndex((b) => b.name === side + 'Hand'), fi = bones.findIndex((b) => b.name === side + 'ForeArm');
    const W = bp(hi), D = W.clone().sub(bp(fi)).normalize();
    const hw = (i) => { let w = 0; for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === hi) w += sw.getComponent(i, k); return w; };
    const v = new THREE.Vector3();
    const sel = [];
    let L = 0;
    for (let i = 0; i < pos.count; i++) {
      const w = hw(i); if (w < 0.25) continue;
      v.fromBufferAttribute(pos, i); const sAl = v.clone().sub(W).dot(D);
      if (sAl > -0.02) { sel.push(i); L = Math.max(L, sAl); }
    }
    if (!sel.length) continue;
    // principal axes of the hand part (past the start point)
    const s0 = cfg.start * L;
    const pts = sel.map((i) => v.fromBufferAttribute(pos, i).clone()).filter((p) => p.clone().sub(W).dot(D) > s0);
    const C = pts.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length);
    // width axis: largest spread perpendicular to D
    let best = null, bestVar = -1;
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * Math.PI;
      const u = new THREE.Vector3(1, 0, 0); if (Math.abs(u.dot(D)) > 0.9) u.set(0, 1, 0);
      const p1 = u.sub(D.clone().multiplyScalar(u.dot(D))).normalize(), p2 = D.clone().cross(p1);
      const ax = p1.multiplyScalar(Math.cos(a)).addScaledVector(p2, Math.sin(a));
      let vr = 0; for (const p of pts) vr += (p.clone().sub(C).dot(ax)) ** 2;
      if (vr > bestVar) { bestVar = vr; best = ax; }
    }
    const X = best, Y = D.clone().cross(X).normalize();
    const ext = (ax) => Math.sqrt(pts.reduce((a, p) => a + (p.clone().sub(C).dot(ax)) ** 2, 0) / pts.length) * 2.0;
    const rD = Math.max(ext(D), (L - s0) * 0.55) * cfg.size, rX = ext(X) * cfg.size, rY = Math.max(ext(Y), rX * 0.6) * cfg.size;
    const C2 = C.clone().addScaledVector(D, -cfg.back * L);
    // one flat texel for the whole mitten: the lightest skin texel of the hand, or the commonest forearm cloth texel
    let flat = null;
    if (cfg.paint === 'sleeve') {
      const cand = [];
      for (let i = 0; i < pos.count; i++) {
        let w = 0; for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === fi) w += sw.getComponent(i, k);
        if (w > 0.7) cand.push(i);
      }
      const cols = cand.map((i) => texel(uvA.getX(i), uvA.getY(i)));
      const med = [0, 1, 2].map((c) => cols.map((x) => x[c]).sort((a, b) => a - b)[cols.length >> 1]);
      let bd = 1e9; for (const i of cand) { const x = texel(uvA.getX(i), uvA.getY(i)); const d = Math.abs(x[0] - med[0]) + Math.abs(x[1] - med[1]) + Math.abs(x[2] - med[2]); if (d < bd) { bd = d; flat = [uvA.getX(i), uvA.getY(i)]; } }
    } else {
      let bd = 1e9;
      for (const i of sel) { const x = texel(uvA.getX(i), uvA.getY(i)); const d = Math.abs(x[0] - 255) + Math.abs(x[1] - 236) + Math.abs(x[2] - 222); if (d < bd) { bd = d; flat = [uvA.getX(i), uvA.getY(i)]; } }
    }
    for (const i of sel) {
      v.fromBufferAttribute(pos, i);
      const sAl = v.clone().sub(W).dot(D);
      const f = clamp((sAl + 0.02 - s0 * 0.3) / Math.max(1e-4, s0 * 0.7 + 0.02)) * clamp((hw(i) - 0.25) / 0.35);
      if (f <= 0) continue;
      const d = v.clone().sub(C2);
      const lx = d.dot(X) / rX, ly = d.dot(Y) / rY, lz = d.dot(D) / rD;
      const r = Math.sqrt(lx * lx + ly * ly + lz * lz) || 1;
      const onE = C2.clone().addScaledVector(X, lx / r * rX).addScaledVector(Y, ly / r * rY).addScaledVector(D, lz / r * rD);
      const n = X.clone().multiplyScalar(lx / r / rX).addScaledVector(Y, ly / r / rY).addScaledVector(D, lz / r / rD).normalize();
      v.lerp(onE, f); pos.setXYZ(i, v.x, v.y, v.z);
      mit[i] = Math.max(mit[i], clamp((f - 0.1) / 0.5));
      // premultiplied by the weight, so the shader can divide it back after interpolation
      if (flat) { const c = texel(flat[0], flat[1]); mcol.setXYZ(i, c[0] / 255 * mit[i], c[1] / 255 * mit[i], c[2] / 255 * mit[i]); }
      const n0 = new THREE.Vector3().fromBufferAttribute(nrm, i).lerp(n, f).normalize(); nrm.setXYZ(i, n0.x, n0.y, n0.z);
      moved++;
    }
  }
  pos.needsUpdate = true; nrm.needsUpdate = true; g.computeBoundingSphere();
  // spread the flat colour to every vertex near a mitten one, so blended triangles never fetch a black colour
  g.setAttribute('aMitten', new THREE.BufferAttribute(mit, 1));
  g.setAttribute('aMittenCol', mcol);
  g.userData.mitten = mit;
  const m = mesh.material;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute float aMitten;\nattribute vec3 aMittenCol;\nvarying float vMitten;\nvarying vec3 vMittenCol;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vMitten = aMitten; vMittenCol = aMittenCol;');
    sh.fragmentShader = 'varying float vMitten;\nvarying vec3 vMittenCol;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n if (vMitten > 0.001) diffuseColor.rgb = mix(diffuseColor.rgb, pow(vMittenCol / max(vMitten, 1e-3), vec3(2.2)), clamp(vMitten * 1.6, 0.0, 1.0));');
  };
  return moved;
}
function addOutlineHull(mesh) {
  const mat = new THREE.MeshBasicMaterial({ color: OUTLINE.color, side: THREE.BackSide });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uThick = { value: OUTLINE.thickness };
    sh.vertexShader = 'attribute float aOutline;\nuniform float uThick;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      {
        vec4 pos2 = projectionMatrix * modelViewMatrix * vec4( transformed - normalize( objectNormal ), 1.0 );
        vec4 dir = normalize( gl_Position - pos2 );
        gl_Position += dir * uThick * aOutline * gl_Position.w;
      }`);
  };
  mat.userData.outlineParameters = { visible: false };
  const hull = new THREE.SkinnedMesh(mesh.geometry, mat);
  hull.bind(mesh.skeleton, mesh.bindMatrix);
  hull.position.copy(mesh.position); hull.quaternion.copy(mesh.quaternion); hull.scale.copy(mesh.scale);
  hull.frustumCulled = false; hull.castShadow = false; hull.receiveShadow = false;
  hull.userData.hull = true;
  mesh.parent.add(hull);
  return hull;
}
async function loadPerson(id, url, { seat, yaw, clip, rest }) {
  let gltf;
  try { gltf = await loader.loadAsync(url); } catch { return null; }
  const root = gltf.scene;
  const matcap = OLD_SHADE ? null : makeMatcap();
  root.traverse((o) => {
    if (o.isMesh) {
      const old = o.material;
      o.material = matcap
        ? new THREE.MeshMatcapMaterial({ map: old.map || null, matcap: matcap.tex, color: new THREE.Color(1.12, 1.12, 1.12) })
        : toon('#ffffff', { map: old.map || null, color: old.map ? '#ffffff' : old.color });
      if (o.material.map) o.material.map.colorSpace = THREE.SRGBColorSpace;
      o.castShadow = true; o.receiveShadow = true;
      o.frustumCulled = false;
      o.material.userData.outlineParameters = matcap ? { thickness: 0.0045, color: [0.1, 0.05, 0.06] } : { thickness: 0.0035, color: [0.16, 0.08, 0.09] };
      if (matcap) o.receiveShadow = false;
    }
  });
  if (matcap) {
    const skinned = []; root.traverse((o) => { if (o.isSkinnedMesh && o.material.map) skinned.push(o); });
    // skin: warm, saturated, light texels
    const faceSkin = (r, g, b) => r > 140 && r - b > 22 && r >= g && g >= b - 10;
    for (const m of skinned) {
      console.log(id, 'outline jaw verts', softenJaw(m, JAW[id]));
      console.log(id, 'arm weight fix verts', fixArmWeights(m, ARM_R[id]));
      console.log(id, 'mitten verts', mittenHands(m, MITTEN[id]));
      const faded = outlineWeights(m, faceSkin);
      console.log(id, 'outline faded verts', faded);
      m.material.userData.outlineParameters = { visible: false };
      addOutlineHull(m);
    }
  }
  const holder = new THREE.Group();
  holder.add(root);
  holder.rotation.y = yaw;
  holder.scale.setScalar(CHIBI_SCALE);
  scene.add(holder);
  const mixer = new THREE.AnimationMixer(root);
  const clips = Object.fromEntries(gltf.animations.map((c) => [c.name, c]));
  const bones = {};
  root.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  const p = { id, root, holder, mixer, clips, bones, rest, phase: id === 'kaika' ? 0 : 2.1, actions: {}, matcap };
  // eye variants: the same texture with the eyes painted closed (and a ^^ smile for Kaika)
  root.traverse((o) => { if (o.isSkinnedMesh && o.material.map && !o.userData.hull) p.skin = o; });
  p.eyeMaps = { open: p.skin?.material.map };
  const texLoader = new THREE.TextureLoader();
  for (const mode of ['closed', 'smile']) {
    try {
      const tx = await texLoader.loadAsync(`modelos/${id}_${mode}.png`);
      tx.flipY = false; tx.colorSpace = THREE.SRGBColorSpace;
      const o = p.eyeMaps.open;
      if (o) { tx.wrapS = o.wrapS; tx.wrapT = o.wrapT; tx.minFilter = o.minFilter; tx.magFilter = o.magFilter; }
      p.eyeMaps[mode] = tx;
    } catch { /* optional */ }
  }
  for (const c of gltf.animations) p.actions[c.name] = mixer.clipAction(c);
  p.base = clip;
  // gestures: upper-body tracks of extra clips, sampled directly and blended over the idle
  p.gestures = {};
  const UPPER = /^(Spine02|Spine01|Spine|neck|Head|LeftShoulder|RightShoulder|LeftArm|RightArm|LeftForeArm|RightForeArm|LeftHand|RightHand)\.quaternion$/;
  const addGesture = (name, c, skip) => {
    const tracks = c.tracks.filter((tr) => UPPER.test(tr.name) && !(skip && skip.test(tr.name))).map((tr) => {
      const [bone] = tr.name.split('.');
      return { bone, interp: tr.createInterpolant() };
    });
    p.gestures[name] = { tracks, duration: c.duration };
  };
  for (const [name, spec] of Object.entries(GESTURE_FILES[id] || {})) {
    const [file, skip] = Array.isArray(spec) ? spec : [spec];
    try { const g = await loader.loadAsync(file); addGesture(name, g.animations[0], skip); } catch { /* optional */ }
  }
  for (const c of gltf.animations) addGesture(c.name, c);
  // put the hips on the chair: where the clip puts them, moved to the seat
  p.actions[clip].play();
  mixer.setTime(2.2);
  holder.updateMatrixWorld(true);
  const hips = holder.worldToLocal(bones.Hips.getWorldPosition(V(0, 0, 0)));
  holder.position.copy(seat).sub(hips.multiplyScalar(CHIBI_SCALE).applyAxisAngle(V(0, 1, 0), yaw));
  people[id] = p;
  return p;
}

const HAND_ROLL = 1.4;
const QS = new URLSearchParams(location.search);
let WRITE_ROLL = Number(QS.get('sroll') ?? 1.6);
let WRITE_FLEX = Number(QS.get('flex') ?? -1.1);
let WRITE_OFF = (QS.get('off') ?? '-0.04,0.06,-0.1').split(',').map(Number);
// analytic two-bone IK with a pole (the elbow goes down, out and back)
const _a = V(0, 0, 0), _b = V(0, 0, 0), _c = V(0, 0, 0);
function aimBone(bone, from, to) {
  // turn bone (in world space) so that the direction `from` becomes `to`
  const dq = new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize());
  const wq = bone.getWorldQuaternion(new THREE.Quaternion());
  const pq = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(pq.invert().multiply(dq.multiply(wq)));
  bone.updateMatrixWorld(true);
}
function ikArm(p, side, target, weight, roll = HAND_ROLL, flex = 0) {
  if (weight <= 0) return;
  const arm = p.bones[`${side}Arm`], fore = p.bones[`${side}ForeArm`], hand = p.bones[`${side}Hand`];
  if (!arm || !fore || !hand) return;
  const before = [arm.quaternion.clone(), fore.quaternion.clone(), hand.quaternion.clone()];
  arm.updateMatrixWorld(true);
  const S = arm.getWorldPosition(V(0, 0, 0)), E = fore.getWorldPosition(V(0, 0, 0)), H = hand.getWorldPosition(V(0, 0, 0));
  const a = S.distanceTo(E), b = E.distanceTo(H);
  const toT = target.clone().sub(S);
  const d = clamp(toT.length(), Math.abs(a - b) + 1e-3, a + b - 1e-3);
  const n = toT.normalize();
  // pole: down, outwards and back, in the character's frame
  const q = p.holder.quaternion;
  const out = V(side === 'Right' ? -1 : 1, 0, 0).applyQuaternion(q);
  const back = V(0, 0, -1).applyQuaternion(q);
  const pole = V(0, -1, 0).addScaledVector(out, 0.7).addScaledVector(back, 0.35);
  const m = pole.sub(n.clone().multiplyScalar(pole.dot(n))).normalize();
  const cosA = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
  const E2 = S.clone().addScaledVector(n, a * cosA).addScaledVector(m, a * Math.sqrt(1 - cosA * cosA));
  aimBone(arm, E.clone().sub(S), E2.clone().sub(S));
  const E3 = fore.getWorldPosition(V(0, 0, 0)), H3 = hand.getWorldPosition(V(0, 0, 0));
  const T2 = S.clone().addScaledVector(n, d);
  aimBone(fore, H3.clone().sub(E3), T2.sub(E3));
  const rollAmt = roll;
  // palm down: roll the hand about the forearm
  const fdir = hand.getWorldPosition(V(0, 0, 0)).sub(fore.getWorldPosition(V(0, 0, 0))).normalize();
  hand.rotateOnWorldAxis(fdir.applyQuaternion(new THREE.Quaternion()), 0);
  {
    const pq = hand.parent.getWorldQuaternion(new THREE.Quaternion());
    const wq = hand.getWorldQuaternion(new THREE.Quaternion());
    const roll = new THREE.Quaternion().setFromAxisAngle(fdir, (side === 'Right' ? 1 : -1) * rollAmt);
    hand.quaternion.copy(pq.invert().multiply(roll.multiply(wq)));
    hand.updateMatrixWorld(true);
  }
  if (flex) {
    const axis = fdir.clone().cross(V(0, 1, 0)).normalize();
    const pq = hand.parent.getWorldQuaternion(new THREE.Quaternion());
    const wq = hand.getWorldQuaternion(new THREE.Quaternion());
    hand.quaternion.copy(pq.invert().multiply(new THREE.Quaternion().setFromAxisAngle(axis, flex).multiply(wq)));
    hand.updateMatrixWorld(true);
  }
  if (weight < 1) {
    arm.quaternion.copy(before[0].slerp(arm.quaternion.clone(), weight));
    fore.quaternion.copy(before[1].slerp(fore.quaternion.clone(), weight));
    hand.quaternion.copy(before[2].slerp(hand.quaternion.clone(), weight));
    arm.updateMatrixWorld(true);
  }
}
function lean(p, amount) {
  const s = p.bones.Spine01 || p.bones.Spine;
  if (s) s.rotateX(amount);
}
function handTarget(who, t) {
  // returns [target, weight]
  let best = null;
  for (const j of reaches[who]) {
    if (t < j.t0 - j.pre || t > j.t1 + j.post) continue;
    const at = poseAt(j.tile, clamp(t, j.t0, j.t1)).p.clone();
    at.y += 0.022;
    if (j.off) at.add(j.off);
    const w = t < j.t0 ? smooth(j.t0 - j.pre, j.t0, t) : t > j.t1 ? 1 - smooth(j.t1, j.t1 + j.post, t) : 1;
    if (!best || w > best[1]) best = [at, w];
  }
  return best;
}
function restPen() {
  pen.position.copy(padPoint(690, 420, 0.004));
  pen.rotation.set(0, 0.12, 0);
}
function posePeople(t) {
  for (const p of Object.values(people)) {
    p.mixer.stopAllAction();
    const a = p.actions[p.base] || Object.values(p.actions)[0];
    // only the upright part of the idle clip (0..4.4 s), back and forth
    if (a) { a.play(); p.mixer.setTime(2.2 + 2.0 * Math.sin(t * 0.33 + p.phase)); }
    p.root.updateMatrixWorld(true);
  }
  const K = people.kaika, S = people.shizuka;
  const gk = K ? applyGesture(K, t) : 0, gs = S ? applyGesture(S, t) : 0;
  for (const P of [K, S]) if (P) { headTilt(P, t); P.root.updateMatrixWorld(true); }
  const restIK = (P) => { ikArm(P, 'Left', P.rest.Left, 1 - gs); };
  if (K) {
    const r = handTarget('K', t);
    const w = r ? r[1] : 0;
    lean(K, 0.1 * w); K.root.updateMatrixWorld(true);
    const wide = smooth(31.7, 32.4, t) * (1 - smooth(37.3, 37.8, t));
    ikArm(K, 'Left', K.rest.Left.clone().add(V(-0.06 * wide, -0.01 * wide, 0.04 * wide)), 1 - gk);
    const restR = K.rest.Right.clone().add(V(-0.05 * wide, -0.01 * wide, 0.04 * wide));
    ikArm(K, 'Right', r ? restR.lerp(r[0], w) : restR, 1 - gk);
  }
  if (S) {
    const r = handTarget('S', t);
    let tip = penTip(t);
    // the pen: in her hand while she writes (37.9 .. 45.5), on the pad otherwise
    const writing = t > 37.9 && t < 45.6;
    restIK(S);
    if (writing) {
      const tp = tip ? padPoint(tip[0], tip[1], 0.002) : padPoint(330, 480, 0.02);
      const w = smooth(37.9, 38.5, t) * (1 - smooth(45.0, 45.6, t));
      ikArm(S, 'Right', S.rest.Right.clone().lerp(tp.clone().add(V(...WRITE_OFF)), w), 1 - gs, HAND_ROLL + (WRITE_ROLL - HAND_ROLL) * w, WRITE_FLEX * w);
    } else {
      const w = r ? r[1] : 0;
      ikArm(S, 'Right', r ? S.rest.Right.clone().lerp(r[0], w) : S.rest.Right, 1 - gs);
    }
    // chibi arms: the clip cannot bring her hand to her face, so the glasses push is IK to the bridge
    const gl = smooth(23.55, 23.95, t) * (1 - smooth(25.0, 25.45, t));
    if (gl > 0) {
      const H = S.bones.Head.getWorldPosition(V(0, 0, 0)), F = S.bones.headfront.getWorldPosition(V(0, 0, 0));
      const fwd = F.clone().sub(H); fwd.y = 0; fwd.normalize();
      const push = smooth(24.15, 24.5, t) * 0.03; // up the nose
      const tgt = F.clone().add(V(0, Number(QS.get('gy') ?? 0.07) + push, 0)).addScaledVector(fwd, Number(QS.get('gf') ?? 0.05));
      ikArm(S, 'Right', tgt, gl, Number(QS.get('groll') ?? 0.4), Number(QS.get('gflex') ?? 0.6));
    }
    // pen follows her right hand while writing
    const hand = S.bones.RightHand;
    const wpen = smooth(37.9, 38.3, t) * (1 - smooth(45.2, 45.6, t));
    if (writing && hand && wpen > 0.5) {
      const tp = tip ? padPoint(tip[0], tip[1], 0.0) : padPoint(330, 480, 0.012);
      hand.getWorldPosition(_a);
      const dir = _a.clone().sub(tp).normalize().add(V(0, 0.5, 0)).normalize();
      pen.position.copy(tp).addScaledVector(dir, 0.08);
      pen.lookAt(tp);
    } else restPen();
  } else restPen();
}

// ---------------------------------------------------------------- camera
// [t0, t1, from {p, at, fov}, to]
const SHOTS = [
  [0, 6.5, { p: [3.7, 2.25, 3.1], at: [-0.7, 1.05, -0.4], fov: 46 }, { p: [2.9, 1.85, 2.3], at: [-0.5, 1.0, -0.1], fov: 42 }],
  [6.5, 12.6, { p: [1.6, 1.15, 0.1], at: [0, 1.0, 0], fov: 40 }, { p: [1.48, 1.12, 0.02], at: [0, 1.0, 0], fov: 38 }],
  [12.6, 15.1, { p: [-0.58, 1.58, -1.1], at: [0.02, 0.95, 0.45], fov: 32 }, { p: [-0.54, 1.54, -1.02], at: [0.02, 0.95, 0.45], fov: 30 }],
  [15.1, 17.2, { p: [0.12, 1.08, -0.08], at: [0.1, 0.74, 0.3], fov: 40 }, { p: [0.12, 1.06, -0.04], at: [0.1, 0.74, 0.3], fov: 38 }],
  [17.2, 19.1, { p: [0.4, 1.3, -0.3], at: [0.1, 0.8, 0.36], fov: 42 }, { p: [0.37, 1.27, -0.25], at: [0.1, 0.8, 0.36], fov: 40 }],
  [19.1, 20.6, { p: [0.08, 1.12, -0.12], at: [0, 1.1, 0.62], fov: 36 }, { p: [0.08, 1.12, -0.06], at: [0, 1.1, 0.62], fov: 34 }],
  [20.6, 23.6, { p: [0.6, 1.0, -0.2], at: [0.14, 0.8, 0.32], fov: 40 }, { p: [0.58, 1.0, -0.16], at: [0.14, 0.8, 0.32], fov: 38 }],
  [23.6, 25.4, { p: [-0.06, 1.12, 0.14], at: [0, 1.08, -0.62], fov: 36 }, { p: [-0.06, 1.12, 0.08], at: [0, 1.08, -0.62], fov: 33 }],
  [25.4, 29.1, { p: [0.7, 1.05, 0.0], at: [0.16, 0.82, 0.36], fov: 42 }, { p: [0.66, 1.04, 0.03], at: [0.16, 0.82, 0.36], fov: 40 }],
  [29.1, 30.75, { p: [-0.42, 1.06, -0.02], at: [0.0, 0.79, 0.33], fov: 40 }, { p: [-0.39, 1.04, 0.01], at: [0.0, 0.78, 0.33], fov: 37 }],
  [30.75, 32.7, { p: [0.0, 0.8, -0.06], at: [0, 0.9, 0.7], fov: 50 }, { p: [0.0, 0.79, 0.02], at: [0, 0.91, 0.7], fov: 47 }],
  [32.7, 37.6, { p: [0.06, 1.12, -0.2], at: [0.02, 0.86, 0.46], fov: 42 }, { p: [0.06, 1.1, -0.15], at: [0.02, 0.86, 0.46], fov: 40 }],
  [37.6, 45.7, { p: [-0.31, 1.2, -0.6], at: [-0.29, 0.7, -0.3], fov: 34 }, { p: [-0.31, 1.08, -0.53], at: [-0.29, 0.7, -0.3], fov: 28.5 }],
  [45.7, 47.5, { p: [0.24, 1.36, 0.06], at: [0, 1.06, -0.62], fov: 46 }, { p: [0.23, 1.35, 0.02], at: [0, 1.06, -0.62], fov: 45 }],
  [47.5, 52.2, { p: [-0.12, 1.16, -0.24], at: [0, 1.08, 0.62], fov: 44 }, { p: [-0.1, 1.15, -0.17], at: [0, 1.08, 0.62], fov: 41 }],
  [52.2, 60, { p: [1.85, 1.3, -0.9], at: [-0.4, 0.98, 0.3], fov: 40 }, { p: [3.7, 1.65, -1.8], at: [-1, 1.15, 0.3], fov: 44 }],
];
function setCamera(t) {
  const s = SHOTS.find((x) => t >= x[0] && t < x[1]) || SHOTS[SHOTS.length - 1];
  const u = ease((t - s[0]) / (s[1] - s[0]));
  const lerp3 = (a, b) => V(...a).lerp(V(...b), u);
  camera.position.copy(lerp3(s[2].p, s[3].p));
  camera.fov = s[2].fov + (s[3].fov - s[2].fov) * u;
  camera.updateProjectionMatrix();
  camera.lookAt(lerp3(s[2].at, s[3].at));
  const sh = t - SLAM_T;
  if (sh > 0 && sh < 0.35) { const a = 0.006 * (1 - sh / 0.35) ** 2; camera.position.add(V(Math.sin(sh * 97) * a, Math.sin(sh * 131 + 1) * a, 0)); camera.rotateZ(Math.sin(sh * 83) * a * 0.6); }
}

// ---------------------------------------------------------------- overlays
const subEl = document.getElementById('sub');
const callEl = document.getElementById('call');
const placeEl = document.getElementById('place');
const titleEl = document.getElementById('title');
const fadeEl = document.getElementById('fade');
const WHO = { K: ['Kaika', 'k'], S: ['Shizuka', 's'] };
function overlays(t) {
  const l = LINES.find((x) => t >= x.t0 && t < x.t1);
  subEl.innerHTML = l ? `<span class="who ${WHO[l.who][1]}">${WHO[l.who][0]}</span>${l.text}` : '';
  subEl.style.opacity = l ? Math.min(1, (t - l.t0) / 0.15, (l.t1 - t) / 0.15) : 0;
  const c = CALLS.find((x) => t >= x.t0 && t < x.t1);
  if (c) {
    const u = (t - c.t0) / (c.t1 - c.t0);
    callEl.textContent = c.text;
    callEl.style.opacity = Math.min(1, u / 0.08, (1 - u) / 0.25);
    callEl.style.transform = `scale(${1.25 - 0.25 * ease(u / 0.15)}) rotate(-4deg)`;
  } else callEl.style.opacity = 0;
  placeEl.innerHTML = '<b>Edificio viejo · sala 3-C</b>Después de clases';
  placeEl.style.opacity = smooth(1.0, 1.8, t) * (1 - smooth(5.2, 6.0, t));
  titleEl.innerHTML = '<div class="big">嶺上開花</div><div class="small">Kaika &amp; Shizuka · después de clases</div>';
  titleEl.style.opacity = smooth(56.4, 57.4, t) * (1 - smooth(59.2, 59.9, t));
  fadeEl.style.opacity = Math.max(1 - smooth(0, 1.2, t), smooth(58.6, 60, t) * 0.0 + smooth(59.3, 60, t));
}

// ---------------------------------------------------------------- frame
let eyesForce = null;
function setEyes(t) {
  for (const p of Object.values(people)) {
    if (!p.skin) continue;
    const mode = (eyesForce && eyesForce[p.id]) || eyeMode(p.id, t);
    const m = p.eyeMaps[mode] || p.eyeMaps.open;
    if (p.skin.material.map !== m) { p.skin.material.map = m; p.skin.material.needsUpdate = true; }
  }
}
function frame(t) {
  for (const tile of tiles) {
    const s = poseAt(tile, t);
    tile.obj.position.copy(s.p);
    tile.obj.quaternion.copy(s.q);
  }
  updateDust(t);
  updateFX(t);
  drawPad(t);
  posePeople(t);
  setEyes(t);
  setCamera(t);
  updateMatcaps(camera);
  overlays(t);
  effect.render(scene, camera);
}

// ---------------------------------------------------------------- start
const kinds = ['1m', '2m', '3m', '6m', '7m', '8m', '9m', '1p', '2p', '4p', '5p', '5p*', '6p', '8p', '9p', '1s', '2s', '3s', '4s', '6s', '7s', '8s', '9s', 'E', 'S', 'W', 'N', 'P', 'F', 'C'];
async function start() {
  await document.fonts.load('700 64px Hand');
  await document.fonts.load('800 30px Rounded');
  await document.fonts.load('500 20px Rounded');
  await loadFaces(kinds);
  buildTable();
  choreograph();
  const HIP_Y = SEAT_UP + 0.01 + CUSHION + Number(QS0.get('hip') ?? 0.07);
  await loadPerson('kaika', 'modelos/kaika.glb', { seat: V(0, HIP_Y, SEAT_Z), yaw: Math.PI, clip: 'Chair_Sit_Idle_F',
    rest: { Right: V(0.08, TT + 0.035, 0.42), Left: V(-0.1, TT + 0.035, 0.42) } });
  await loadPerson('shizuka', 'modelos/shizuka.glb', { seat: V(0, HIP_Y, -SEAT_Z), yaw: 0, clip: 'Chair_Sit_Idle_F',
    rest: { Right: V(-0.09, TT + 0.035, -0.42), Left: V(0.1, TT + 0.035, -0.42) } });
  const p = new URLSearchParams(location.search);
  if (p.has('t')) frame(Number(p.get('t')));
  window.cine = { length: LENGTH, frame, forceEyes: (f) => { eyesForce = f; }, forceGesture: (f) => { gestureForce = f; }, renderOnly: () => effect.render(scene, camera), events, lines: LINES, people, THREE, scene, renderer, camera };
  if (p.has('play')) {
    const t0 = performance.now() - Number(p.get('play') || 0) * 1000;
    const loop = () => { frame(((performance.now() - t0) / 1000) % LENGTH); requestAnimationFrame(loop); };
    loop();
  }
}
start();
