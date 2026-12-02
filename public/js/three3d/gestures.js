// The gestures of the back room's tricks (modo garito, shared/cheats.js):
// what a trick looks like on the 3D table, for whoever is watching. A
// gesture moves tiles (and the dice) that are at rest for a moment and
// puts them back; the table (table3d.js) says which ones and where they
// rest. The curves are plain functions of the gesture's progress u (0..1),
// so they can be tested and tuned in the lab.
//
// - oruga, the caterpillar: the row of the cheat's wall moves along a
//   little, as a ripple from one end to the other, and comes back; the tile
//   that comes out rises towards its hand and drops back in its place.
// - tsubame, the swallow return: the whole row of the wall jumps up and
//   over towards the hand while the hand leans back under it, in a blink.
// - tsumikomi, the loaded dice: once the deal is over the cheat squares
//   its row of the wall (stacks pushed in and out, in turns) and a die
//   jumps and turns over in place, as if somebody had nudged it.

export const GESTURE_SECS = { oruga: 1.6, tsubame: 1.5, tsumikomi: 1.4 };

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
// 0 -> 1 -> 0 between a and b (a smooth hump)
export const hump = (u, a, b) => Math.sin(Math.PI * clamp01((u - a) / (b - a)));

// The caterpillar: how far tile i of n slides along its row (in tile
// widths) and how high it rises (in tile depths). It goes out and comes
// back, a ripple that runs from the first tile to the last.
export function orugaRow(u, i, n) {
  const lag = n > 1 ? (0.14 * i) / (n - 1) : 0;
  const along = 0.6 * (smooth((u - 0.06 - lag) / 0.22) - smooth((u - 0.6 - lag) / 0.22));
  const lift = 0.25 * hump(u, 0.06 + lag, 0.34 + lag) + 0.25 * hump(u, 0.6 + lag, 0.88 + lag);
  return { along, lift };
}
// the tile that comes out: up and towards its owner, then back down
export function orugaTile(u) {
  const k = hump(u, 0.22, 0.78);
  return { lift: 2.4 * k, out: 1.1 * k, tilt: 0.5 * k };
}

// The swallow return: the wall row (up and towards the owner, over the
// hand) and the hand (leaning back and sliding towards the middle, under it).
export function tsubameWall(u, i, n) {
  const lag = n > 1 ? (0.08 * i) / (n - 1) : 0;
  const k = hump(u, 0.05 + lag, 0.85 + lag * 0.5);
  return { lift: 2.2 * k, out: 1.8 * k, tilt: 0.9 * k };
}
export function tsubameHand(u) {
  const k = hump(u, 0.12, 0.8);
  return { lift: 0.1 * k, out: -1.1 * k, tilt: -0.7 * k };
}

// The loaded dice: the stacks of the row pushed in and out in turns (in
// tile depths, along the owner's direction), and the die's jump (height
// and the part of a full turn it has made).
export function tsumikomiStack(u, i) {
  return { out: (i % 2 ? 1 : -1) * 0.35 * (hump(u, 0.05, 0.45) - hump(u, 0.45, 0.85)) };
}
export function loadedDie(u) {
  return { lift: 0.9 * hump(u, 0.35, 0.75), turn: smooth((u - 0.35) / 0.4) };
}

// The gestures being played. play({ dur, delay, build }): build() returns
// the items when the gesture starts (after delay seconds): each with
// idle() (whether it may be moved now: a tile on its way is left alone),
// apply(u) and rest() (back where it belongs).
export function createGestures(onTick) {
  const running = new Set();
  const finish = (g) => {
    for (const it of g.items || []) if (it.idle()) it.rest();
    running.delete(g);
  };
  onTick((dt) => {
    for (const g of [...running]) {
      g.t += dt;
      if (g.t < 0) continue;
      if (!g.items) g.items = g.build();
      const u = Math.min(1, g.t / g.dur);
      for (const it of g.items) if (it.idle()) it.apply(u);
      if (u >= 1) finish(g);
    }
  });
  return {
    play({ dur, delay = 0, build }) {
      running.add({ dur, t: -delay, build, items: null });
    },
    // everything back in its place (a new hand, the lab resetting)
    clear() {
      for (const g of [...running]) finish(g);
    },
    get busy() {
      return running.size > 0;
    },
  };
}
