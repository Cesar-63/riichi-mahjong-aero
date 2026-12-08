// The automatic table's machine (venue 'auto'; automatic.js draws it): a
// small 2D simulation like shuffle.js, without three.js, so it can be
// tested in node. The other set of tiles turns in a round tub under the
// table's see-through top:
//  - pour: the tiles of the hand that ended drop in through the opening in
//    the middle, one after the other, and land on the disc that is the
//    tub's floor;
//  - spin: the disc drags them round, now one way and now the other; the
//    cone in its middle sheds them outwards, its ribs knock them about and
//    the tub's wall throws some of them back in; they bounce off each other
//    and never pass through one another (as in shuffle.js);
//  - drain: the disc slows to a crawl and the four gates at the foot of the
//    wall, one in front of each lift, open and draw the tiles out one at a
//    time: each is pulled to its gate, turned to go through lengthwise and
//    slides out into the lift, out of sight.
// Positions are in the tub's plane (x, z from its centre, as three's world
// x and z); y is how high a tile is over the disc while it falls in. The
// disc turns like three's rotation.y: `angle` grows at `omega` rad/s.
import { rectangles } from './shuffle.js';

// how long the machine shuffles at the start of every hand
export const SHUFFLE_SECONDS = 60;

// Where the machine is `since` ms into a hand that ended `ended` ms into it
// (null while it lasts): it shuffles for SHUFFLE_SECONDS, or until the
// hand ends if that comes first; then it fills the lifts.
export function machinePhase(since, ended = null) {
  const stop = Math.min(SHUFFLE_SECONDS * 1000, ended ?? Infinity);
  return since < stop ? { phase: 'spin', left: stop - since } : { phase: 'drain', since: since - stop };
}

const SPIN = 1.5; // the disc's speed while shuffling (rad/s)
const CRAWL = 0.45; // ... while the gates draw the tiles out
const SPIN_UP = 2.5; // how fast it changes speed (rad/s²)
const FALL = 1; // height the tiles drop from onto the disc
const GRAVITY = 30;
const BOUNCE = 0.45;
const POUR_GAP = 0.011; // seconds between tiles dropping in
const CONE = 2.6; // radius of the cone in the middle of the disc
const EXIT_SPEED = 5; // a tile sliding out through its gate
const PULL_MAX = 1.6; // seconds a gate pulls a tile before it simply slides it out

