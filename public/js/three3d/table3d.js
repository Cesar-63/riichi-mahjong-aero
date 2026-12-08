// 3D table renderer (prototype). Consumes the same server view as the 2.5D
// board. Every tile is an object with a stable key (tile id, wall slot, or
// hidden-hand index) that eases towards a target transform each frame, so
// draws, discards and calls animate by themselves. The player's own hand is
// not lying on the table: like Tenhou's 3D view it faces the screen, as 3D
// tiles in an overlay scene (hand3d.js).
import { createWorld, TABLE, FOV } from './world.js';
import { createCharacters } from './characters.js';
import { createTileKit, W, H, D, GAP } from './tiles3d.js';
import { createShuffle } from './shuffle.js';
import { createAutoMachine } from './automatic.js';
import { PANEL, domeHop, sweepPose } from './autopanel.js';
import { createHand3D } from './hand3d.js';
import { createHallucinations } from './hallucinate.js';
import { createBloodMachines } from './bloodmachine.js';
import { createTableCat } from './tablecat.js';
import { createCinema } from './cinema.js';
import {
  createGestures, GESTURE_SECS, orugaRow, orugaTile, tsubameWall, tsubameHand, tsumikomiStack, loadedDie,
} from './gestures.js';
import { slotSeat } from '../shared/cheats.js';
import { TUNING } from './tuning.js';
import { createPayments, loadPhysics } from './payments.js';
import { CLIMATES } from './climate.js';
import { climateOf } from '../shared/streak.js';
import { riichiDramaInView } from '../shared/drama.js';
import { bled, BLOOD_LIMIT, COIN_FROM } from '../shared/blood.js';
import { STICK, trayScore, carriedDeposits, paymentFlows, TRAY_W, TRAY_WALL, trayOrder, trayCompartments, compartmentAt, moveGroup, snapToTray, trayLayout } from './sticks.js';
import { deadSlot, tileType, isAka, doraFromIndicator } from '../shared/tiles.js';

const S = 1 / 4.1; // world units per 2.5D board unit
const fx = (x) => (x - 50) * S; // 2.5D board coords -> seat-local world coords
const fz = (y) => (y - 50) * S;
// The table is larger than the 2.5D board it was laid out from (Tetsuya's
// tables leave plenty of felt round the ponds): everything beyond the
// ponds (walls, hands, calls) sits this much further out.
const OUT = 2;

// the order of the groups in the player's tray, kept in the browser (#30)
function readStickOrder() {
  try {
    return JSON.parse(localStorage.getItem('mj.stickOrder'));
  } catch {
    return null;
  }
}
function writeStickOrder(order) {
  try {
    localStorage.setItem('mj.stickOrder', JSON.stringify(order));
  } catch { /* storage unavailable */ }
}
const fzo = (y) => fz(y) + OUT;
const STACKS = 17;
const SEAT_ANGLE = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
const PITCH = W + GAP; // distance between neighbouring tiles in a row
// x of the i-th standing/lying tile of a hand row starting at the 2.5D x0
const rowX = (x0, i) => fx(x0) + i * PITCH + W / 2;
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

