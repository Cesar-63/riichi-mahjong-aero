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
// - tsubame, the swallow return, in the five steps of the manga: the cheat
//   takes the whole wall in front of it and pulls it in; lifts it, leaving
//   on the table the bottom row of the block in the middle (its new hand);
//   puts the lifted wall down on its old hand, which lies down to fill the
//   bottom row; lifts the whole new wall as one block, over the new hand,
//   and sets it down in front, in its place; then the new hand goes up to
//   where the hand stands.
// - tsumikomi, the loaded dice: once the deal is over the cheat squares
//   its row of the wall (stacks pushed in and out, in turns) and a die
//   jumps and turns over in place, as if somebody had nudged it.

import { CHEATS } from '../shared/cheats.js';

export const GESTURE_SECS = Object.fromEntries(Object.entries(CHEATS).map(([k, t]) => [k, t.secs]));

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

// The swallow return: how far along each step is (0..1). grab: the wall
// comes towards the cheat; lift: it goes up, leaving the new hand on the
// table; join: it goes over the old hand, which lies down meanwhile;
// down: it comes down onto it. Then the new wall moves as one block:
// raise: all of it goes up; carry: forward, over the new hand; set: down
// in its place. stand: only then the new hand goes to where the hand
// stands.
export function tsubameSteps(u) {
  return {
    grab: smooth(u / 0.1),
    lift: smooth((u - 0.11) / 0.1),
    join: smooth((u - 0.23) / 0.13),
    down: smooth((u - 0.37) / 0.07),
    raise: smooth((u - 0.47) / 0.08),
    carry: smooth((u - 0.56) / 0.14),
    set: smooth((u - 0.71) / 0.08),
    stand: smooth((u - 0.81) / 0.17),
  };
}
const lerp = (a, b, t) => a + (b - a) * t;
// Where a tile of the new wall is, as an offset from its own resting place
// in the wall (out: towards the cheat; up): the lifted part of the old wall
// from the start, the old hand once it lies in the bottom row (from the
// raise on, all of it moves together). pull: how far the wall is pulled
// in; gap: from the wall to the hand.
export function tsubameWall(u, pull, gap) {
  const t = tsubameSteps(u);
  return {
    out: lerp(lerp(pull * t.grab, gap, t.join), 0, t.carry),
    up: 1.5 * t.lift * (1 - t.down) + 2.2 * t.raise * (1 - t.set),
  };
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
