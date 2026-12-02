// The tricks of the back room (modo garito, shared/cheats.js): the pieces
// of the engine that move tiles behind the rules' back. Game (game.js)
// validates each trick and calls these.
import { tileType, counts34 } from '../../public/js/shared/tiles.js';
import { slotSeat, STACKS } from '../../public/js/shared/cheats.js';
import { waits, isAgari, shanten } from './hand.js';
import { mjaiTile } from './mjai.js';

// Indices into k.wall (the live wall in draw order) of the tiles that sit
// in a seat's own part of the wall.
export function ownWall(k, seat) {
  const taken = 122 - k.wall.length - k.pops;
  const out = [];
  for (let i = 0; i < k.wall.length; i++) {
    if (slotSeat(k.breakStack, taken + i) === seat) out.push(i);
  }
  return out;
}

// The physical slot of k.wall[i] (shared/tiles.js).
export const wallSlot = (k, i) => 122 - k.wall.length - k.pops + i;

// Tsubame-gaeshi: the block of the wall in front of a seat whose bottom row
// becomes its hand. Only with the seat's whole part of the wall live in
// front of it: all its 17 stacks still there once the hand starts. Stacks
// count from the break in draw order (stack n holds slots 2n and 2n + 1);
// the deal and the dealer's first draw take stacks 0..26 and the dead wall
// is stacks 61..67. The block is the TSUBAME_STACKS stacks in the middle
// of that part (one per tile of the hand). Returns them, or null.
export const TSUBAME_STACKS = 13;
export function tsubameBlock(breakStack, seat) {
  const mine = [];
  for (let n = 0; n < 4 * STACKS; n++) if (slotSeat(breakStack, 2 * n) === seat) mine.push(n);
  if (mine.some((n) => n < 27 || n > 60)) return null;
  mine.sort((a, b) => a - b);
  const from = (mine.length - TSUBAME_STACKS) >> 1;
  return mine.slice(from, from + TSUBAME_STACKS);
}

// Tsumikomi with loaded dice (ドラ爆): before the deal, three copies of a
// dragon go into the 13 tiles a seat is dealt and the first dora indicator
// becomes the dragon before it, so the triplet is dora too. tiles: the
// shuffled 136 (dealt 13 by 13 from the dealer on, the dead wall the last
// 14); order: the seat's turn in the deal (0 = the dealer).
const INDICATOR = { 31: 33, 32: 31, 33: 32 }; // haku <- chun, hatsu <- haku, chun <- hatsu
export function stackDragons(tiles, order, rng) {
  const from = order * 13;
  const mine = (p) => p >= from && p < from + 13;
  const t = 31 + Math.floor(rng() * 3);
  const at = (id) => tiles.indexOf(id);
  // the three copies, those already in place first
  const copies = [0, 1, 2, 3].map((n) => t * 4 + n).sort((a, b) => mine(at(b)) - mine(at(a))).slice(0, 3);
  const free = [];
  for (let p = from; p < from + 13; p++) if (!copies.includes(tiles[p])) free.push(p);
  for (const id of copies) {
    const p = at(id);
    if (mine(p)) continue;
    const q = free.splice(Math.floor(rng() * free.length), 1)[0];
    [tiles[p], tiles[q]] = [tiles[q], tiles[p]];
  }
  // the first dora indicator: dead wall index 4 (the last 14 tiles)
  const ind = tiles.length - 14 + 4;
  const cands = [0, 1, 2, 3].map((n) => INDICATOR[t] * 4 + n).filter((id) => !mine(at(id)));
  const id = cands[Math.floor(rng() * cands.length)];
  const p = at(id);
  [tiles[p], tiles[ind]] = [tiles[ind], tiles[p]];
  return t;
}