// signal (optional AbortSignal): aborting it removes the window listeners;
// the lab also calls destroy() to free the renderer
export function createTable3D(container, { onPick, signal } = {}) {
  const world = createWorld(container, { signal });
  const { THREE, scene, camera, renderer, RoundedBoxGeometry } = world;
  // the players at the table (characters.js); a view without characters
  // (the lab's scenes) gets the fallback cast, if there is one
  const characters = createCharacters(world);
  // the town's cat, in games started in Ciudad (tablecat.js)
  const cat = createTableCat(world, { signal });
  let fallbackCast = null;
  // playing with characters is optional (setCharacters): without them the
  // table is as it always was, empty chairs and the classic player view
  function showPeople(on) {
    characters.setVisible(on);
    world.setSeated(on);
  }
  showPeople(false);

  // ---------------------------------------------------------------- venue
  // Where the table stands (view.venue, world.js): the parlour, or the
  // automatic table, whose machine shuffles the other set of tiles under
  // its see-through top (automatic.js) and whose walls rise out of a lift
  // under each of them; in its middle, the console with the dice in a dome
  // (autopanel.js). The lab may force one (setVenue).
  const wallX0 = fx(12) - (STACKS - 1) * GAP;
  const wallZ = fzo(82) + H / 2;
  const machine = createAutoMachine({
    scene,
    // where a wall stands, in its owner's frame, with a little room round it
    strip: { x0: wallX0 - 0.25, x1: wallX0 + STACKS * PITCH - GAP + 0.25, z0: wallZ - H / 2 - 0.2, z1: wallZ + H / 2 + 0.2 },
  });
  world.onTick((dt) => machine.tick(dt));
  let venue = 'salon';
  let venueForced = null;
  function applyVenue(v) {
    venue = venueForced || (v && v.venue === 'auto' ? 'auto' : 'salon');
    world.setVenue(venue);
    machine.setVisible(venue === 'auto');
  }
  applyVenue(null);

  // ---------------------------------------------------------------- assets
  const kit = createTileKit(renderer);
  const makeTile = kit.makeTile;
  const hand = createHand3D({ world, kit, onPick: (id) => onPick && onPick(id) });
  // Blood duel (setBlood): the tiles in sight that may hallucinate. Not
  // during the deal or a win, not a tile on its way, not the last discard
  // (it may be waiting for a call); my hand without its drawn tile.
  const visions = createHallucinations({
    kit,
    onTick: world.onTick,
    sources: () => {
      if (intro || win) return [];
      const out = [];
      for (const o of objects.values()) {
        if (o.obj.userData.id === null || o.path || (o.flags && o.flags.last)) continue;
        out.push({ id: o.obj.userData.id, mesh: o.obj });
      }
      return out.concat(hand.calmTiles());
    },
  });

  // -------------------------------------------------------------- transforms
  const Y_AXIS = new THREE.Vector3(0, 1, 0);
  const qSeat = SEAT_ANGLE.map((a) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a));
  const qLocal = {
    stand: new THREE.Quaternion(),
    up: new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)),
    down: new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)),
  };
  // lying sideways (riichi / called tile): face up, turned a quarter to the left
  qLocal.side = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2).multiply(qLocal.up);
  // the broadcast view (#87): a hand standing open, its faces turned away
  // from its owner towards the table and leaning well back (57 degrees),
  // so a camera above the table reads all four, the near ones too
  const OPEN_LEAN = 1;
  qLocal.open = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -OPEN_LEAN));
  let broadcast = false;

  // ----------------------------------------------------------------- streak
  // The player on a streak (one at a time; climate.js): the room turns into
  // the streak's climate and that player's hand glows in its colour: a
  // light on the felt under the row, breathing slowly, and the tiles lit
  // (my own hand, on the screen overlay, has its glow in hand3d.js).
  const auraTex = (() => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 64;
    const g = c.getContext('2d');
    g.scale(1, 0.5);
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.45, 'rgba(255,255,255,.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  const auras = [0, 1, 2, 3].map((r) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(13 * PITCH + 9, 8.5).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: auraTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }),
    );
    const at = place(r, fx(12) + 6.5 * PITCH, 0.03, fzo(95), 'stand');
    mesh.position.copy(at.p);
    mesh.quaternion.copy(at.q);
    mesh.renderOrder = 2; // over the tiles' contact shadows
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, on: false };
  });
  function showStreaks(v, rel) {
    const streaks = v.players.map((p) => p.streak || 0);
    world.setClimate(climateOf(Math.max(...streaks)));
    streaks.forEach((n, abs) => {
      const kind = climateOf(n);
      const aura = auras[rel(abs)];
      aura.on = !!kind;
      if (kind) aura.mesh.material.color.setHex(CLIMATES[kind].glow);
      if (abs === v.seat) hand.setAura(kind ? CLIMATES[kind].glow : null);
    });
  }
  world.onTick((dt, t) => {
    auras.forEach((a, r) => {
      const goal = a.on ? 0.55 + 0.15 * Math.sin(t * 2.1 + r) : 0;
      a.mesh.material.opacity += (goal - a.mesh.material.opacity) * Math.min(1, dt * 3);
      a.mesh.visible = a.mesh.material.opacity > 0.01;
    });
  });
  function place(rel, x, y, z, pose) {
    const p = new THREE.Vector3(x, y, z).applyQuaternion(qSeat[rel]);
    const q = qSeat[rel].clone().multiply(qLocal[pose]);
    return { p, q };
  }

  // Blood duel: a blood drawing machine beside every duelist (bloodmachine.js)
  const machines = createBloodMachines({ scene, onTick: world.onTick, place });

  // ------------------------------------------------------------- motion
  // Tiles travel at a steady speed along straight segments, no easing. A
  // tile going somewhere else (or turning over) first rises clear of
  // everything on the table (walls included), crosses at that height and
  // comes straight down. It turns while it rises when it ends lying (so a
  // discard is already flat before it reaches the pond) and while it comes
  // down when it ends standing (a draw only stands up at the hand).
  // speeds in world units per second (tuning.js): draws and discards are
  // fast, they have to feel immediate; my own discard answers my click
  const M = TUNING.motion;
  const FAST_LANES = new Set(['discard', 'draw']);
  const laneSpeed = (lane) => (lane === 'mine' ? M.mine : lane === 'meld' ? M.call : FAST_LANES.has(lane) ? M.fast : M.speed);
  const CLEAR = 1.95; // centre height of a lying tile that clears a wall
  const TURN_LEN = 1.1; // shortest stretch of the path used for turning
  const FACE = new THREE.Vector3(0, 0, 1);
  const standingQ = (q) => Math.abs(FACE.clone().applyQuaternion(q).y) < 0.5;
  // options: hy = crossing height (null: straight line), turnAll = turn
  // evenly over the whole path
  function makePath(from, to, { hy, turnAll } = {}) {
    const a = from.p.clone();
    const d = to.p.clone();
    const horiz = Math.hypot(d.x - a.x, d.z - a.z);
    const turn = from.q.angleTo(to.q);
    if (hy === undefined) hy = horiz > 1.5 || turn > 0.3 ? Math.max(a.y, d.y + 0.6, CLEAR) : null;
    const pts = [a];
    if (hy !== null && hy > a.y + 1e-3) pts.push(new THREE.Vector3(a.x, hy, a.z));
    if (hy !== null && hy > d.y + 1e-3) pts.push(new THREE.Vector3(d.x, hy, d.z));
    pts.push(d);
    const lens = [0];
    for (let i = 1; i < pts.length; i++) lens.push(lens[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const total = lens[lens.length - 1];
    const rise = pts.length > 2 ? lens[1] : 0;
    const drop = pts.length > 2 ? total - lens[lens.length - 2] : 0;
    // the turning window, as a stretch of the path
    let t0 = 0;
    let t1 = total;
    if (turn > 1e-3 && total > TURN_LEN && !turnAll) {
      if (standingQ(to.q)) t0 = total - Math.max(drop, TURN_LEN);
      else t1 = Math.max(rise, TURN_LEN);
    }
    return { pts, lens, total, q0: from.q.clone(), q1: to.q.clone(), t0, t1 };
  }
  // pose `dist` units along the path, written into obj
  function poseAt(path, dist, obj) {
    const s = Math.max(0, Math.min(path.total, dist));
    let i = 1;
    while (i < path.lens.length - 1 && path.lens[i] < s) i++;
    const seg = path.lens[i] - path.lens[i - 1];
    obj.position.lerpVectors(path.pts[i - 1], path.pts[i], seg > 0 ? (s - path.lens[i - 1]) / seg : 1);
    // a path that turns more than once (the riichi tile, held up): its turns
    // as keys { s, q } along it
    if (path.qk) {
      let k = 1;
      while (k < path.qk.length - 1 && path.qk[k].s < s) k++;
      const a = path.qk[k - 1];
      const b = path.qk[k];
      obj.quaternion.slerpQuaternions(a.q, b.q, b.s > a.s ? ease((s - a.s) / (b.s - a.s)) : 1);
      return;
    }
    const span = path.t1 - path.t0;
    const f = span > 0 ? Math.max(0, Math.min(1, (s - path.t0) / span)) : 1;
    obj.quaternion.slerpQuaternions(path.q0, path.q1, f);
  }
  const samePose = (a, b) => a.p.distanceToSquared(b.p) < 1e-6 && a.q.angleTo(b.q) < 1e-3;

  // ---------------------------------------------------------- object pool
  const objects = new Map(); // key -> { obj, target: {p, q}, lift }
  // the tricks' gestures (modo garito): they move tiles at rest for a moment
  const gestures = createGestures(world.onTick);
  let me = 0;
  // every tile on the table goes (a new hand, or the tiles changed kind)
  function dropObjects() {
    gestures.clear();
    for (const [key, o] of objects) {
      scene.remove(o.obj);
      kit.dispose(o.obj);
      if (o.blob) {
        scene.remove(o.blob);
        o.blob.material.dispose();
      }
      objects.delete(key);
    }
  }

  // ------------------------------------------------------------ washizu
  // Washizu mode (view.config.washizu): no walls. The tiles go into a hole
  // in the middle of the table and every draw comes up out of it, so the
  // tiles not drawn yet are never seen. Between the hole and my pond there
  // is a tray that holds exactly five dora indicators, face up and facing
  // me: each indicator is taken out of the hole and laid in it. Riichi
  // deposits go on the far side of the hole, and the riichi sticks a little
  // further out than usual, past the tray.
  const isWashizu = (v) => !!(v.config && v.config.washizu);
  const HOLE_R = 0.95;
  const TRAY = { z: 1.95, rim: 0.12, h: 0.12, w: 5 * PITCH - GAP + 0.08, d: H + 0.08 };
  const hole = new THREE.Group();
  {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, '#000');
    grad.addColorStop(0.7, '#050605');
    grad.addColorStop(0.92, '#1b2019');
    grad.addColorStop(1, '#2a3226');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mouth = new THREE.Mesh(new THREE.CircleGeometry(HOLE_R, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex }));
    mouth.position.y = 0.006;
    // a worn brass lip round it
    const lip = new THREE.Mesh(
      new THREE.TorusGeometry(HOLE_R + 0.05, 0.08, 10, 64).rotateX(Math.PI / 2),
      new THREE.MeshPhongMaterial({ color: 0x8a6a34, specular: 0x6b5a3a, shininess: 40 }),
    );
    lip.position.y = 0.02;
    hole.add(mouth, lip);
    // the dora tray: a low wooden frame round a darker felt, five tiles wide
    const wood = new THREE.MeshPhongMaterial({ color: 0x4a3322, specular: 0x2a2018, shininess: 25 });
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(TRAY.w, TRAY.d).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x0f2116 }));
    bed.position.set(0, 0.004, TRAY.z);
    hole.add(bed);
    const { w, d, rim, h } = TRAY;
    for (const [sx, sz, x, z] of [[w + 2 * rim, rim, 0, -(d + rim) / 2], [w + 2 * rim, rim, 0, (d + rim) / 2], [rim, d, -(w + rim) / 2, 0], [rim, d, (w + rim) / 2, 0]]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(sx, h, sz), wood);
      bar.position.set(x, h / 2, TRAY.z + z);
      bar.receiveShadow = true;
      hole.add(bar);
    }
    hole.visible = false;
    scene.add(hole);
  }
  // a tile down in the hole, out of sight under the felt (or under the
  // automatic table's machine, which its see-through top lets you see)
  const holePose = () => ({ p: new THREE.Vector3(0, venue === 'auto' ? machine.under() : -H, 0), q: qLocal.down.clone() });
  // where dora indicator i lies in the tray, face up and facing me
  const doraPose = (i) => place(0, (i - 2) * PITCH, D / 2, TRAY.z, 'up');
  // A standing glass tile shows what it is on the felt: right in front of
  // it, towards the middle of the table, a flat copy of its face lies on
  // the felt, sharp and in full colour, the way its owner would lay it down
  // (the drawing's top towards the middle). It makes the rivals' glass
  // tiles easy to read. Only while the tile stands on the table: one that
  // moves, tips over or lies has none. The opaque copies never get one.
  const CARD_OUT = D / 2 + 0.06 + H / 2; // from the tile's centre to the card's
  const cardGeo = new THREE.PlaneGeometry(W * 0.97, H * 0.97);
  const cards = new Map(); // tile mesh -> its card on the felt
  const qUp = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
  const tmpN = new THREE.Vector3();
  function makeCard(tile) {
    const mesh = new THREE.Mesh(cardGeo, new THREE.MeshPhongMaterial({ map: kit.faceTexture(tile.userData.id), specular: 0x151515, shininess: 14 }));
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
  function dropCard(tile) {
    const c = cards.get(tile);
    scene.remove(c);
    c.material.dispose();
    cards.delete(tile);
  }
  world.onTick(() => {
    for (const tile of cards.keys()) if (tile.parent !== scene) dropCard(tile);
    for (const tile of scene.children) {
      if (!tile.userData.glass || tile.userData.id === null) continue;
      tmpN.set(0, 0, 1).applyQuaternion(tile.quaternion);
      // standing upright, on the felt
      const standing = tile.visible && Math.abs(tmpN.y) < 0.05 && Math.abs(tile.position.y - H / 2) < 0.05;
      let card = cards.get(tile);
      if (!standing) {
        if (card) card.visible = false;
        continue;
      }
      if (!card) cards.set(tile, (card = makeCard(tile)));
      card.visible = true;
      // in front of the tile on the middle's side (the face looks at its owner)
      tmpN.setY(0).normalize();
      card.position.copy(tile.position).addScaledVector(tmpN, -CARD_OUT).setY(0.012);
      card.quaternion.copy(tile.quaternion).multiply(qUp);
    }
  });

  // where a drawn tile comes from: its wall slot, or the hole
  const drawFrom = (v, slot, rel) => (isWashizu(v) ? holePose() : slotPose(v, slot, rel));

  // Plays never overlap: the moves of one play (a discard, a call, a draw)
  // wait until the previous play's moves have landed, even when a single
  // update brings several plays at once. Moves without a lane (a hand or
  // pond closing a gap) start right away.
  const LANES = ['discard', 'meld', 'call', 'draw']; // a kan's new dora turns after the kan
  let laneEnd = 0; // performance.now() when the last queued play lands
  function queuePlays(moves) {
    const now = performance.now();
    // My own discard never waits: whatever is still moving lands at once
    // and the tile leaves the moment I click.
    if (moves.some((m) => m.lane === 'mine')) {
      for (const o of objects.values()) {
        if (!o.path || moves.some((m) => m.o === o)) continue;
        poseAt(o.path, o.path.total, o.obj);
        o.obj.visible = true;
        o.path = null;
      }
      laneEnd = now;
      for (const m of moves) if (m.lane === 'mine') m.lane = 'discard';
    }
    let at = Math.max(now, laneEnd);
    for (const lane of LANES) {
      const group = moves.filter((m) => m.lane === lane);
      if (!group.length) continue;
      // a hand that has to get to its tile first sets it off a moment later
      at += Math.max(...group.map((m) => m.lead || 0));
      for (const m of group) {
        m.o.wait = at - now;
        // a waiting discard would sit inside its hand: it shows when it sets off
        if (lane === 'discard' && m.o.wait > 0) m.o.obj.visible = false;
      }
      at += Math.max(...group.map((m) => m.o.path.total / m.o.path.speed)) * 1000;
    }
    laneEnd = at;
  }
  // how long a new play has to wait for the ones already moving
  const laneWait = () => Math.max(0, laneEnd - performance.now());

  // A call's path: to where its tiles gather (via.gather), pushed out
  // against the edge (via.edge), a short pause there, then a slow slide
  // along the edge into place. The push, the pause and the slide take their
  // own time: their stretches of the path count longer than they are.
  function callPath(from, via, to) {
    const { gather, edge } = via;
    const path = makePath(from, gather);
    const stretch = (pt, len) => {
      path.pts.push(pt.clone());
      path.total += len;
      path.lens.push(path.total);
    };
    path.viaIdx = path.pts.length - 1; // where the tiles gather
    stretch(edge.p, gather.p.distanceTo(edge.p) * (M.call / M.callSlide));
    stretch(edge.p, (M.callPause / 1000) * M.call);
    stretch(to.p, edge.p.distanceTo(to.p) * (M.call / M.callSlide));
    path.q1 = to.q.clone();
    return path;
  }

  // The tiles of one new call move together: those already gathered (from
  // the hand) wait there for the one coming from the pond. Only paths made
  // in this update (fresh) are lined up, once.
  function syncCall(keys, fresh) {
    const paths = keys.map((k) => objects.get(k)).filter((o) => o && fresh.has(o) && o.path.viaIdx !== undefined).map((o) => o.path);
    const reach = (p) => p.lens[p.viaIdx];
    const last = Math.max(0, ...paths.map(reach));
    for (const p of paths) {
      const extra = last - reach(p);
      if (extra <= 1e-6) continue;
      p.pts.splice(p.viaIdx + 1, 0, p.pts[p.viaIdx].clone());
      p.lens.splice(p.viaIdx + 1, 0, p.lens[p.viaIdx] + extra);
      for (let i = p.viaIdx + 2; i < p.lens.length; i++) p.lens[i] += extra;
      p.total += extra;
      p.viaIdx += 1;
    }
  }

  // A tile sets off on its new path. A draw or a discard is carried by its
  // player (d.who, a relative seat): at that character's pace, and a
  // rival's hand gets to the tile before it moves.
  const CARRIED = { discard: 'discard', mine: 'discard', draw: 'draw' };
  function startMove(o, d, moves) {
    const carried = d.who !== undefined && CARRIED[d.lane] && characters.seated(d.who);
    // (slower than a tile moving by itself, so the hand can be seen)
    o.path.speed = carried ? (d.lane === 'mine' ? M.carryMine : M.carry) * characters.pace(d.who) : laneSpeed(d.lane);
    o.dist = 0;
    o.wait = 0;
    if (!d.lane) return;
    moves.push(carried ? { o, lane: d.lane, who: d.who, kind: CARRIED[d.lane], lead: d.who === 0 ? 0 : M.reach } : { o, lane: d.lane });
  }

  function sync(desired, spawns, calls = []) {
    const moves = [];
    const fresh = new Set(); // objects given a new path now
    for (const [key, d] of desired) {
      let o = objects.get(key);
      // only a tile that is not part of a call yet goes by the edge
      const via = d.via && !(o && o.meld) ? d.via : null;
      if (!o) {
        const obj = makeTile(d.id);
        const from = spawns.get(key) || (via && via.gather) || d.target;
        obj.position.copy(from.p);
        obj.quaternion.copy(from.q);
        scene.add(obj);
        o = { obj };
        objects.set(key, o);
        if (!samePose(from, d.target)) {
          o.path = via ? callPath(from, via, d.target) : makePath(from, d.target);
          fresh.add(o);
          startMove(o, d, moves);
        }
      } else if (!samePose(o.target, d.target)) {
        const here = { p: o.obj.position.clone(), q: o.obj.quaternion.clone() };
        o.path = via ? callPath(here, via, d.target) : makePath(here, d.target);
        fresh.add(o);
        startMove(o, d, moves);
      }
      o.target = d.target;
      o.flags = d.flags || {};
      o.meld = !!d.via;
    }
    for (const [key, o] of objects) {
      if (!desired.has(key)) {
        scene.remove(o.obj);
        kit.dispose(o.obj);
        if (o.blob) {
          scene.remove(o.blob);
          o.blob.material.dispose();
        }
        objects.delete(key);
      }
    }
    for (const keys of calls) syncCall(keys, fresh);
    queuePlays(moves);
    for (const m of moves) {
      if (m.who !== undefined) characters.play(m.who, m.kind, m.o.obj, m.o.wait, (m.o.path.total / m.o.path.speed) * 1000);
    }
  }

  // Contact shadows (PS2 style blob shadows): a soft dark patch on the table
  // under every tile resting on it, sized to its footprint, fading as it lifts.
  const blobTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 6, 32, 32, 32);
    grad.addColorStop(0, 'rgba(0,0,0,1)');
    grad.addColorStop(0.55, 'rgba(0,0,0,.75)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const axes = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const SIZE = [W, H, D];
  function updateBlob(o) {
    if (!o.blob) {
      o.blob = new THREE.Mesh(blobGeo, new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: 0 }));
      o.blob.renderOrder = 1;
      scene.add(o.blob);
    }
    const q = o.obj.quaternion;
    axes[0].set(1, 0, 0).applyQuaternion(q);
    axes[1].set(0, 1, 0).applyQuaternion(q);
    axes[2].set(0, 0, 1).applyQuaternion(q);
    let ex = 0;
    let ey = 0;
    let ez = 0;
    axes.forEach((a, i) => {
      ex += Math.abs(a.x) * SIZE[i];
      ey += Math.abs(a.y) * SIZE[i];
      ez += Math.abs(a.z) * SIZE[i];
    });
    const bottom = o.obj.position.y - ey / 2;
    const floor = 0;
    // only the lowest tile of a stack touches the table
    const lift = Math.max(0, bottom - floor);
    o.blob.position.set(o.obj.position.x, floor + 0.012, o.obj.position.z);
    o.blob.scale.set(ex * 1.35 + lift * 0.4, 1, ez * 1.35 + lift * 0.4);
    // light goes through glass: its shadow is a faint one
    o.blob.material.opacity = (lift > 0.5 ? 0 : 0.42 * (1 - lift / 0.5)) * (o.obj.userData.glass ? 0.45 : 1);
  }

  // ------------------------------------------------------- win reveal
  // Tetsuya style: at the "Tsumo!"/"Ron!" call the winner's hand stands on
  // the table (an opponent's hidden hand simply turns into it; mine, which
  // is not on the table, is set down there tile by tile), waits a moment and
  // then the tiles fall over face up one after the other, each turning
  // about its back bottom edge, so no tile ever dips into the table. A ron
  // tile flies over from the pond into its place. Then the dora indicators fly from
  // the dead wall to a labelled row right in front of that hand, the ura
  // dora (riichi only) are lifted from under them, turned over and laid next
  // to them, and every tile of the hand they make dora lights up: gold for
  // dora and red fives, pink for ura dora. Listeners get { phase: 'dora',
  // result } and { phase: 'done' } (the score screen waits for 'done'). An
  // exhaustive draw lays every hand down the same way (syncDraw) and also
  // ends with 'done'.
  // placeMs/placeGap: my hand set down standing; fallAt: the first tile
  // starts to fall; tileMs between tiles falling; dropMs: one fall
  const WIN = TUNING.win;
  const DORA_GLOW = 0xffc83a;
  const URA_GLOW = 0xff5fc8;
  let win = null;
  let winListener = () => {};
  const resultKey = (v) => `${v.round}-${v.kyokuNum}-${v.honba}`;
  const isAgari = (v) => v.phase === 'result' && v.result && v.result.type === 'agari';
  const isRyuukyoku = (v) => v.phase === 'result' && v.result && v.result.type === 'draw' && !v.result.abortive;
  const DRAW = TUNING.draw;

  // flat label lying on the table, readable from the winner's seat
  const labelTex = new Map();
  function tableLabel(text, color) {
    if (!labelTex.has(text)) {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 96;
      const g = c.getContext('2d');
      g.fillStyle = 'rgba(0, 0, 0, .55)';
      g.beginPath();
      g.roundRect(4, 8, 248, 80, 26);
      g.fill();
      g.strokeStyle = color;
      g.lineWidth = 5;
      g.stroke();
      g.fillStyle = color;
      g.font = '46px "Kaushan Script", "Zen Kaku Gothic New", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, 128, 50);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      labelTex.set(text, t);
    }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.71), new THREE.MeshBasicMaterial({ map: labelTex.get(text), transparent: true, depthWrite: false, toneMapped: false }));
    m.rotation.x = -Math.PI / 2;
    return m;
  }

  function clearWin() {
    payments.clear();
    if (!win) return;
    for (const it of [...win.items, ...win.flyers]) {
      scene.remove(it.mesh);
      kit.dispose(it.mesh);
    }
    for (const l of win.labels) {
      scene.remove(l.mesh);
      l.mesh.geometry.dispose();
      l.mesh.material.dispose();
    }
    for (const o of objects.values()) o.obj.visible = true;
    const drawn = win.blood;
    win = null;
    if (drawn) {
      if (cinema.kind() === 'blood') cinema.stop();
      machines.release(0);
    }
    characters.reveal(false);
    if (!intro) world.forceView(null);
  }

  // A hand tipping over in place: the standing tile turns about its bottom
  // edge at a steady rate until it lies face up (towards the centre) or face
  // down (towards its owner, for a noten hand). The standing start is the
  // hand's own row, so the hidden hand is simply replaced.
  const X_AXIS = new THREE.Vector3(1, 0, 0);
  function tipOver(r, x, faceUp) {
    const standZ = fzo(95);
    const target = place(r, x, D / 2, faceUp ? standZ - H / 2 - D / 2 : standZ + H / 2 + D / 2, faceUp ? 'up' : 'down');
    const edge = new THREE.Vector3(0, -H / 2, faceUp ? -D / 2 : D / 2).applyQuaternion(target.q);
    const pivot = target.p.clone().add(edge);
    return { target, pivot, arm: edge.negate(), axis: X_AXIS.clone().applyQuaternion(qSeat[r]), angle: faceUp ? Math.PI / 2 : -Math.PI / 2 };
  }
  const qTip = new THREE.Quaternion();
  function tipPose(tip, u, obj) {
    const a = tip.angle * (1 - u);
    obj.position.copy(tip.arm).applyAxisAngle(tip.axis, a).add(tip.pivot);
    obj.quaternion.copy(qTip.setFromAxisAngle(tip.axis, a)).multiply(tip.target.q);
  }
  // One tile of a hand being shown: standing from standAt (dropping the
  // last bit onto the table if it was not there before), falling over
  // (face up or down) from fallAt.
  function revealTile(r, id, x, faceUp, standAt, fallAt) {
    const mesh = makeTile(id);
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, id, standAt, fallAt, tip: tipOver(r, x, faceUp), placed: r === 0 };
  }
  const revealZ = (faceUp) => (faceUp ? fzo(95) - H / 2 - D / 2 : fzo(95) + H / 2 + D / 2);

  function addLabel(labels, r, x, z, text, color, at) {
    const mesh = tableLabel(text, color);
    const p = place(r, x, 0.02, z, 'stand');
    mesh.position.copy(p.p);
    mesh.quaternion.copy(p.q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)));
    mesh.visible = false;
    scene.add(mesh);
    labels.push({ mesh, at });
  }

  // Camera behind seat r looking down at everything the win laid out
  // there (world points: the hand, its calls and the dora row), far enough
  // back for all of it to fit the screen's width, and aimed so it sits in
  // the lower part of the screen, under the score sheet.
  const FRAME = { tilt: Math.atan2(11, 10), minDist: 16.6, low: 0.79 };
  function handFrame(r, points) {
    const toLocal = qSeat[r].clone().invert();
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (const pt of points) {
      const l = pt.clone().applyQuaternion(toLocal);
      x0 = Math.min(x0, l.x);
      x1 = Math.max(x1, l.x);
      z0 = Math.min(z0, l.z);
      z1 = Math.max(z1, l.z);
    }
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const tanV = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const halfW = (x1 - x0) / 2 + 1.4;
    const dist = Math.max(FRAME.minDist, (halfW / (tanV * camera.aspect)) * 1.08);
    const pos = new THREE.Vector3(cx, dist * Math.sin(FRAME.tilt), cz + dist * Math.cos(FRAME.tilt));
    // look a little beyond the hand so it shows at FRAME.low of the height
    const down = FRAME.tilt - Math.atan((FRAME.low - 0.5) * 2 * tanV);
    const target = new THREE.Vector3(cx, 0, pos.z - pos.y / Math.tan(down));
    return { pos: pos.applyQuaternion(qSeat[r]), target: target.applyQuaternion(qSeat[r]) };
  }

  // Calls lie against the table's edge in front of their owner, pushed into
  // the right-hand corner (Tetsuya style). The tiles of a new call first
  // come together a little in from the edge and towards the middle, are
  // pushed together against the edge and then slide along it into place.
  const EDGE = TABLE / 2 - 0.04; // seat-local x and z of the felt's edges, less a hair
  const MELD_Z = EDGE - H / 2;
  const MELD_SLIDE = 3.2; // how far from its place along the edge a new call is gathered
  const MELD_IN = 1.3; // and how far in from the edge
  // Seat-local z of the line a winner's calls slide into: the revealed
  // hand's, but stopping short of whatever still stands in that corner: the
  // end of the next player's wall (wall: the wall tiles about to be placed)
  // or, in a double ron, the start of that player's revealed hand.
  function winMeldZ(v, abs, wall, rel) {
    let z = revealZ(true);
    if (v.result.wins.some((w) => w.seat === (abs + 1) % 4)) z = revealZ(true) + 0.52;
    const toLocal = qSeat[rel(abs)].clone().invert();
    for (const d of wall) {
      const l = d.target.p.clone().applyQuaternion(toLocal);
      // a wall tile there lies across: W deep towards the calls
      if (l.x > 6.5 && l.z > 8.5) z = Math.max(z, l.z + W / 2 + 0.1 + H / 2);
    }
    return Math.min(z, MELD_Z);
  }
  let meldLines = new Map(); // winner seat -> z of their calls (set by update)

  // seats whose concealed hand is laid down on the table right now
  function laidDown(v) {
    if (isAgari(v)) return new Set(v.result.wins.map((w) => w.seat));
    if (isRyuukyoku(v)) return new Set([0, 1, 2, 3]);
    return new Set();
  }

  function syncWin(v, ui, rel) {
    if (!isAgari(v) && !isRyuukyoku(v)) {
      if (win) clearWin();
      return;
    }
    const key = resultKey(v);
    if (win && win.key === key) return;
    clearWin();
    closePoints();
    if (isRyuukyoku(v)) {
      syncDraw(v, ui, rel, key);
      return armBlood(v, rel);
    }
    const res = v.result;
    const items = [];
    const flyers = [];
    const labels = [];
    const doraTypes = new Set(res.dora.map((d) => doraFromIndicator(tileType(d))));
    let t = WIN.fallAt;
    // first every winner's hand stands and falls over, then each one gets its dora row.
    // A double ron has a single ron tile: it flies from the pond into the
    // second winner's hand, which is shown first, and then on into the
    // first winner's (the one the score sheet is about), leaving a gap behind.
    let held = null; // the ron tile as it lies in the hand shown last
    const rows = [...res.wins].reverse().map((w) => {
      const r = rel(w.seat);
      const ids = [...w.hand, w.winTile];
      const x0 = r === 0 ? 10 : 12;
      // a ron tile comes from the pond (it was never in the hand)
      const pond = !w.tsumo && !held ? objects.get(`t${w.winTile}`) : null;
      const hand = ids.map((id, i) => {
        const last = i === ids.length - 1;
        const it = revealTile(r, id, rowX(x0, i) + (last ? 0.35 : 0), true, r === 0 ? i * WIN.placeGap : 0, t + i * WIN.tileMs);
        it.win = last;
        if (last && !w.tsumo && (pond || held)) {
          const from = held ? { p: held.tip.target.p.clone(), q: held.tip.target.q.clone() } : { p: pond.obj.position.clone(), q: pond.obj.quaternion.clone() };
          it.fly = { path: makePath(from, it.tip.target), hide: `t${w.winTile}` };
          // it lands as the tile before it falls
          it.fallAt = t + (i - 1) * WIN.tileMs + WIN.dropMs * 0.5;
          // the hand it was in gives it up as it sets off
          if (held) held.leaveAt = it.fallAt;
        }
        if (last && !w.tsumo) held = it;
        items.push(it);
        return it;
      });
      t += ids.length * WIN.tileMs + WIN.dropMs + 300;
      return { w, r, x0, hand };
    }).reverse();
    const doraAt = t;
    for (const { w, r, x0, hand } of rows) {
      // the row lies just in front of the revealed hand and its calls
      // (towards their owner)
      const z = Math.max(revealZ(true) + H + 0.22, (meldLines.get(w.seat) ?? revealZ(true)) + H + 0.12);
      const ura = w.ura || [];
      const uraTypes = new Set(ura.map((d) => doraFromIndicator(tileType(d))));
      let x = fx(x0);
      const lbl = (text, color, at) => {
        addLabel(labels, r, x + 0.95, z, text, color, at);
        x += 1.9 + 0.2;
      };
      const flyer = (id, from, n, at, kind) => {
        const mesh = makeTile(id);
        mesh.visible = false;
        scene.add(mesh);
        const target = place(r, x + W / 2, D / 2, z, 'up');
        flyers.push({ mesh, path: makePath(from, target), at: at + n * WIN.flyGap, kind, seat: w.seat });
        x += PITCH;
      };
      lbl('Dora', '#ffd75a', t);
      res.dora.forEach((id, i) => {
        const o = objects.get(`t${id}`);
        const from = o ? { p: o.obj.position.clone(), q: o.obj.quaternion.clone() } : slotPose(v, deadSlot(4 + i), rel);
        flyer(id, from, i, t, 'dora');
        // the indicator itself leaves the dead wall (a second winner's row
        // gets a copy, the tile is already gone)
        if (w === rows[0].w) flyers[flyers.length - 1].hide = `t${id}`;
      });
      t += res.dora.length * WIN.flyGap + WIN.flyMs;
      const doraLit = t;
      if (ura.length) {
        x += 0.4;
        lbl('Ura', '#ff8ad8', t);
        ura.forEach((id, i) => {
          const slot = deadSlot(9 + i);
          flyer(id, drawFrom(v, slot, rel), i, t, 'ura');
          flyers[flyers.length - 1].slot = slot;
        });
        t += ura.length * WIN.flyGap + WIN.flyMs;
      }
      // light up the tiles of the hand they make dora (red fives with the dora)
      for (const it of hand) {
        const ty = tileType(it.id);
        if (doraTypes.has(ty) || isAka(it.id)) it.glow = { at: doraLit, color: DORA_GLOW };
        if (uraTypes.has(ty)) it.glow = { at: t, color: it.glow ? DORA_GLOW : URA_GLOW };
      }
      t += 350;
    }
    // the score screen then frames the first winner's hand, calls and dora row
    const first = rows[0];
    const framed = [
      ...first.hand.map((it) => it.tip.target.p),
      ...flyers.filter((f) => f.seat === first.w.seat).map((f) => f.path.pts[f.path.pts.length - 1]),
      ...first.w.melds.flatMap((m) => m.tiles).map((id) => objects.get(`t${id}`)).filter(Boolean).map((o) => o.target.p),
    ];
    const frame = handFrame(first.r, framed);
    win = { key, t0: performance.now(), items, flyers, labels, doraAt, doneAt: t + WIN.holdMs, res, phase: 'tiles', frame, frameSeat: first.r, pay: payPlan(v, rel, t + 300) };
    characters.reveal(true);
    // the winners' concealed hands and my overlay hand make way for the reveal
    if (res.wins.some((w) => w.seat === v.seat)) hand.layout(v, ui, 0);
    world.forceView('overview');
    armBlood(v, rel);
  }

  // Exhaustive draw: every hand tips over at once, tile by tile; tenpai
  // hands face up with a テンパイ label, noten hands face down with ノーテン.
  function syncDraw(v, ui, rel, key) {
    const res = v.result;
    const items = [];
    const labels = [];
    const tenpai = new Set(res.tenpai || []);
    v.players.forEach((p, abs) => {
      const r = rel(abs);
      const up = tenpai.has(abs);
      const seen = p.glass ? p.glass.hand : [];
      const ids = up ? res.hands[abs] || [] : abs === v.seat ? v.hand : [...seen, ...Array.from({ length: p.handCount - seen.length }, () => null)];
      const x0 = r === 0 ? 10 : 12;
      ids.forEach((id, i) => {
        items.push(revealTile(r, id, rowX(x0, i), up, r === 0 ? i * WIN.placeGap : 0, DRAW.startMs + i * DRAW.tileMs));
      });
      const z = up ? revealZ(true) + H / 2 + 0.6 : revealZ(false) - H / 2 - 0.55;
      addLabel(labels, r, fx(x0) + ids.length * PITCH + 1.3, z, up ? 'Tenpai' : 'Noten', up ? '#ffd75a' : '#c8d2dc', DRAW.startMs + ids.length * DRAW.tileMs + WIN.dropMs);
    });
    const last = Math.max(0, ...items.map((it) => it.fallAt));
    win = { key, t0: performance.now(), items, flyers: [], labels, doraAt: Infinity, doneAt: last + WIN.dropMs + DRAW.holdMs, res, phase: 'dora', pay: payPlan(v, rel, last + WIN.dropMs + 500) };
    characters.reveal(true);
    hand.layout(v, ui, 0);
    world.forceView('overview');
  }

  // The hand's payments (#98), thrown once the hands and the dora are down:
  // flows between relative seats, and the winner takes the riichi sticks
  // and deposits on the table.
  function payPlan(v, rel, at) {
    const { flows, pot } = paymentFlows(v);
    if (!flows.length && !pot) return null;
    loadPhysics(); // usually here already
    return { at, started: false, key: resultKey(v), flows: flows.map((f) => ({ ...f, from: rel(f.from), to: rel(f.to) })), potTo: pot ? rel(pot.to) : null };
  }
  function startPay() {
    const pay = win.pay;
    pay.started = true;
    const key = win.key;
    if (!payments.ready()) {
      // the physics is still on its way: the score sheet waits for it, and
      // without it the hand ends as before
      win.doneAt = Infinity;
      loadPhysics().then((ok) => {
        if (!win || win.key !== key) return;
        if (ok) startPay();
        else win.doneAt = performance.now() - win.t0;
      });
      return;
    }
    const pot = pay.potTo === null ? [] : [...[...sticks.values()].map((st) => st.mesh), ...deposits.meshes].filter((m) => m.visible).map((mesh) => ({ mesh, to: pay.potTo }));
    const colliders = [
      ...[...objects.values()].map((o) => o.obj),
      ...win.items.map((it) => it.mesh),
      ...win.flyers.map((it) => it.mesh),
      ...restDice.meshes,
      ...(pay.potTo === null ? [...sticks.values()].map((st) => st.mesh) : []),
    ];
    const started = payments.start({ flows: pay.flows, pot, colliders, key: pay.key }, () => {
      if (win && win.key === key) win.doneAt = performance.now() - win.t0 + TUNING.pay.afterMs;
    });
    // the score sheet waits for the sticks
    if (started) win.doneAt = Infinity;
  }

  function stepWin() {
    if (!win) return;
    const e = performance.now() - win.t0;
    if (win.pay && !win.pay.started && e >= win.pay.at) startPay();
    for (const it of win.items) {
      let done;
      // a double ron's tile, passed on to the other winner
      if (it.leaveAt !== undefined && e >= it.leaveAt) {
        it.mesh.visible = false;
        continue;
      }
      if (it.fly) {
        // the ron tile: out of the pond (or the other winner's hand), over
        // everything, down in its place
        if (e < it.fallAt) continue;
        const pond = objects.get(it.fly.hide);
        if (pond) pond.obj.visible = false;
        it.mesh.visible = true;
        const dist = ((e - it.fallAt) / 1000) * M.fast;
        poseAt(it.fly.path, dist, it.mesh);
        done = dist >= it.fly.path.total;
      } else {
        if (e < it.standAt) continue;
        it.mesh.visible = true;
        if (e < it.fallAt) {
          // standing; mine is set down on the table first
          tipPose(it.tip, 0, it.mesh);
          const set = it.placed ? Math.min(1, (e - it.standAt) / WIN.placeMs) : 1;
          it.mesh.position.y += (1 - set) * 0.8;
          kit.style(it.mesh, 1, 0);
          continue;
        }
        // falling over, faster and faster
        const u = Math.min(1, (e - it.fallAt) / WIN.dropMs);
        tipPose(it.tip, u * u, it.mesh);
        done = u >= 1;
      }
      const glow = it.glow && e >= it.glow.at ? it.glow.color : it.win && done ? kit.glowColor() : 0;
      kit.style(it.mesh, 1, glow);
    }
    if (e >= win.doraAt) {
      // re-applied every frame: view updates restyle the table tiles
      for (const id of win.res.dora) {
        const o = objects.get(`t${id}`);
        if (o) kit.style(o.obj, 1, DORA_GLOW);
      }
    }
    if (e >= win.doraAt && win.phase === 'tiles') {
      win.phase = 'dora';
      winListener({ phase: 'dora', result: win.res });
    }
    for (const l of win.labels) l.mesh.visible = e >= l.at;
    for (const it of win.flyers) {
      if (e < it.at) continue;
      it.mesh.visible = true;
      // the tile it lifts out of the dead wall is not left behind
      const left = it.slot !== undefined ? objects.get(`w${it.slot}`) : it.hide ? objects.get(it.hide) : null;
      if (left) left.obj.visible = false;
      // up out of the wall, across above everything, down into the row
      // (an ura dora starts face down, so it turns over as it rises)
      const u = Math.min(1, (e - it.at) / WIN.flyMs);
      poseAt(it.path, u * it.path.total, it.mesh);
      kit.style(it.mesh, 1, u >= 1 ? (it.kind === 'ura' ? URA_GLOW : DORA_GLOW) : 0);
    }
    if (e >= win.doneAt && win.phase === 'dora') {
      // my blood drawn: its cinematic first, then the score sheet
      if (win.blood && cinemaOn) startBlood();
      else {
        if (win.blood) machines.release(0);
        finishWin();
      }
    }
  }

  function finishWin() {
    win.phase = 'done';
    // a win: close on the hand, from behind its owner (the score sheet
    // covers the top of the screen); a draw keeps the whole table
    world.forceView(win.frame || 'overview');
    // the camera goes behind the winner's seat: their character steps out
    // of its way (not in the broadcast view, whose camera is its own)
    if (win.frame && !broadcast) characters.reveal(true, win.frameSeat);
    // my own standing hand leaves the screen to the score sheet
    if (lastView) hand.layout(lastView[0], {}, 0);
    winListener({ phase: 'done' });
  }

  // ----------------------------------------------------- riichi sticks
  // The server only marks a riichi once its discard went through without a
  // ron, so the stick is placed exactly when "nobody called".
  const stickGeo = new THREE.BoxGeometry(3.1, 0.1, 0.38);
  const stickSide = new THREE.MeshPhongMaterial({ color: 0xd8d6cc, shininess: 20 });
  const sticks = new Map(); // seat -> { mesh, target }

  // ------------------------------------------------------ points drawer
  // A drawer slides out of the player's edge of the table with their point
  // sticks in it (10000, 5000, 1000 and 100 compartments) while the camera
  // looks down at it; the HUD then shows everyone's score.
  // Point sticks as in a traditional Japanese set (white, painted dots):
  // 100 = eight black dots in two rows; 1000 = one red dot; 5000 = a big red
  // dot with four small ones in a square; 10000 = the same, a small red dot
  // to each side and a big black dot towards each end. [colour, x, y, r] on
  // a 512 x 64 texture, centred.
  const RED = '#c8151f';
  const BLACK = '#1c1414';
  const quincunx = [[RED, 0, 0, 10], ...[[-22, -11], [22, -11], [-22, 11], [22, 11]].map(([x, y]) => [RED, x, y, 5.5])];
  const STICK_DOTS = {
    100: [-33, -11, 11, 33].flatMap((x) => [[BLACK, x, -10, 6], [BLACK, x, 10, 6]]),
    1000: [[RED, 0, 0, 9]],
    5000: quincunx,
    10000: [...quincunx, [RED, -46, 0, 5.5], [RED, 46, 0, 5.5], [BLACK, -92, 0, 10], [BLACK, 92, 0, 10]],
  };
  const stickMats = {};
  for (const [value, dots] of Object.entries(STICK_DOTS)) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, '#dfe4e6');
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 64);
    for (const [color, x, y, r] of dots) {
      g.fillStyle = color;
      g.beginPath();
      g.arc(256 + x, 32 + y, r, 0, Math.PI * 2);
      g.fill();
      // a little shine: the dots are glossy paint in a shallow hole
      g.fillStyle = 'rgba(255, 255, 255, .35)';
      g.beginPath();
      g.arc(256 + x - r * 0.3, 32 + y - r * 0.3, r * 0.35, 0, Math.PI * 2);
      g.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const top = new THREE.MeshPhongMaterial({ map: t, shininess: 20 });
    stickMats[value] = [stickSide, stickSide, top, stickSide, stickSide, stickSide];
  }
  const payments = createPayments({ THREE, scene, half: TABLE / 2, seatFrame: (r) => qSeat[r], stickGeo, stickMats, stickSize: { len: 3.1, thick: 0.1, wide: 0.38 } });
  // the physics for the payments, fetched while nothing else is going on
  setTimeout(loadPhysics, 2500);
  const DRAWER = { w: TRAY_W, d: 3, h: 0.8, wall: TRAY_WALL, closedZ: 12.2 + OUT, openZ: 15.5 + OUT, y: -0.9 };
  const drawerMat = new THREE.MeshStandardMaterial({ color: 0x4a3420, roughness: 0.9 });
  const drawer = new THREE.Group();
  {
    const box = (w, h, d, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), drawerMat);
      m.position.set(x, y, z);
      m.castShadow = m.receiveShadow = true;
      drawer.add(m);
    };
    const { w, d, h, wall } = DRAWER;
    box(w, wall, d, 0, -h / 2 + wall / 2, 0); // bottom
    box(wall, h, d, -w / 2 + wall / 2, 0, 0);
    box(wall, h, d, w / 2 - wall / 2, 0, 0);
    box(w, h, wall, 0, 0, -d / 2 + wall / 2);
    box(w, h * 1.15, wall * 1.6, 0, 0.04, d / 2 - wall * 0.8); // front, a little taller
  }
  // the walls between compartments move with the player's order of groups
  const dividers = new THREE.Group();
  drawer.add(dividers);
  const dividerGeo = new THREE.BoxGeometry(0.06, DRAWER.h * 0.7, DRAWER.d - 2 * DRAWER.wall);
  drawer.position.set(0, DRAWER.y, DRAWER.closedZ);
  drawer.visible = false;
  scene.add(drawer);
  const drawerSticks = new THREE.Group();
  drawer.add(drawerSticks);
  const drawerStickGeo = new THREE.BoxGeometry(STICK.len, STICK.thick, STICK.wide);
  let drawerState = { open: false, goal: DRAWER.closedZ, shown: null };
  let pointsListener = () => {};

  // The player's own arrangement of the tray (#30): the order of the groups
  // is a preference kept in the browser, the sticks moved by hand last the
  // hand (sticks.js trayLayout).
  const arrangement = { order: trayOrder(readStickOrder()), moved: [], key: null };
  let drawerScore = null;
  // every stick of the score, in small heaps that lean on each other so
  // each one shows (sticks.js), with the player's arrangement; the same
  // score always lies the same way
  function fillDrawer(score) {
    drawerScore = score;
    drawerSticks.clear();
    dividers.clear();
    trayCompartments(arrangement.order).slice(0, -1).forEach((c) => {
      const m = new THREE.Mesh(dividerGeo, drawerMat);
      m.position.set(c.right, -0.08, 0);
      m.castShadow = m.receiveShadow = true;
      dividers.add(m);
    });
    const floor = -DRAWER.h / 2 + DRAWER.wall;
    for (const s of trayLayout(score, arrangement, Math.round(score / 100))) {
      const m = new THREE.Mesh(drawerStickGeo, stickMats[s.value]);
      m.rotation.order = 'YXZ';
      m.rotation.set(s.roll, Math.PI / 2 + s.yaw, 0);
      m.position.set(s.x, floor + s.y, s.z);
      m.castShadow = m.receiveShadow = true;
      m.userData = { value: s.value, moved: s.moved, home: m.position.clone() };
      drawerSticks.add(m);
    }
  }
  const trayScoreOf = (v) => trayScore(v.players[v.seat].score, v.dealer === v.seat ? honbaOnTable(v) : 0);
  // onShown: called once the drawer is out and the camera is on it
  function openPoints(v, onShown) {
    if (intro || win || !v) return false;
    const key = `${v.round}-${v.kyokuNum}-${v.honba}`;
    if (arrangement.key !== key) Object.assign(arrangement, { key, moved: [] });
    // as dealer, the honba sticks on the table came out of this tray
    fillDrawer(trayScoreOf(v));
    drawer.visible = true;
    drawerState = { open: true, goal: DRAWER.openZ, shown: onShown };
    world.forceView('drawer');
    // my hand steps aside while I look at the drawer
    hand.layout(v, {}, 0);
    return true;
  }
  // Arranging the tray while it is open: a stick dragged with the mouse or
  // a finger goes where it is let go; held still for a moment first, the
  // whole group goes with it and trades compartments with the one where it
  // is let go. A tap outside the sticks closes the drawer.
  const trayRay = new THREE.Raycaster();
  const trayNdc = new THREE.Vector2();
  const trayPlane = new THREE.Plane();
  const trayHit = new THREE.Vector3();
  let press = null;
  const pointerRay = (ev) => {
    const rect = renderer.domElement.getBoundingClientRect();
    trayNdc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
    trayRay.setFromCamera(trayNdc, camera);
    return trayRay;
  };
  // the pointer on a level plane just over the sticks, in tray coordinates
  const pointerInTray = (ev) => {
    const lift = -DRAWER.h / 2 + DRAWER.wall + 0.55;
    trayPlane.set(new THREE.Vector3(0, 1, 0), -(drawer.position.y + lift));
    if (!pointerRay(ev).ray.intersectPlane(trayPlane, trayHit)) return null;
    return drawer.worldToLocal(trayHit.clone());
  };
  const trayReady = () => drawerState.open && drawer.visible && drawer.position.z === DRAWER.openZ;
  const groupOf = (value) => drawerSticks.children.filter((m) => m.userData.value === value && m.userData.moved < 0);
  renderer.domElement.addEventListener('pointerdown', (ev) => {
    if (!trayReady() || ev.button !== 0) return;
    const hit = pointerRay(ev).intersectObjects(drawerSticks.children, false)[0];
    const at = pointerInTray(ev);
    press = { id: ev.pointerId, sx: ev.clientX, sy: ev.clientY, mesh: hit ? hit.object : null, from: at, mode: null, timer: null };
    if (!hit) return;
    renderer.domElement.setPointerCapture(ev.pointerId);
    // held still: the whole group
    press.timer = setTimeout(() => {
      if (press && !press.mode && press.mesh.userData.moved < 0) {
        press.mode = 'group';
        press.group = groupOf(press.mesh.userData.value);
        renderer.domElement.style.cursor = 'grabbing';
      }
    }, 380);
  }, { signal });
  renderer.domElement.addEventListener('pointermove', (ev) => {
    if (!press || ev.pointerId !== press.id) {
      if (trayReady()) renderer.domElement.style.cursor = pointerRay(ev).intersectObjects(drawerSticks.children, false).length ? 'grab' : '';
      return;
    }
    if (!press.mesh) return;
    if (!press.mode && Math.hypot(ev.clientX - press.sx, ev.clientY - press.sy) > 6) {
      press.mode = 'stick';
      renderer.domElement.style.cursor = 'grabbing';
    }
    const at = pointerInTray(ev);
    if (!press.mode || !at || !press.from) return;
    const dx = at.x - press.from.x;
    const dz = at.z - press.from.z;
    // carried over the others, a little above them
    for (const m of press.mode === 'group' ? press.group : [press.mesh]) {
      const h = m.userData.home;
      m.position.set(Math.max(-DRAWER.w / 2, Math.min(DRAWER.w / 2, h.x + dx)), h.y + 0.45, h.z + dz * 0.3);
    }
  }, { signal });
  const release = (ev) => {
    if (!press || (ev && ev.pointerId !== press.id)) return;
    const p = press;
    press = null;
    clearTimeout(p.timer);
    renderer.domElement.style.cursor = '';
    if (!p.mesh) {
      // a tap outside the sticks closes the drawer
      if (ev && Math.hypot(ev.clientX - p.sx, ev.clientY - p.sy) < 8) closePoints();
      return;
    }
    const { value, moved } = p.mesh.userData;
    if (p.mode === 'group') {
      const to = compartmentAt(arrangement.order, p.mesh.position.x);
      arrangement.order = moveGroup(arrangement.order, value, to);
      writeStickOrder(arrangement.order);
    } else if (p.mode === 'stick') {
      const { x, z } = snapToTray(arrangement.order, p.mesh.position.x, p.mesh.position.z);
      const yaw = (Math.random() * 2 - 1) * 0.06;
      // the last one put down lies on top
      if (moved >= 0) arrangement.moved.splice(moved, 1);
      arrangement.moved.push({ value, x, z, yaw });
    }
    if (drawerScore !== null) fillDrawer(drawerScore);
  };
  renderer.domElement.addEventListener('pointerup', release, { signal });
  renderer.domElement.addEventListener('pointercancel', () => release(null), { signal });
  function closePoints() {
    if (!drawerState.open) return;
    if (press) {
      clearTimeout(press.timer);
      press = null;
    }
    drawerState = { open: false, goal: DRAWER.closedZ, shown: null };
    world.forceView(intro || win ? 'overview' : null);
    if (lastView && !intro && !win) update(...lastView);
    pointsListener({ open: false });
  }
  world.onTick((dt) => {
    if (!drawer.visible) return;
    const z = drawer.position.z;
    const step = TUNING.drawer.speed * dt;
    drawer.position.z = Math.abs(drawerState.goal - z) <= step ? drawerState.goal : z + Math.sign(drawerState.goal - z) * step;
    if (drawer.position.z === drawerState.goal) {
      if (drawerState.open && drawerState.shown) {
        drawerState.shown();
        drawerState.shown = null;
      }
      if (!drawerState.open) drawer.visible = false;
    }
  });
  function syncSticks(v, rel) {
    v.players.forEach((p, abs) => {
      let st = sticks.get(abs);
      // on the felt in front of the player
      const target = place(rel(abs), 0, 0.06, isWashizu(v) ? 3.1 : 2.7, 'stand');
      if (st && p.riichi && !samePose(st.target, target)) {
        st.path = makePath({ p: st.mesh.position.clone(), q: st.mesh.quaternion.clone() }, target, { hy: null, turnAll: true });
        st.dist = 0;
        st.target = target;
      }
      if (p.riichi && !st) {
        const mesh = new THREE.Mesh(stickGeo, stickMats[1000]); // a riichi stick is a 1000
        mesh.castShadow = true;
        // tossed in from above the player's side, turning into place
        const from = { p: place(rel(abs), 0.8, 4.5, 4.6, 'stand').p, q: target.q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 1.4)) };
        mesh.position.copy(from.p);
        mesh.quaternion.copy(from.q);
        scene.add(mesh);
        // it comes in once the riichi discard has landed
        st = { mesh, target, path: makePath(from, target, { hy: null, turnAll: true }), dist: 0, wait: laneWait() };
        mesh.visible = false;
        sticks.set(abs, st);
      } else if (!p.riichi && st) {
        scene.remove(st.mesh);
        sticks.delete(abs);
      }
    });
  }

  world.onTick((dt) => {
    for (const o of objects.values()) {
      if (o.path && o.wait > 0) o.wait -= dt * 1000;
      else if (o.path) {
        o.obj.visible = true;
        o.dist += o.path.speed * dt;
        poseAt(o.path, o.dist, o.obj);
        if (o.dist >= o.path.total) o.path = null;
      }
      updateBlob(o);
    }
    payments.tick(dt);
    for (const st of sticks.values()) {
      // paid to the winner (payments.js): gone until the next hand
      if (st.mesh.userData.taken) continue;
      if (st.wait > 0) {
        st.wait -= dt * 1000;
        continue;
      }
      st.mesh.visible = true;
      if (!st.path) continue;
      st.dist += M.speed * M.stick * dt;
      poseAt(st.path, st.dist, st.mesh);
      if (st.dist >= st.path.total) st.path = null;
    }
    stepWin();
    placeCallouts();
  });

  // --------------------------------------------------------------- layout
  function slotPose(v, slot, rel) {
    const w = v.wall;
    const c = (w.breakStack + (slot >> 1)) % (4 * STACKS);
    const seat = (4 - Math.floor(c / STACKS)) % 4;
    const j = STACKS - 1 - (c % STACKS);
    const top = (slot & 1) === 0;
    return place(rel(seat), fx(12) - (STACKS - 1) * GAP + j * PITCH + W / 2, top ? D * 1.5 : D * 0.5, fzo(82) + H / 2, 'down');
  }

  function update(v, ui) {
    me = v.seat;
    const rel = (abs) => (abs - me + 4) % 4;
    // points paid or taken while the drawer is open: the same arrangement,
    // the heaps give and take (sticks.js trayLayout)
    if (drawerState.open && !press && trayScoreOf(v) !== drawerScore) fillDrawer(trayScoreOf(v));
    seatCharacters(v);
    showStreaks(v, rel);
    const desired = new Map();
    const spawns = new Map();
    // via: a pose it passes first (a new call, set against the edge before
    // it slides into the corner)
    const put = (key, id, target, flags, lane, via, who) => desired.set(key, { id, target, flags, lane, via, who });
    const prevPos = (key) => {
      const o = objects.get(key);
      return o ? { p: o.obj.position.clone(), q: o.obj.quaternion.clone() } : null;
    };

    // wall: every slot still in place is a face-down tile; revealed dora face up
    const w = v.wall;
    const washizu = isWashizu(v);
    hole.visible = washizu;
    if (w && washizu) {
      // no wall: only the dora indicators, out of the hole into their row
      v.dora.forEach((id, i) => {
        put(`t${id}`, id, doraPose(i), null, 'call');
        if (id !== introFlipped) spawns.set(`t${id}`, holePose());
      });
    } else if (w) {
      const rinshan = new Set();
      for (let r = 0; r < w.pops; r++) rinshan.add(deadSlot(r));
      const dora = new Map();
      for (let i = 0; i < w.doraCount; i++) dora.set(deadSlot(4 + i), v.dora[i]);
      for (let slot = 0; slot < 136; slot++) {
        // a kan's rinshan tile leaves the far end of the dead wall; the last
        // live tile only joins the dead wall on paper (it stays in its place)
        if (slot < w.liveTaken || rinshan.has(slot)) continue;
        const pose = slotPose(v, slot, rel);
        if (dora.has(slot)) {
          const flipped = { p: pose.p.clone().setY(D * 1.5), q: pose.q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI)) };
          put(`t${dora.get(slot)}`, dora.get(slot), flipped, null, 'call');
          // a new indicator turns over in place (the intro already turned the first one)
          if (dora.get(slot) !== introFlipped) spawns.set(`t${dora.get(slot)}`, pose);
        } else put(`w${slot}`, null, pose);
      }
    }
    const drawSlot = w && w.lastDraw && w.lastDraw.n !== ui.lastDraw3d ? w.lastDraw : null;
    if (w && w.lastDraw) ui.lastDraw3d = w.lastDraw.n;

    const laid = laidDown(v);
    const calls = []; // the tile keys of every call, to slide each one as a whole
    // where each winner's calls go (only the wall is placed so far)
    meldLines = new Map();
    if (isAgari(v)) {
      const wall = [...desired.values()];
      for (const win of v.result.wins) meldLines.set(win.seat, winMeldZ(v, win.seat, wall, rel));
    }
    v.players.forEach((p, abs) => {
      const r = rel(abs);
      // the broadcast view: every hand open on the table, mine too
      const open = broadcast && v.broadcast ? v.broadcast.hands[abs] : null;
      if (open && !laid.has(abs)) {
        const kind = climateOf(p.streak);
        const lit = kind ? { aura: CLIMATES[kind].glow } : null;
        const y = (H / 2) * Math.cos(OPEN_LEAN) + (D / 2) * Math.sin(OPEN_LEAN);
        const z = fzo(95) + (H / 2) * Math.sin(OPEN_LEAN) - (D / 2) * Math.cos(OPEN_LEAN);
        open.hand.forEach((id, i) => put(`t${id}`, id, place(r, rowX(12, i), y, z, 'open'), { ...lit, hand: true }));
        if (open.drawn !== null) {
          const key = `t${open.drawn}`;
          put(key, open.drawn, place(r, rowX(12, open.hand.length) + 0.35, y, z, 'open'), { ...lit, hand: true }, 'draw', null, r);
          if (drawSlot && drawSlot.seat === abs) spawns.set(key, drawFrom(v, drawSlot.slot, rel));
        }
      }
      // opponents' hands (the player's own hand is the screen overlay);
      // a winner's concealed hand is replaced by the face-up reveal
      if (r !== 0 && !open && !laid.has(abs)) {
        // on a streak the tiles themselves glow too (the wall hides the felt under a far hand)
        const kind = climateOf(p.streak);
        const lit = kind ? { aura: CLIMATES[kind].glow } : null;
        // Washizu: the glass tiles everybody sees first, in order, then the
        // opaque ones (their place in the row would give them away)
        const glass = p.glass || { hand: [], drawn: null };
        const handKeys = [...glass.hand.map((id) => [`t${id}`, id]), ...Array.from({ length: p.handCount - glass.hand.length }, (_, i) => [`h${abs}:${i}`, null])];
        handKeys.forEach(([key, id], i) => put(key, id, place(r, rowX(12, i), H / 2, fzo(95), 'stand'), { ...lit, hand: true }));
        if (p.hasDrawn) {
          const key = glass.drawn !== null ? `t${glass.drawn}` : `h${abs}:d`;
          put(key, glass.drawn, place(r, rowX(12, p.handCount) + 0.35, H / 2, fzo(95), 'stand'), { ...lit, hand: true }, 'draw', null, r);
          if (drawSlot && drawSlot.seat === abs) spawns.set(key, drawFrom(v, drawSlot.slot, rel));
        }
      }
      // pond (called tiles leave it; the tile after a called riichi tile goes sideways)
      let sideNext = false;
      let col = 0;
      let row = 0;
      let x = fx(36.1);
      const visible = [];
      for (const d of p.discards) {
        if (d.called) {
          if (d.riichi) sideNext = true;
          continue;
        }
        const side = d.riichi || sideNext;
        if (side) sideNext = false;
        visible.push({ ...d, side });
      }
      const last = [...v.events].reverse().find((e) => e.type === 'discard' || e.type === 'riichi');
      visible.forEach((d) => {
        if (col === 6 && row < 2) {
          row++;
          col = 0;
          x = fx(36.1);
        }
        const width = d.side ? H : W;
        // (the first row starts past the far edge of the next pond's first
        // tile, so a sideways tile at the end of a row clears it)
        const z0 = fz(64) + row * (H + 0.16);
        const target = place(r, x + width / 2, D / 2, d.side ? z0 + H - W / 2 : z0 + H / 2, d.side ? 'side' : 'up');
        x += width + 0.1;
        col++;
        const key = `t${d.tile}`;
        // (a glass tile seen in the hand is already on the table: it is the one that goes)
        const leaving = !objects.has(key) || objects.get(key).flags.hand;
        put(key, d.tile, target, { tg: d.tsumogiri, last: last && last.tile === d.tile }, leaving ? (r === 0 ? 'mine' : 'discard') : null, null, r);
        // a discard lies down flat as soon as it leaves the hand (a riichi
        // discard lies down sideways), crosses over the wall and drops in
        if (!objects.has(key) && r === 0) {
          // my discards come in from the hand overlay at the bottom of the screen
          spawns.set(key, place(0, target.p.x * 0.6, 2.6, fzo(104), 'stand'));
        } else if (!objects.has(key)) {
          // opponents' discards leave from their hand: drawn slot for tsumogiri, else inside the hand
          const hidden = p.handCount - (p.glass ? p.glass.hand.length : 0);
          const from = d.tsumogiri ? prevPos(`h${abs}:d`) : prevPos(`h${abs}:${d.tile % Math.max(1, hidden)}`);
          if (from) spawns.set(key, from);
        }
      });
      // melds, right-justified next to the hand, first meld outermost; a
      // winner's slide towards the line of the laid-down hand (the dora row
      // goes in front of both). Not in a draw: with every hand laid down, they
      // would run into the next player's hand at the corner.
      let mx = EDGE;
      const meldZ = meldLines.has(abs) ? meldLines.get(abs) : MELD_Z;
      p.melds.forEach((m) => {
        const relFrom = (m.from - abs + 4) % 4;
        let parts;
        if (m.type === 'ankan') parts = m.tiles.map((id, i) => ({ id, pose: i === 0 || i === 3 ? 'down' : 'up' }));
        else {
          const others = m.tiles.filter((t) => t !== m.called && t !== m.added).map((id) => ({ id, pose: 'up' }));
          const pos = relFrom === 3 ? 0 : relFrom === 2 ? 1 : others.length;
          others.splice(pos, 0, { id: m.called, pose: 'side', added: m.added });
          parts = others;
        }
        calls.push(parts.map((t) => `t${t.id}`));
        for (let i = parts.length - 1; i >= 0; i--) {
          const t = parts[i];
          const width = t.pose === 'side' ? H : W;
          mx -= width;
          const z = meldZ + (t.pose === 'side' ? H / 2 - W / 2 : 0);
          const cx = mx + width / 2;
          put(`t${t.id}`, t.id, place(r, cx, D / 2, z, t.pose), null, 'meld', {
            gather: place(r, cx - MELD_SLIDE, D / 2, z - MELD_IN, t.pose),
            edge: place(r, cx - MELD_SLIDE, D / 2, z, t.pose),
          });
          // a kakan's added tile lies sideways too, beside the called one
          // (towards the middle of the table), flat on the felt
          if (t.added !== undefined) put(`t${t.added}`, t.added, place(r, mx + width / 2, D / 2, z - W - GAP - 0.02, 'side'), null, 'meld');
          mx -= GAP + 0.02;
        }
        mx -= 0.35;
      });
    });

    // a riichi just declared (its tile is leaving the hand now): the cinematic
    const riichiNow = cinemaOn && seenBefore && sameHand(seenBefore, v) && v.phase !== 'result' ? newRiichi(v, rel) : null;
    sync(desired, spawns, calls);
    if (riichiNow) startRiichi(v, riichiNow);
    syncSticks(v, rel);
    syncRestDice(v);
    syncDeposits(v);
    syncWin(v, ui, rel);

    // highlights: tsumogiri tiles dimmer, the latest discard glowing, a hand on a streak lit
    for (const ob of objects.values()) {
      kit.style(ob.obj, ob.flags.tg ? 0.8 : 1, ob.flags.last ? kit.glowColor() : ob.flags.aura || 0);
    }
    // my hand: a freshly drawn tile flies in from its wall slot
    let spawn = null;
    if (drawSlot && drawSlot.seat === v.seat && v.drawn !== null) {
      const p = (washizu ? new THREE.Vector3(0, 0.5, 0) : slotPose(v, drawSlot.slot, rel).p.clone()).project(camera);
      const rect = renderer.domElement.getBoundingClientRect();
      spawn = { id: v.drawn, x: ((p.x + 1) / 2) * rect.width, y: ((p.y + 1) / 2) * rect.height, wait: laneWait() };
      laneEnd = performance.now() + spawn.wait + 90; // its flight to the hand
    }
    const away = drawerState.open || (win && win.phase === 'done');
    if (!laidDown(v).has(v.seat)) hand.layout(v, ui, away ? 0 : Infinity, spawn);
  }

  let lastView = null;

  // ------------------------------------------------------ riichi cinematic
  // (#108, cinema.js) The tile goes up in the declarer's hand, is held over
  // the table, shown, and slammed down sideways into the pond, while the
  // camera cuts between close-ups. Seconds: the wait before it sets off
  // (the card comes in), up from the hand, up over the table, held, down.
  const RIICHI = { wait: 0.35, lift: 0.3, raise: 0.5, hold: 1.05, slam: 0.13 };
  const cinema = createCinema({ THREE, world, container });
  let cinemaOn = true;
  let selfShown = false; // the player's own character made whole for their riichi
  const sameHand = (a, b) => a.round === b.round && a.kyokuNum === b.kyokuNum && a.honba === b.honba;
  // the view before this one (null: the first, a reload or joining a
  // table: nothing it shows is new)
  let seenBefore = null;
  // the riichi tile that has just been discarded, if it gets the cinematic
  // (only the dramatic ones, #110: shared/drama.js): { abs, r, key, drama }.
  // Read from the pond, not the events: my own riichi shows (predicted)
  // before the server's answer brings its event.
  function newRiichi(v, rel) {
    for (const [abs, p] of v.players.entries()) {
      const d = p.discards[p.discards.length - 1];
      if (!d || !d.riichi || d.called) continue;
      const key = `t${d.tile}`;
      const o = objects.get(key);
      // (a glass tile seen in the hand is already on the table: it is the one that goes)
      if (o && !o.flags.hand) continue;
      const drama = riichiDramaInView(v, abs);
      return drama ? { abs, r: rel(abs), key, drama } : null;
    }
    return null;
  }
  // in the declarer's own frame, as place() but a point
  const seatP = (r) => (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(qSeat[r]);
  const toSeat = (r, w) => w.clone().applyQuaternion(qSeat[r].clone().invert());
  // where a seated character holds a tile up: over the right shoulder,
  // almost at arm's length, a little towards the table. Without one (or
  // for the player's own, not yet loaded: as a rival would) a fixed point.
  function raisePoint(r) {
    const own = characters.body(r);
    const any = own ? { b: own, r } : [1, 2, 3].map((x) => ({ b: characters.body(x), r: x })).find((x) => x.b);
    if (!any) return seatP(r)(2.5, 4.5, 10.5);
    const s = toSeat(any.r, any.b.shoulder);
    return seatP(r)(s.x, s.y + any.b.arm * 0.88, s.z - any.b.arm * 0.22);
  }
  function startRiichi(v, { abs, r, key, drama }) {
    const o = objects.get(key);
    if (!o || !o.path) return;
    const P = seatP(r);
    const to = o.target;
    // my own tile comes from my (unseen) hand row, not from under the screen
    const from = r === 0 ? place(0, 2.5, H / 2, fzo(95), 'stand') : { p: o.obj.position.clone(), q: o.obj.quaternion.clone() };
    o.obj.position.copy(from.p);
    o.obj.quaternion.copy(from.q);
    const raise = raisePoint(r);
    // standing, turned round so its face is to the middle of the table (a
    // standing tile of place() faces its owner), tipped a little forward,
    // down to the low camera
    const shown = qSeat[r].clone().multiply(new THREE.Quaternion().setFromAxisAngle(Y_AXIS, Math.PI))
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.3));
    const lift = from.p.clone().add(P(0, 2.2, -1.2));
    const above = to.p.clone().add(new THREE.Vector3(0, 1.6, 0));
    // a path measured in seconds (speed 1): up, up high, held, down hard
    const R = RIICHI;
    const pts = [from.p.clone(), lift, raise.clone(), raise.clone(), above, to.p.clone()];
    const secs = [0, R.lift, R.raise, R.hold, R.slam * 0.75, R.slam * 0.25];
    const lens = secs.reduce((acc, t, i) => acc.concat(i ? acc[i - 1] + t : 0), []);
    const total = lens[lens.length - 1];
    o.path = { pts, lens, total, speed: 1, qk: [{ s: 0, q: from.q.clone() }, { s: lens[2], q: shown }, { s: lens[3], q: shown }, { s: total, q: to.q.clone() }] };
    o.dist = 0;
    const waitMs = Math.max(o.wait || 0, R.wait * 1000);
    o.wait = waitMs;
    o.obj.visible = false; // until it sets off
    // whatever comes next (its stick, the next discard) waits for the slam
    laneEnd = Math.max(laneEnd, performance.now() + waitMs + total * 1000);
    const carry = () => characters.play(r, 'riichi', o.obj, Math.max(0, o.wait), (o.path ? o.path.total - o.dist : 0) * 1000);
    // the player's own character is only a forearm: whole for the occasion
    if (r === 0 && characters.visible() && !characters.wholeSelf()) {
      selfShown = true;
      characters.setWholeSelf(true).then(() => { if (selfShown) carry(); });
    } else carry();
    const t0 = waitMs / 1000;
    const times = { held: t0 + R.lift + R.raise, slam: t0 + R.lift + R.raise + R.hold };
    times.land = times.slam + R.slam;
    // somebody to watch it: across the table first
    const watcherRel = [2, 1, 3].map((k) => (r + k) % 4).find((x) => x !== 0 && characters.body(x));
    const p = v.players[abs];
    cinema.riichi({
      P,
      obj: o.obj,
      raise,
      landing: to.p.clone(),
      times,
      // (the player's own character may still be loading: the same build as a rival's)
      body: characters.body(r) || (r === 0 && characters.visible() && characters.body(watcherRel)) || null,
      getHead: () => {
        const b = characters.body(r);
        if (b) return b.head;
        // (the player's own character still loading: where a head would be)
        return P(0, raise.y - (characters.body(watcherRel) || { arm: 6 }).arm * 0.9, toSeat(r, raise).z + 2);
      },
      watcher: watcherRel !== undefined ? characters.body(watcherRel) : null,
      getWatcherHead: () => characters.body(watcherRel).head,
      name: p.name,
      drama,
      character: characters.visible() ? p.character || (fallbackCast && fallbackCast[r]) : null,
      onStop: () => {
        if (!selfShown) return;
        selfShown = false;
        characters.setWholeSelf(broadcast);
      },
    });
  }

  // ------------------------------------------------ blood drawing cinematic
  // (#112, cinema.js) In a blood duel, when a hand's payment draws my blood:
  // once the sticks are paid, before the score sheet, the camera goes from
  // my face along the tube to my machine, and my tank fills on camera.
  // bloodSeen: the cc lost by each seat in the last view of the hand before
  // its result ({ key, lost }), to know what the payment took.
  let bloodSeen = null;
  // the result just started (win set up): does it draw my blood? Then my
  // tank waits for the cinematic
  function armBlood(v, rel) {
    const b = v.blood;
    if (!b || !cinemaOn || !bloodSeen || bloodSeen.key !== win.key || !bled(bloodSeen.lost, b.lost).includes(v.seat)) return;
    // who took it: the rival duelist (by teams), the winner, or one in tenpai
    const res = v.result;
    const rival = b.duelists.length === 2 ? b.duelists.find((x) => x !== v.seat) : undefined;
    const taker = rival !== undefined ? rival
      : res.type === 'agari' ? res.wins[0].seat
      : (res.tenpai || []).find((x) => x !== v.seat);
    win.blood = { from: bloodSeen.lost[v.seat], to: b.lost[v.seat], dead: b.dead.includes(v.seat), taker: taker === undefined ? null : rel(taker), name: v.players[v.seat].name, character: v.players[v.seat].character };
    machines.hold(0);
  }
  function startBlood() {
    const w = win;
    const d = w.blood;
    w.phase = 'blood';
    // my own character is only a forearm: whole for the occasion
    if (characters.visible() && !characters.wholeSelf()) {
      selfShown = true;
      characters.setWholeSelf(true);
    }
    const other = [d.taker, 2, 1, 3].find((x) => x !== null && x !== 0 && characters.body(x));
    // (my own character may still be loading: where a head would be, as a rival's)
    const guessHead = () => {
      const b = characters.body(other);
      const at = toSeat(other, b.head);
      return seatP(0)(0, at.y, at.z);
    };
    const total = d.to;
    const note = d.dead ? 'Te desangraste'
      : total >= COIN_FROM ? `${total.toLocaleString('es')} cc · zona de la moneda`
      : `${total.toLocaleString('es')} de ${BLOOD_LIMIT.toLocaleString('es')} cc`;
    cinema.blood({
      parts: machines.parts(0),
      body: characters.body(0) || (other !== undefined ? characters.body(other) : null),
      getHead: () => (characters.body(0) || { head: guessHead() }).head,
      watcher: d.taker !== null ? characters.body(d.taker) : null,
      getWatcherHead: () => characters.body(d.taker).head,
      name: d.name,
      character: characters.visible() ? d.character || (fallbackCast && fallbackCast[0]) : null,
      lost: d.to - d.from,
      total,
      note,
      onPour: (secs) => machines.pour(0, secs),
      onStop: () => {
        machines.release(0);
        if (selfShown) {
          selfShown = false;
          characters.setWholeSelf(broadcast);
        }
        if (win === w && w.phase === 'blood') finishWin();
      },
    });
  }

  // every player's character in its seat, as the view names them
  function seatCharacters(v) {
    const cast = [null, null, null, null];
    v.players.forEach((p, abs) => {
      const r = (abs - v.seat + 4) % 4;
      cast[r] = p.character || (fallbackCast && fallbackCast[r]) || null;
    });
    // (not even downloaded unless they are shown)
    if (characters.visible()) characters.setCast(cast);
  }

  // ------------------------------------------------------------ callouts
  const anchors = [0, 1, 2, 3].map((r) => new THREE.Vector3(0, 2.2, fz(76)).applyQuaternion(qSeat[r]));
  let calloutEls = [];
  let relOf = () => 0;
  function placeCallouts() {
    if (!calloutEls.length) return;
    const rect = renderer.domElement.getBoundingClientRect();
    for (const el of calloutEls) {
      const p = anchors[relOf(Number(el.dataset.seat))].clone().project(camera);
      el.style.left = `${((p.x + 1) / 2) * rect.width}px`;
      el.style.top = `${((1 - p.y) / 2) * rect.height}px`;
    }
  }


  // ------------------------------------------------------------ hand intro
  // At the start of every hand the server pauses the clocks (view.intro) and
  // the table plays: 1) shuffle face down, 2) build the walls a little outward
  // and push them into place, 3) throw the dice into the middle and then
  // set them together at the dealer's right, 4) deal in blocks of four
  // (4-4-4 then 1, plus the dealer's draw) and flip the dora indicator. It
  // uses its own temporary tiles that end exactly where the normal view puts
  // them, so the hand-over is seamless. Tiles never pass through each other:
  // the shuffle is a small collision simulation (shuffle.js), and every move
  // over other tiles lifts first, travels high enough to clear them and only
  // then comes down.
  // fractions of the intro (8 s): 3.1 s of shuffling; then every player lays
  // out two flat rows (build), pushes them in (push) and lifts the near row
  // onto the far one (stack)
  const PHASES = { shuffle: [0, 0.3875], build: [0.3875, 0.515], push: [0.515, 0.555], stack: [0.555, 0.6063], dice: [0.6063, 0.7988], deal: [0.7988, 0.9738], flip: [0.9563, 1] };
  // within the dice phase: the throw, a moment lying where they fell, then
  // they are picked up and set together at the dealer's right
  const DICE = TUNING.dice;
  const span = (p, [a, b]) => (p - a) / (b - a);
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  // The tiles are stirred all over the table first (start: the heap they
  // start from; open: the table's edge they bounce off), then the pile is
  // pushed together (and squared up) inside the line where the walls get
  // built.
  const PILE = { start: 10.5, open: 14.8, closed: 10.8, squeeze: [0.3, 0.3875] };
  const PRE_OUT = 1.2; // the rows are laid out this far outside their final place (still on the felt)
  // The automatic table builds the walls itself: instead of the shuffle and
  // the building, every wall rises out of its lift, the dealer's first and
  // the others just after (fractions of the intro, as PHASES; done before
  // the dice), from deep enough to be out of sight.
  const RISE = { from: 0.19, to: 0.43, step: 0.04, depth: 2 * D + 0.3 };
  // Before that, its console rises (up, then down again from down[0]) and
  // the tiles of the hand that ended are pushed into the opening round it,
  // the nearest first, each in a fraction each of the intro, all by to.
  const SWEEP = { up: 0.03, to: 0.17, each: 0.075, down: [0.17, 0.21] };
  function consoleLift(p) {
    if (p < SWEEP.up) return ease(p / SWEEP.up);
    if (p < SWEEP.down[0]) return 1;
    return 1 - ease(span(p, SWEEP.down));
  }
  // a tile laid down flat, face down if it was standing
  const FACE_N = new THREE.Vector3(0, 0, 1);
  const DOWN = new THREE.Vector3(0, -1, 0);
  function flatOf(q) {
    const n = FACE_N.clone().applyQuaternion(q);
    if (Math.abs(n.y) > 0.7) return q.clone();
    return new THREE.Quaternion().setFromUnitVectors(n, DOWN).multiply(q);
  }
  // the dice are in the console's dome (the automatic table, but Washizu's hole)
  const inDome = (v) => venue === 'auto' && !isWashizu(v);
  const ROW_GAP = H + 0.1; // the near row lies this far nearer its player than the far one
  const buildStart = (t) => PHASES.build[0] + t.order * 0.09;
  let intro = null;
  let introKey = '';
  let introListener = () => {};

  const pipTexture = (n) => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#fbfdff';
    g.fillRect(0, 0, 128, 128);
    const spots = { 1: [[64, 64]], 2: [[34, 34], [94, 94]], 3: [[30, 30], [64, 64], [98, 98]], 4: [[34, 34], [94, 34], [34, 94], [94, 94]], 5: [[32, 32], [96, 32], [64, 64], [32, 96], [96, 96]], 6: [[34, 28], [94, 28], [34, 64], [94, 64], [34, 100], [94, 100]] }[n];
    for (const [x, y] of spots) {
      g.fillStyle = n === 1 ? '#e0242f' : '#14365a';
      g.beginPath();
      g.arc(x, y, n === 1 ? 20 : 12, 0, Math.PI * 2);
      g.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z (opposite faces add up to 7)
  const DIE_FACES = [3, 4, 1, 6, 2, 5];
  const DIE_NORMALS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((n) => new THREE.Vector3(...n));
  const dieMats = DIE_FACES.map((n) => new THREE.MeshPhysicalMaterial({ map: pipTexture(n), roughness: 0.4, clearcoat: 0.3 }));
  const DIE = 0.45;
  const dieGeo = new RoundedBoxGeometry(DIE, DIE, DIE, 3, 0.07);

  // Where the dice come to rest, in the dealer's frame: together on the felt
  // at the dealer's right, clear of every pond, where they stay for the whole
  // hand to show who deals. The turn is fixed per hand so the thrown dice and the
  // resting ones match.
  // The automatic table: under the dome in the middle of its console.
  function diceRest(v, i) {
    const dealerRel = (v.dealer - v.seat + 4) % 4;
    // side by side and squared with each other (a quarter turn keeps them so)
    const local = inDome(v)
      ? new THREE.Vector3((i ? 1 : -1) * (DIE / 2 + 0.025), PANEL.height + DIE / 2, 0)
      : new THREE.Vector3(5 + (i ? 1 : -1) * (DIE / 2 + 0.02), DIE / 2, 4.6);
    const up = DIE_NORMALS[DIE_FACES.indexOf(v.wall.dice[i])];
    const yaw = (((v.round * 7 + v.kyokuNum * 13 + v.honba * 5 + i * 3) % 4) * Math.PI) / 2;
    const q = qSeat[dealerRel].clone()
      .multiply(new THREE.Quaternion().setFromAxisAngle(Y_AXIS, yaw))
      .multiply(new THREE.Quaternion().setFromUnitVectors(up, Y_AXIS));
    return { p: local.applyQuaternion(qSeat[dealerRel]), q };
  }
  // Honba counters: one 100 stick per honba, which the dealer takes from
  // their tray and lays on the felt at their right, just past the dice,
  // side by side and lying across in front of them (the dealer sees them
  // level, like a riichi stick), each row centred on the dice. They stay
  // out while the hand's dice do (the same key). The row stops short of the
  // first tiles of the next player's pond (which reach z = 3.39), so the
  // sticks never slip under them.
  const honbaOnTable = (v) => (v.wall && v.phase !== 'end' ? v.honba : 0);
  function honbaRest(v, k) {
    const dealerRel = (v.dealer - v.seat + 4) % 4;
    const row = Math.floor(k / 5); // five to a row, a second row on top
    const inRow = Math.min(5, honbaOnTable(v) - row * 5);
    const local = new THREE.Vector3(7.25, 0.05 + row * 0.1, 4.6 + ((k % 5) - (inRow - 1) / 2) * 0.46 + row * 0.23);
    return { p: local.applyQuaternion(qSeat[dealerRel]), q: qSeat[dealerRel].clone() };
  }
  // Riichi deposits left from earlier hands (kyoutaku that nobody has won
  // yet): their 1000 sticks wait in the middle of the table, side by side
  // and squared with my edge, three to a row and further rows on top, until
  // the next win takes them. This hand's riichi sticks stay in front of
  // their players and are not counted here. The automatic table has its
  // console in the middle: there they wait at the dealer's right, where
  // the dice would be, just short of the honba sticks.
  let deposits = { key: '', meshes: [] };
  function syncDeposits(v) {
    // a win takes the deposits: they stay on the table until it does (#98)
    if (isAgari(v) && deposits.meshes.length && deposits.key.startsWith(`${resultKey(v)}:`)) return;
    const n = carriedDeposits(v);
    const key = n ? `${resultKey(v)}:${n}:${v.seat}:${isWashizu(v)}:${inDome(v)}` : '';
    if (key === deposits.key) return;
    for (const m of deposits.meshes) scene.remove(m);
    deposits = { key, meshes: [] };
    for (let k = 0; k < n; k++) {
      const row = Math.floor(k / 3);
      const m = new THREE.Mesh(stickGeo, stickMats[1000]);
      m.castShadow = true;
      // a slightly untidy pile: each row a little turned and shifted
      // (Washizu: on the far side of the hole)
      m.position.set((row % 2 ? 0.12 : -0.08) * (row ? 1 : 0), 0.05 + row * 0.1, ((k % 3) - 1) * 0.46 + (row ? 0.23 : 0) - (isWashizu(v) ? 2 : 0));
      m.rotation.y = (row % 2 ? -0.05 : 0.04) * (row ? 1 : 0.5);
      if (inDome(v)) {
        const dealerRel = (v.dealer - v.seat + 4) % 4;
        m.position.x += 4.6;
        m.position.z += 4.6;
        m.position.applyQuaternion(qSeat[dealerRel]);
        m.quaternion.premultiply(qSeat[dealerRel]);
      }
      scene.add(m);
      deposits.meshes.push(m);
    }
  }
  let restDice = { key: '', meshes: [] };
  let introFlipped = null; // dora indicator the intro turned face up
  function syncRestDice(v) {
    const key = v.wall && v.phase !== 'end' ? `${resultKey(v)}:${v.wall.dice.join('')}:${v.seat}:${inDome(v)}` : '';
    if (key === restDice.key) return;
    for (const m of restDice.meshes) scene.remove(m);
    restDice = { key, meshes: [] };
    if (!key) return;
    for (let k = 0; k < honbaOnTable(v); k++) {
      const m = new THREE.Mesh(stickGeo, stickMats[100]);
      m.castShadow = true;
      const rest = honbaRest(v, k);
      m.position.copy(rest.p);
      m.quaternion.copy(rest.q);
      scene.add(m);
      restDice.meshes.push(m);
    }
    restDice.meshes.push(...v.wall.dice.map((_, i) => {
      const m = new THREE.Mesh(dieGeo, dieMats);
      m.castShadow = true;
      const rest = diceRest(v, i);
      m.position.copy(rest.p);
      m.quaternion.copy(rest.q);
      scene.add(m);
      return m;
    }));
  }

  // ------------------------------------------------------------ tricks
  // Modo garito (gestures.js): a trick played by anybody leaves its
  // gesture on the table, for the others to catch. Played once per event;
  // a view seen for the first time (joining, reloading) plays none.
  let cheatSeen = null;
  function noticeCheats(v) {
    const top = Math.max(0, ...v.events.map((e) => e.id));
    // a new game counts its events from the start again
    if (cheatSeen === null || top < cheatSeen) {
      cheatSeen = top;
      return;
    }
    for (const e of v.events) if (e.type === 'cheat' && e.id > cheatSeen && GESTURE_SECS[e.kind]) playCheat(e);
    cheatSeen = Math.max(cheatSeen, top);
  }
  // the tiles of a seat's row of the live wall, in draw order
  function wallRow(v, seat) {
    if (!v.wall || isWashizu(v)) return [];
    const out = [];
    for (let slot = v.wall.liveTaken; slot < 122; slot++) {
      const o = objects.get(`w${slot}`);
      if (o && slotSeat(v.wall.breakStack, slot) === seat) out.push({ key: `w${slot}`, o, slot });
    }
    return out;
  }
  const tiltQ = new THREE.Quaternion();
  // A tile moved by a gesture: m(u) gives { along, out, lift, tilt } in
  // world units (along its row, towards its owner, up) and radians.
  function tileItem(key, o, along, out, m) {
    return {
      idle: () => !o.path && objects.get(key) === o,
      apply(u) {
        const d = m(u);
        o.obj.position.copy(o.target.p).addScaledVector(along, d.along || 0).addScaledVector(out, d.out || 0);
        o.obj.position.y += d.lift || 0;
        o.obj.quaternion.copy(o.target.q);
        if (d.tilt) o.obj.quaternion.premultiply(tiltQ.setFromAxisAngle(along, d.tilt));
      },
      rest() {
        o.obj.position.copy(o.target.p);
        o.obj.quaternion.copy(o.target.q);
      },
    };
  }
  function playCheat(e) {
    const secs = GESTURE_SECS[e.kind];
    // the loaded dice show once the deal is over
    const left = intro ? Math.max(0, intro.total - (performance.now() - intro.t0)) / 1000 : 0;
    gestures.play({
      dur: secs,
      delay: e.kind === 'tsumikomi' ? left + 0.5 : 0,
      build: () => {
        const v = lastView && lastView[0];
        if (!v) return [];
        const r = (e.seat - v.seat + 4) % 4;
        const along = new THREE.Vector3(1, 0, 0).applyQuaternion(qSeat[r]);
        const out = new THREE.Vector3(0, 0, 1).applyQuaternion(qSeat[r]);
        const row = wallRow(v, e.seat);
        const n = row.length;
        const items = [];
        if (e.kind === 'oruga') {
          row.forEach(({ key, o, slot }, i) => {
            if (slot === e.slot) items.push(tileItem(key, o, along, out, (u) => ({ ...orugaTile(u), along: orugaRow(u, i, n).along })));
            else items.push(tileItem(key, o, along, out, (u) => orugaRow(u, i, n)));
          });
          const pulled = row.find((x) => x.slot === e.slot) || row[row.length - 1];
          if (pulled) characters.play(r, 'draw', pulled.o.obj, 120, secs * 500);
        } else if (e.kind === 'tsubame') {
          row.forEach(({ key, o }, i) => items.push(tileItem(key, o, along, out, (u) => tsubameWall(u, i, n))));
          for (const [key, o] of objects) {
            if (key.startsWith(`h${e.seat}:`)) items.push(tileItem(key, o, along, out, tsubameHand));
          }
          if (n) characters.play(r, 'draw', row[Math.floor(n / 2)].o.obj, 80, secs * 600);
        } else {
          row.forEach(({ key, o, slot }) => items.push(tileItem(key, o, along, out, (u) => tsumikomiStack(u, slot >> 1))));
          if (n) characters.play(r, 'draw', row[0].o.obj, 120, secs * 400);
          // the second die jumps and turns over in place
          const die = restDice.meshes[restDice.meshes.length - 1];
          if (die && v.wall) {
            const p0 = die.position.clone();
            const q0 = die.quaternion.clone();
            items.push({
              idle: () => restDice.meshes.includes(die),
              apply(u) {
                const d = loadedDie(u);
                die.position.copy(p0);
                die.position.y += d.lift * (inDome(v) ? 0.25 : 1);
                die.quaternion.copy(q0).premultiply(tiltQ.setFromAxisAngle(along, d.turn * Math.PI * 2));
              },
              rest() {
                die.position.copy(p0);
                die.quaternion.copy(q0);
              },
            });
          }
        }
        return items;
      },
    });
  }

  function startIntro(v, ui) {
    closePoints();
    clearWin();
    const rel = (abs) => (abs - v.seat + 4) % 4;
    const total = v.intro.total;
    // the automatic table: the walls rise (Washizu has none: the hole as always)
    const rising = inDome(v);
    // ... and the tiles of the previous hand go down the opening round its
    // console, unless the intro is already past that
    let sweep = [];
    if (rising && total - v.intro.left < SWEEP.to * total) {
      for (const [key, o] of objects) {
        if (!o.obj.visible) continue;
        objects.delete(key);
        if (o.blob) {
          scene.remove(o.blob);
          o.blob.material.dispose();
        }
        sweep.push(o.obj);
      }
      const far = (o) => Math.hypot(o.position.x, o.position.z);
      sweep.sort((a, b) => far(a) - far(b));
      sweep = sweep.map((obj, i, all) => ({
        obj, p0: obj.position.clone(), q0: obj.quaternion.clone(), flat: flatOf(obj.quaternion),
        t0: (i / all.length) * (SWEEP.to - SWEEP.each),
      }));
    }
    // the dice in the dome stay as they were until the dealer rolls
    const domeBefore = rising ? restDice.meshes.filter((m) => m.geometry === dieGeo && Math.hypot(m.position.x, m.position.z) < PANEL.dome).map((m) => ({ p: m.position.clone(), q: m.quaternion.clone() })) : [];
    // drop what is on the table from the previous hand
    dropObjects();
    if (v.wall && v.wall.lastDraw) ui.lastDraw3d = v.wall.lastDraw.n;
    const rnd = (a, b) => a + Math.random() * (b - a);
    const pile = createShuffle({ count: 136, hw: W / 2, hh: H / 2, ring: [0, 40], start: PILE.start, square: PILE.open, panel: 0 });
    syncRestDice({ ...v, wall: null });
    syncDeposits({ ...v, phase: 'end' });
    introFlipped = v.dora[0];
    // the previous hand's riichi sticks were paid out
    for (const st of sticks.values()) scene.remove(st.mesh);
    sticks.clear();
    const tiles = [];
    // Washizu: the tiles go into the hole instead of building walls (three
    // of every four of them glass), and the deal comes up out of it
    const washizu = isWashizu(v);
    hole.visible = washizu;
    for (let slot = 0; slot < 136; slot++) {
      const isDora = slot === deadSlot(4);
      const obj = isDora ? makeTile(v.dora[0]) : makeTile(null, washizu && slot % 4 !== 0);
      scene.add(obj);
      const final = washizu ? holePose() : slotPose(v, slot, rel);
      const stack = (v.wall.breakStack + (slot >> 1)) % (4 * STACKS);
      const ownerRel = rel((4 - Math.floor(stack / STACKS)) % 4);
      const out = new THREE.Vector3(0, 0, 1).applyQuaternion(qSeat[ownerRel]);
      const top = (slot & 1) === 0;
      // two flat rows: the bottom tiles of the wall in the far row, the top
      // ones in the near row (towards the player), later lifted onto them
      const row = final.p.clone().setY(D / 2).addScaledVector(out, top ? ROW_GAP : 0);
      const lift = (ownerRel - rel(v.dealer) + 4) % 4;
      tiles.push({
        obj,
        slot,
        isDora,
        top,
        rise: [RISE.from + lift * RISE.step, RISE.to + lift * RISE.step],
        sim: pile.tiles[slot],
        pre: { p: row.clone().addScaledVector(out, PRE_OUT), q: final.q },
        row: { p: row, q: final.q },
        final,
        // build order: the rows fill stack by stack from their left end
        order: (STACKS - 1 - (stack % STACKS)) / STACKS,
      });
    }
    // deal schedule: blocks of 4 (two stacks) three times round, then singles, then the dealer's draw
    const deal = [];
    const handTarget = (abs, i) => {
      const r = rel(abs);
      if (r === 0) return { p: place(0, (i - 6.5) * 0.9, 6, fzo(112), 'stand').p, q: place(0, 0, 0, 0, 'stand').q, mine: true };
      return place(r, rowX(12, i) + (i === 13 ? 0.35 : 0), H / 2, fzo(95), 'stand');
    };
    let slot = 0;
    const order = [0, 1, 2, 3].map((i) => (v.dealer + i) % 4);
    for (let round = 0; round < 3; round++) {
      for (const abs of order) {
        deal.push({ slots: [slot, slot + 1, slot + 2, slot + 3], abs, first: round * 4 });
        slot += 4;
      }
    }
    for (const abs of order) deal.push({ slots: [slot++], abs, first: 12 });
    deal.push({ slots: [slot++], abs: v.dealer, first: 13 });
    deal.forEach((d, n) => {
      d.t0 = PHASES.deal[0] + (n / deal.length) * (PHASES.deal[1] - PHASES.deal[0] - 0.02);
      d.slots.forEach((sl, k) => {
        const t = tiles[sl];
        // consecutive blocks are in the air together: each flies at its own height
        t.deal = { t0: d.t0, dur: 0.06, lift: 2.2 + (n % 3) * 0.7, to: handTarget(d.abs, d.first + k), mine: rel(d.abs) === 0 };
      });
    });
    // dice: the dealer throws them into the middle of the table, a
    // different way every hand, and they land showing the real roll at any
    // angle; then they are lifted and set side by side at the dealer's right
    const dealerRel = rel(v.dealer);
    const toWorld = (vec) => vec.applyQuaternion(qSeat[dealerRel]);
    const from0 = new THREE.Vector3(rnd(-1.5, 3.5), 3.2, 8.4); // over the dealer's wall
    const aim = new THREE.Vector3(rnd(-2.2, 2.2), 0, rnd(-2, 1.5));
    const dir = aim.clone().sub(from0).setY(0).normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    // (the automatic table: the dealer presses the button and they hop
    // and spin in the dome)
    const domeSeed = Math.random();
    const dice = v.wall.dice.map((value, i) => {
      const m = new THREE.Mesh(dieGeo, dieMats);
      m.castShadow = true;
      scene.add(m);
      const rest = diceRest(v, i);
      if (rising) {
        const any = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, Math.floor(rnd(0, 4)) * Math.PI / 2)
          .multiply(new THREE.Quaternion().setFromUnitVectors(DIE_NORMALS[Math.floor(rnd(0, 6))], Y_AXIS));
        return {
          m, rest, dome: true,
          before: domeBefore[i] || { p: rest.p.clone(), q: any },
          seed: domeSeed + i * 0.04,
          axis: new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(),
        };
      }
      const from = toWorld(from0.clone().addScaledVector(side, i ? 0.3 : -0.3));
      const land = toWorld(aim.clone()
        .addScaledVector(side, (i ? 0.55 : -0.55) + rnd(-0.2, 0.2))
        .addScaledVector(dir, rnd(-0.7, 0.7))
        .setY(DIE / 2));
      const up = DIE_NORMALS[DIE_FACES.indexOf(value)];
      const landQ = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, rnd(0, Math.PI * 2))
        .multiply(new THREE.Quaternion().setFromUnitVectors(up, Y_AXIS));
      return {
        m, from, land, landQ,
        gather: makePath({ p: land, q: landQ }, rest, { hy: DIE / 2 + 1.4, turnAll: true }),
        axis: new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize(),
        turns: rnd(4, 7),
      };
    });
    world.forceView('overview');
    intro = { t0: performance.now() - (total - v.intro.left), total, tiles, dice, pile, myDealt: -1, v, ui, washizu, rising, sweep, pressed: false };
    hand.layout(v, ui, 0);
    introListener({ active: true, myTiles: 0 });
  }

  function stepIntro(dt) {
    if (!intro) return;
    const p = Math.min(1, (performance.now() - intro.t0) / intro.total);
    const tmpQ = new THREE.Quaternion();
    let myTiles = 0;
    // the automatic table: the console up, the last hand's tiles down the opening
    const lifted = intro.rising ? consoleLift(p) : 0;
    machine.lift(lifted);
    for (const sw of intro.sweep) {
      const at = sweepPose(sw.p0.x, sw.p0.y, sw.p0.z, (p - sw.t0) / SWEEP.each, { thick: D });
      sw.obj.position.set(at.x, at.y, at.z);
      sw.obj.quaternion.slerpQuaternions(sw.q0, sw.flat, at.flat);
      sw.obj.visible = !at.gone;
    }
    if (intro.sweep.length && p >= SWEEP.to) dropSweep();
    if (p < PHASES.push[0] && !intro.rising) {
      const q = clamp01(span(p, PILE.squeeze));
      intro.pile.setArea({ square: PILE.open - q * (PILE.open - PILE.closed) });
      for (const t of intro.tiles) t.sim.active = p < buildStart(t);
      // the swirl slows down and squares the pile up before the walls are built
      intro.pile.step(dt || 1 / 60, 1 - q * 0.75, q);
    }
    for (const t of intro.tiles) {
      const o = t.obj;
      if (t.deal && p >= t.deal.t0) {
        // dealing: up clear of the walls, across, down at the hand
        const u = clamp01((p - t.deal.t0) / t.deal.dur);
        t.deal.path ||= makePath(t.final, t.deal.to, { hy: t.deal.lift });
        poseAt(t.deal.path, u * t.deal.path.total, o);
        o.visible = !(t.deal.mine && u >= 1);
        if (t.deal.mine && u >= 1) myTiles++;
        continue;
      }
      if (p < buildStart(t) && !intro.rising) {
        // shuffling: lying face down where the simulation put it
        o.position.set(t.sim.x, D / 2, t.sim.z);
        o.quaternion.copy(qLocal.down).premultiply(tmpQ.setFromAxisAngle(Y_AXIS, t.sim.yaw));
        continue;
      }
      if (intro.rising) {
        // up out of the lift, then (dora) turning face up
        o.position.copy(t.final.p);
        o.position.y -= RISE.depth * (1 - ease(span(p, t.rise)));
        o.quaternion.copy(t.final.q);
        if (t.isDora && p > PHASES.flip[0]) {
          t.flip ||= makePath(t.final, { p: t.final.p.clone().setY(D * 1.5), q: t.final.q.clone().multiply(tmpQ.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI)) });
          poseAt(t.flip, clamp01(span(p, PHASES.flip)) * t.flip.total, o);
        }
        continue;
      }
      if (intro.washizu) {
        // into the hole: over the pile, then straight down through the felt
        t.build ||= makePath({ p: o.position.clone(), q: o.quaternion.clone() }, t.final, { hy: Math.max(o.position.y, 0) + 1.2 });
        poseAt(t.build, clamp01((p - buildStart(t)) / 0.06) * t.build.total, o);
        // the dora indicator comes back up and lies face up by the hole
        if (t.isDora && p > PHASES.flip[0]) {
          t.flip ||= makePath(t.final, doraPose(0));
          poseAt(t.flip, clamp01(span(p, PHASES.flip)) * t.flip.total, o);
        }
        continue;
      }
      if (p < PHASES.push[0]) {
        // building: out of the pile (over its other tiles) into a line a
        // little outside its final place
        t.build ||= makePath({ p: o.position.clone(), q: o.quaternion.clone() }, t.pre, { hy: Math.max(o.position.y, t.pre.p.y) + 0.8 });
        poseAt(t.build, clamp01((p - buildStart(t)) / 0.035) * t.build.total, o);
        continue;
      }
      if (p < PHASES.stack[0]) {
        // pushing the two rows in together
        o.position.lerpVectors(t.pre.p, t.row.p, clamp01(span(p, PHASES.push)));
        o.quaternion.copy(t.pre.q);
        continue;
      }
      if (t.top && p < PHASES.stack[1]) {
        // the near row is lifted, carried over and set on the far one
        t.stack ||= makePath(t.row, t.final, { hy: D * 2 + 0.25 });
        poseAt(t.stack, clamp01(span(p, PHASES.stack)) * t.stack.total, o);
        continue;
      }
      // in place, then (dora) turning face up
      o.position.copy(t.final.p);
      o.quaternion.copy(t.final.q);
      if (t.isDora && p > PHASES.flip[0]) {
        t.flip ||= makePath(t.final, { p: t.final.p.clone().setY(D * 1.5), q: t.final.q.clone().multiply(tmpQ.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI)) });
        poseAt(t.flip, clamp01(span(p, PHASES.flip)) * t.flip.total, o);
      }
    }
    const diceU = clamp01(span(p, PHASES.dice));
    if (intro.rising && !intro.pressed && p >= PHASES.dice[0]) {
      intro.pressed = true;
      machine.press((intro.v.dealer - intro.v.seat + 4) % 4);
    }
    for (const d of intro.dice) {
      if (d.dome) {
        // in the dome: as they were (going up with the console), then the
        // roll, then still
        if (p < PHASES.dice[0]) {
          d.m.position.copy(d.before.p);
          d.m.position.y += lifted * PANEL.lift;
          d.m.quaternion.copy(d.before.q);
        } else {
          const h = domeHop(diceU / DICE.landed, d.seed, { reach: 0.12, hop: 0.2, turns: 4 });
          d.m.position.copy(d.rest.p);
          d.m.position.x += h.dx;
          d.m.position.y += h.dy;
          d.m.position.z += h.dz;
          d.m.quaternion.copy(d.rest.q).multiply(tmpQ.setFromAxisAngle(d.axis, h.spin * Math.PI * 2));
        }
        d.m.visible = true;
        continue;
      }
      d.m.visible = p >= PHASES.dice[0];
      if (diceU < DICE.landed) {
        // the throw: sliding to a stop with three bounces, each lower, and
        // a roll that dies out on the real face
        const u = diceU / DICE.landed;
        d.m.position.lerpVectors(d.from, d.land, 1 - (1 - u) ** 2);
        d.m.position.y = d.land.y + Math.abs(Math.sin(u * Math.PI * 3)) * (1 - u) ** 1.5 * 1.6 + (1 - u) * (d.from.y - d.land.y) * 0.35;
        d.m.quaternion.copy(d.landQ).multiply(tmpQ.setFromAxisAngle(d.axis, (1 - u) ** 2 * d.turns * Math.PI * 2));
      } else {
        // picked up and set in place at the usual steady speed
        const at = PHASES.dice[0] + DICE.pickUp * (PHASES.dice[1] - PHASES.dice[0]);
        const secs = Math.max(0, p - at) * intro.total / 1000;
        poseAt(d.gather, secs * M.speed, d.m);
      }
    }
    if (myTiles !== intro.myDealt) {
      intro.myDealt = myTiles;
      hand.layout(...(intro.pending || [intro.v, intro.ui]), myTiles);
      introListener({ active: true, myTiles });
    }
    if (p >= 1) endIntro();
  }

  function dropSweep() {
    for (const sw of intro.sweep) {
      scene.remove(sw.obj);
      kit.dispose(sw.obj);
    }
    intro.sweep = [];
  }
  function endIntro() {
    dropSweep();
    machine.lift(0);
    for (const t of intro.tiles) {
      scene.remove(t.obj);
      kit.dispose(t.obj);
    }
    for (const d of intro.dice) scene.remove(d.m);
    const pending = intro.pending;
    intro = null;
    world.forceView(null);
    introListener({ active: false });
    if (pending) update(...pending);
  }
  world.onTick(stepIntro);

  // Mouse over the top half of the screen (or a touch there) shows the whole
  // table; the bottom half (or a touch there) goes back to the player view.
  // With byKey on, the pointer leaves the camera alone and toggleView()
  // (a key, see main.js) switches it.
  let byKey = false;
  let viewMode = 'player';
  const setMode = (m) => {
    viewMode = m;
    world.setView(m);
  };
  const pickView = (y) => {
    // carrying a tile up to discard it does not move the camera
    if (!byKey && !hand.dragging()) setMode(y < window.innerHeight * 0.5 ? 'overview' : 'player');
  };
  window.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') pickView(e.clientY); }, { signal });
  window.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') pickView(e.clientY); }, { signal });

  return {
    update(v, ui) {
      relOf = (abs) => (abs - v.seat + 4) % 4;
      applyVenue(v);
      machine.follow(v);
      // (#112) what each one had lost before the hand's payment
      if (v.blood && v.phase !== 'result') bloodSeen = { key: resultKey(v), lost: v.blood.lost.slice() };
      machines.update(v, relOf);
      // glass tiles or not: the tiles made the other way go
      if (kit.setWashizu(isWashizu(v))) {
        dropObjects();
        hand.clear();
      }
      const key = `${v.round}-${v.kyokuNum}-${v.honba}`;
      // a win cuts a riichi's cinematic short, and a new hand any
      if (cinema.active() && ((v.phase === 'result' && cinema.kind() === 'riichi') || (lastView && !sameHand(lastView[0], v)))) cinema.stop();
      // always the latest view, also during the deal: closing the points
      // drawer redraws it, and a stale one would replay the last hand's win
      seenBefore = lastView && lastView[0] !== v ? lastView[0] : seenBefore;
      lastView = [v, ui];
      if (v.intro && v.intro.left > 400 && v.wall && key !== introKey) {
        introKey = key;
        if (intro) endIntro();
        seatCharacters(v);
        startIntro(v, ui);
      }
      noticeCheats(v);
      if (intro) {
        intro.pending = [v, ui];
        return;
      }
      introKey = key;
      update(v, ui);
    },
    onIntro(cb) {
      introListener = cb;
    },
    onWin(cb) {
      winListener = cb;
    },
    openPoints,
    closePoints,
    onPoints(cb) {
      pointsListener = cb;
    },
    pointsOpen: () => drawerState.open,
    // discard with a single click (default: click to pick up, click again)
    setOneClick: hand.setOneClick,
    setViewByKey(on) {
      byKey = !!on;
      if (byKey) setMode('player');
    },
    toggleView: () => setMode(viewMode === 'player' ? 'overview' : 'player'),
    overHandTile: hand.overTile,
    // keep the hand sorted (default) or as the player arranges it
    setAutoSort: hand.setAutoSort,
    // the camera view in use: 'player', 'overview', 'drawer' or 'free'
    onView: world.onView,
    setCallouts(els) {
      calloutEls = els;
    },
    // Screen position of a wall slot (where a drawn tile came from).
    slotOnScreen(v, slot) {
      if (!v.wall) return null;
      const p = (isWashizu(v) ? new THREE.Vector3(0, 0.5, 0) : slotPose(v, slot, (abs) => (abs - v.seat + 4) % 4).p.clone()).project(camera);
      const rect = renderer.domElement.getBoundingClientRect();
      return { x: rect.left + ((p.x + 1) / 2) * rect.width, y: rect.top + ((1 - p.y) / 2) * rect.height };
    },
    resize: world.fit,
    // animation lab: a free camera ({ pos, target } of plain {x, y, z},
    // null to give the camera back), render passes for video capture and
    // teardown
    lockView: (v) => world.lockView(v && { pos: new THREE.Vector3(v.pos.x, v.pos.y, v.pos.z), target: new THREE.Vector3(v.target.x, v.target.y, v.target.z) }),
    showHand: world.showOverlays,
    setPass: world.setPass,
    // lab: show or hide the players at the table, and who sits there when
    // a scene does not say (ids by relative seat; null: nobody). Returns a
    // promise that settles once they are in place.
    showCharacters(on, cast = null) {
      fallbackCast = on ? cast : null;
      showPeople(on);
      if (lastView) seatCharacters(lastView[0]);
      else characters.setCast(fallbackCast || [null, null, null, null]);
      return characters.ready;
    },
    // blood duel: how far gone the player is (shared/blood.js bloodStage);
    // from 2 the tiles hallucinate
    setBlood: visions.setStage,
    // Ciudad: the black cat climbs on the table and says { lines } in the
    // speech bubble { bubble } (a click sends it flying)
    visitCat: cat.visit,
    catVisiting: () => cat.visiting,
    // lab: a hallucination now, on a tile of this type (any if null)
    hallucinate: visions.now,
    // The broadcast view (#87; lab and video capture): the four players at
    // the table, the player's own character too, and the four hands open
    // (views carry them in v.broadcast); the hand overlay goes. Off: the
    // game's own view, as always.
    setBroadcast(on) {
      broadcast = !!on;
      world.showOverlays(!broadcast);
      const done = characters.setWholeSelf(broadcast);
      if (lastView && !intro) update(...lastView);
      return done;
    },
    // the riichi cinematic (#108), on by default
    setCinema(on) {
      cinemaOn = !!on;
      if (!cinemaOn) cinema.stop();
    },
    // listeners hear true when a cinematic starts and false when it ends
    onCinema: cinema.onChange,
    // play with the characters sitting at the table, or without them
    setCharacters(on) {
      showPeople(!!on);
      if (lastView) seatCharacters(lastView[0]);
    },
    // lab: where the table stands ('salon' or 'auto'; null: as the view says)
    setVenue(id) {
      venueForced = id || null;
      applyVenue(lastView && lastView[0]);
      if (lastView) machine.follow(lastView[0]);
    },
    // stop drawing while the game screen is hidden, and start again (#72)
    setActive: world.setActive,
    destroy: world.destroy,
  };
}