// count tiles of half extents hw by hh in a tub of the given radius; gates:
// unit directions [x, z] from the centre to each gate; exit: how far from
// the centre a tile that went out is out of sight
export function createMachine({ count = 136, hw, hh, radius, gates, exit = radius + 2.5, rand = Math.random, gap = 0.04 }) {
  const ex = hw + gap / 2;
  const ez = hh + gap / 2;
  const { reach, axes, support, separate } = rectangles(ex, ez);
  // state: 'out' (not in the tub), 'wait' (about to drop in), 'fall',
  // 'tub', 'pulled' (by a gate) or 'exit' (sliding out through it)
  const tiles = Array.from({ length: count }, () => ({ x: 0, z: 0, y: 0, yaw: 0, vx: 0, vz: 0, vy: 0, w: 0, state: 'out', delay: 0, gate: -1, pulled: 0 }));
  const gateAt = gates.map(([gx, gz]) => ({ gx, gz, tile: null }));
  // a gate draws its tile to just inside the wall, turned to go out lengthwise
  const mouth = radius - ez - 0.12;
  let mode = 'idle'; // 'idle', 'spin' or 'drain'
  let omega = 0;
  let angle = 0;
  let dir = 1;
  let flipIn = 0;
  let door = 0; // how open the gates are, 0..1

  const kick = (t, s) => {
    const a = rand() * Math.PI * 2;
    t.vx += Math.cos(a) * s;
    t.vz += Math.sin(a) * s;
    t.w += (rand() - 0.5) * s;
  };
  const nextFlip = () => 5 + rand() * 4;

  // keeps a tile inside the tub's wall; against it, it bounces back and
  // now and then the wall's vanes throw it back towards the middle
  function confine(t, ax) {
    const r = Math.hypot(t.x, t.z) || 1e-6;
    const nx = t.x / r;
    const nz = t.z / r;
    const lim = radius - support(ax, nx, nz);
    if (r <= lim) return;
    t.x = nx * lim;
    t.z = nz * lim;
    const vn = t.vx * nx + t.vz * nz;
    if (vn > 0) {
      t.vx -= (1 + BOUNCE) * vn * nx;
      t.vz -= (1 + BOUNCE) * vn * nz;
      t.w += (t.vx * -nz + t.vz * nx) * 0.2;
    }
    if (mode === 'spin' && rand() < 0.012) {
      const s = 3 + rand() * 4;
      t.vx -= nx * s;
      t.vz -= nz * s;
    }
  }

  function substep(h) {
    // the disc: shuffling, it changes direction every few seconds
    const goal = mode === 'spin' ? dir * SPIN : mode === 'drain' ? dir * CRAWL : 0;
    omega += Math.max(-SPIN_UP * h, Math.min(SPIN_UP * h, goal - omega));
    angle += omega * h;
    if (mode === 'spin' && (flipIn -= h) <= 0) {
      dir = -dir;
      flipIn = nextFlip();
    }
    door = Math.max(0, Math.min(1, door + (mode === 'drain' ? h : -h) * 2.5));
    // dropping in through the opening in the middle
    for (const t of tiles) {
      if (t.state === 'wait' && (t.delay -= h) <= 0) t.state = 'fall';
      if (t.state !== 'fall') continue;
      t.vy -= GRAVITY * h;
      t.y += t.vy * h;
      t.x += t.vx * h;
      t.z += t.vz * h;
      t.yaw += t.w * h;
      if (t.y <= 0) {
        t.y = 0;
        t.vy = 0;
        t.state = 'tub';
      }
    }
    // out through the gates, into the lifts
    for (const t of tiles) {
      if (t.state !== 'exit') continue;
      // straight out, onto the gate's line if it was not quite on it
      const g = gateAt[t.gate];
      const along = t.x * g.gx + t.z * g.gz + EXIT_SPEED * h;
      const side = (t.x * -g.gz + t.z * g.gx) * Math.exp(-h * 14);
      t.x = g.gx * along - g.gz * side;
      t.z = g.gz * along + g.gx * side;
      if (along > exit) t.state = 'out';
    }
    if (mode === 'drain') {
      for (const [i, g] of gateAt.entries()) {
        if (g.tile && g.tile.state !== 'pulled') g.tile = null;
        if (g.tile || door < 1) continue;
        // the tile nearest the gate
        let best = null;
        let bestD = Infinity;
        for (const t of tiles) {
          if (t.state !== 'tub') continue;
          const d = Math.hypot(t.x - g.gx * mouth, t.z - g.gz * mouth);
          if (d < bestD) {
            bestD = d;
            best = t;
          }
        }
        if (!best) continue;
        g.tile = best;
        best.state = 'pulled';
        best.gate = i;
        best.pulled = 0;
      }
      if (tiles.every((t) => t.state === 'out')) mode = 'idle';
    }

    const live = tiles.filter((t) => t.state === 'tub' || t.state === 'pulled');
    const grip = 1 - Math.exp(-h * 2.2); // how the disc drags what lies on it
    const turn = 1 - Math.exp(-h * 1.5);
    const stir = Math.min(1, Math.abs(omega) / SPIN);
    for (const t of live) {
      // the disc's surface under the tile
      t.vx += (omega * t.z - t.vx) * grip;
      t.vz += (-omega * t.x - t.vz) * grip;
      t.w += (omega - t.w) * turn;
      const r = Math.hypot(t.x, t.z) || 1e-6;
      // the cone in the middle sheds them outwards
      const cone = 9 * Math.max(0, 1 - r / CONE) * (0.3 + 0.7 * stir);
      t.vx += (t.x / r) * cone * h;
      t.vz += (t.z / r) * cone * h;
      // the disc's ribs knock them about
      if (mode === 'spin' && rand() < h * 1.8 * stir) kick(t, 1.5 + rand() * 3);
      if (t.state === 'pulled') {
        // drawn to its gate, quickly but without a jerk, turned lengthwise
        const g = gateAt[t.gate];
        t.pulled += h;
        const k = 1 - Math.exp(-h * 9);
        t.vx += ((g.gx * mouth - t.x) * 7 - t.vx) * k;
        t.vz += ((g.gz * mouth - t.z) * 7 - t.vz) * k;
        const want = Math.atan2(g.gx, g.gz);
        const q = Math.PI;
        const off = ((((want - t.yaw) % q) + q * 1.5) % q) - q / 2;
        t.w = 0;
        if (Math.hypot(t.x - g.gx * mouth, t.z - g.gz * mouth) < 0.25 || t.pulled > PULL_MAX) {
          t.state = 'exit';
          t.yaw += off;
        } else {
          t.yaw += off * Math.min(1, h * 10);
        }
      }
      t.x += t.vx * h;
      t.z += t.vz * h;
      t.yaw += t.w * h;
    }
    // knocks and pushes: soft, so a corner may ride over a neighbour for a
    // moment; a tile drawn by a gate gives way less than the others
    for (let it = 0; it < 4; it++) {
      const ax = live.map(axes);
      for (let i = 0; i < live.length; i++) {
        for (let j = i + 1; j < live.length; j++) {
          const a = live[i];
          const b = live[j];
          const m = separate(a, ax[i], b, ax[j]);
          if (!m) continue;
          const sa = a.state === 'pulled' ? 0.15 : b.state === 'pulled' ? 0.85 : 0.5;
          a.x -= m[0] * sa * 0.8;
          a.z -= m[1] * sa * 0.8;
          b.x += m[0] * (1 - sa) * 0.8;
          b.z += m[1] * (1 - sa) * 0.8;
          if (it > 0) continue;
          const nx = m[0] / m[2];
          const nz = m[1] / m[2];
          const vn = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
          if (vn >= 0) continue;
          const jn = (-(1 + BOUNCE) * vn) / 2;
          a.vx -= jn * nx;
          a.vz -= jn * nz;
          b.vx += jn * nx;
          b.vz += jn * nz;
          const tw = ((b.vx - a.vx) * -nz + (b.vz - a.vz) * nx) * 0.3;
          a.w -= tw;
          b.w += tw;
        }
      }
      live.forEach((t, i) => confine(t, ax[i]));
    }
  }

  return {
    tiles,
    get mode() {
      return mode;
    },
    // the disc's turn (radians, as three's rotation.y) and speed
    get angle() {
      return angle;
    },
    get omega() {
      return omega;
    },
    // how open the gates are, 0..1
    get door() {
      return door;
    },
    // the tiles still to be seen: in the tub or on their way in or out
    inside: () => tiles.filter((t) => t.state !== 'out').length,
    // A hand starts: the tiles pour in through the middle (the first
    // after delay seconds) and the disc starts turning.
    pour(delay = 0) {
      mode = 'spin';
      dir = rand() < 0.5 ? 1 : -1;
      flipIn = nextFlip();
      tiles.forEach((t, i) => {
        const a = rand() * Math.PI * 2;
        const r = rand() * 0.8;
        const v = 1 + rand() * 2.5;
        Object.assign(t, {
          state: 'wait', delay: delay + i * POUR_GAP + rand() * 0.02, gate: -1,
          x: Math.cos(a) * r, z: Math.sin(a) * r, y: FALL, vy: 0,
          vx: Math.cos(a) * v, vz: Math.sin(a) * v, yaw: rand() * Math.PI * 2, w: (rand() - 0.5) * 6,
        });
      });
    },
    // Already shuffling (somebody coming in halfway through it): the tiles
    // spread over the tub on a shuffled grid, so none overlaps, and moving.
    scatter() {
      mode = 'spin';
      dir = rand() < 0.5 ? 1 : -1;
      flipIn = nextFlip();
      omega = dir * SPIN;
      door = 0;
      const cells = [];
      const sx = 2 * ex + 0.06;
      const sz = 2 * ez + 0.06;
      for (let z = -radius; z <= radius; z += sz) {
        for (let x = -radius; x <= radius; x += sx) {
          if (Math.hypot(x, z) + reach < radius) cells.push([x, z]);
        }
      }
      for (let i = cells.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [cells[i], cells[j]] = [cells[j], cells[i]];
      }
      tiles.forEach((t, i) => {
        const [x, z] = cells[i % cells.length];
        Object.assign(t, { state: 'tub', gate: -1, x, z, y: 0, vy: 0, yaw: 0, vx: omega * z, vz: -omega * x, w: omega });
      });
    },
    // the shuffle is over: the gates open and fill the lifts
    drain() {
      if (mode === 'spin') mode = 'drain';
    },
    // nothing in the tub, the disc still
    clear() {
      mode = 'idle';
      omega = 0;
      door = 0;
      for (const t of tiles) t.state = 'out';
      for (const g of gateAt) g.tile = null;
    },
    // Advance by dt seconds (small steps keep the pushes small).
    step(dt) {
      dt = Math.min(dt, 1 / 15);
      const n = Math.ceil(dt * 60);
      for (let i = 0; i < n; i++) substep(dt / n);
    },
    // Largest penetration between any two tiles lying in the tub (test helper).
    maxOverlap() {
      const live = tiles.filter((t) => t.state === 'tub' || t.state === 'pulled');
      const ax = live.map(axes);
      let worst = 0;
      for (let i = 0; i < live.length; i++) {
        for (let j = i + 1; j < live.length; j++) {
          const m = separate(live[i], ax[i], live[j], ax[j]);
          if (m) worst = Math.max(worst, m[2] - gap);
        }
      }
      return worst;
    },
  };
}