// Tsubame-gaeshi: 14 tile types out of the counts available (c) that are a
// tenpai hand of 13 (three sets, a pair and an open wait, or better) plus
// one tile to throw away that is no winning tile. null when none is found.
export function tenpaiTypes(c, rng, tries = 400) {
  const pick = (list) => list[Math.floor(rng() * list.length)];
  for (let n = 0; n < tries; n++) {
    const cc = c.slice();
    const out = [];
    const takeAll = (ts) => {
      for (const t of ts) {
        cc[t]--;
        out.push(t);
      }
    };
    let ok = true;
    for (let i = 0; i < 3 && ok; i++) {
      const sets = [];
      for (let t = 0; t < 34; t++) {
        // sequences come up twice as often: the hand looks like a hand
        if (t < 27 && t % 9 <= 6 && cc[t] && cc[t + 1] && cc[t + 2]) sets.push([t, t + 1, t + 2], [t, t + 1, t + 2]);
        if (cc[t] >= 3) sets.push([t, t, t]);
      }
      if (!sets.length) ok = false;
      else takeAll(pick(sets));
    }
    if (!ok) continue;
    const pairs = [];
    for (let t = 0; t < 34; t++) if (cc[t] >= 2) pairs.push([t, t]);
    if (!pairs.length) continue;
    takeAll(pick(pairs));
    // an open wait (ryanmen): two in a row, not at the ends of the suit
    const twos = [];
    for (let t = 0; t < 27; t++) if (t % 9 >= 1 && t % 9 <= 6 && cc[t] && cc[t + 1]) twos.push([t, t + 1]);
    if (!twos.length) continue;
    takeAll(pick(twos));
    const c13 = counts34(out.map((t) => t * 4));
    const w = waits(c13.slice()).filter((t) => c13[t] < 4);
    if (!w.length) continue;
    const junk = [];
    for (let t = 0; t < 34; t++) {
      if (!cc[t] || w.includes(t)) continue;
      c13[t]++;
      if (!isAgari(c13)) junk.push(t);
      c13[t]--;
    }
    if (!junk.length) continue;
    out.push(pick(junk));
    return out;
  }
  return null;
}

// Concrete tiles for a list of types: from the first source that still has
// a copy of each (the hand first, so as few tiles as possible move).
export function idsFor(types, sources) {
  const left = sources.map((s) => s.slice());
  return types.map((t) => {
    for (const s of left) {
      const i = s.findIndex((id) => tileType(id) === t);
      if (i >= 0) return s.splice(i, 1)[0];
    }
    throw new Error('missing tile');
  });
}

// The bots read the kyoku from its mjai log (k.mjai), each from its own
// seat. A tile that leaves a seat's hand by a trick (from) and the one that
// takes its place (to) are written into that log as if the seat had got
// `to` where it got `from` the last time: in its deal or in a draw. Taking
// the latest way in (not yet rewritten) keeps every step of the log
// possible. Only the seat itself reads those tiles (mjaiView).
export function rewriteLog(log, seat, from, to, done = new Set()) {
  const a = mjaiTile(from);
  const b = mjaiTile(to);
  for (let i = log.length - 1; i >= 0; i--) {
    const e = log[i];
    if (e.type === 'tsumo' && e.actor === seat && e.pai === a && !done.has(`${i}`)) {
      e.pai = b;
      done.add(`${i}`);
      return done;
    }
    if (e.type === 'start_kyoku') {
      const h = e.tehais[seat];
      for (let j = h.length - 1; j >= 0; j--) {
        if (h[j] === a && !done.has(`${i}:${j}`)) {
          h[j] = b;
          done.add(`${i}:${j}`);
          return done;
        }
      }
    }
  }
  return done;
}

// ------------------------------------------------------------------- bots

// What a bot does with its tricks, now and then: before a hand, the
// tsumikomi (as the dealer) or the swallow return when it can; in its turn,
// the caterpillar when a tile of its own wall brings it nearer to tenpai.
// Returns the action or null (before a hand, always an answer).
export const BOT_ODDS = { tsumikomi: 0.35, tsubame: 0.25, oruga: 0.08 };
export function botCheat(g, seat, rng = Math.random) {
  const s = g.s;
  if (!s.cheats) return null;
  if (s.phase === 'prehand') {
    const kind = g.prehandOptions(seat).find((x) => rng() < BOT_ODDS[x]) || null;
    return { type: 'prehand', kind };
  }
  if (!g.canCheat(seat, 'oruga') || rng() >= BOT_ODDS.oruga) return null;
  const k = g.k;
  const hand = k.hands[seat];
  const now = shanten(counts34(hand), k.melds[seat].length);
  let best = null;
  const ch = counts34(hand);
  const seen = new Set();
  for (const i of ownWall(k, seat)) {
    const take = k.wall[i];
    for (const give of hand) {
      const key = `${tileType(give)}:${tileType(take)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      ch[tileType(give)]--;
      ch[tileType(take)]++;
      const sh = shanten(ch, k.melds[seat].length);
      ch[tileType(take)]--;
      ch[tileType(give)]++;
      // never a complete hand (that would be a tsumo out of thin air)
      if (sh >= 0 && sh < now && (!best || sh < best.sh)) best = { sh, give, take };
    }
  }
  return best ? { type: 'cheat', kind: 'oruga', give: best.give, take: best.take } : null;
}
