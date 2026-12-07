// The commentary's numbers (#67), with no AI: plain combinatorics over the
// table as one seat sees it. For a hand: its shanten, the useful tiles
// still live (not in sight of that seat), how dangerous each tile is to
// throw against the rivals who look ready, and the yaku it can aim at.
// For a move: what each discard would have left and which one was the
// most efficient. Mortal's opinion is apart (mortal/review.js), so that
// all of this works without it.
import { counts34, tileType, isAka, YAOCHUU } from '../../public/js/shared/tiles.js';
import { shanten as rawShanten } from './hand.js';
import { mjaiType } from './mjai.js';

// danger levels, from safe to very dangerous
export const DANGER = ['seguro', 'casi seguro', 'poco peligroso', 'peligroso', 'muy peligroso'];

function memoShanten() {
  const memo = new Map();
  return (c, melds) => {
    const key = `${melds}:${c.join('')}`;
    let v = memo.get(key);
    if (v === undefined) {
      v = rawShanten(c, melds);
      memo.set(key, v);
    }
    return v;
  };
}

// Copies of each tile type a seat has not seen: its own hand, every meld,
// every discard (a called one only once, in its meld) and the dora
// indicators are in sight.
export function liveTiles(s, seat) {
  const k = s.k;
  const seen = counts34([
    ...k.hands[seat],
    ...k.melds.flat().flatMap((m) => m.tiles),
    ...k.discards.flat().filter((d) => !d.called).map((d) => d.tile),
    ...k.dead.slice(4, 4 + k.doraCount),
  ]);
  return seen.map((n) => Math.max(0, 4 - n));
}

// Tile types that lower the shanten of a 3n+1 closed part, with how many
// copies are still live: [{ t, left }] and their total.
function usefulTiles(c, melds, live, sh, shanten) {
  const tiles = [];
  for (let t = 0; t < 34; t++) {
    if (c[t] >= 4 || live[t] <= 0) continue;
    c[t]++;
    if (shanten(c, melds) < sh) tiles.push({ t, left: live[t] });
    c[t]--;
  }
  return { tiles, total: tiles.reduce((a, x) => a + x.left, 0) };
}

// The rivals a seat has to defend against: in riichi, or with three calls
// or more. For each, the tile types that cannot deal into them (its own
// discards and, after its riichi, everybody's) from the mjai log.
export function threats(s, seat) {
  const k = s.k;
  const out = [];
  for (let o = 0; o < 4; o++) {
    if (o === seat) continue;
    const riichi = !!k.riichi[o] || (k.riichiPending && k.riichiPending.seat === o);
    if (!riichi && k.melds[o].length < 3) continue;
    const safe = new Set(k.discards[o].map((d) => tileType(d.tile)));
    if (riichi) {
      let after = false;
      for (const e of k.mjai || []) {
        if (e.type === 'start_kyoku') after = false;
        if (e.type === 'reach' && e.actor === o) after = 'next';
        else if (e.type === 'dahai') {
          if (after === true) safe.add(mjaiType(e.pai));
          if (after === 'next' && e.actor === o) after = true;
        }
      }
    }
    out.push({ seat: o, riichi, safe });
  }
  return out;
}

// How dangerous a tile type is against one threat (an index of DANGER).
function dangerAgainst(t, threat, live) {
  if (threat.safe.has(t)) return 0;
  if (t >= 27) return live[t] <= 1 ? 1 : live[t] === 2 ? 2 : 3;
  const n = t % 9;
  const base = t - n;
  const suji = (m) => m >= 0 && m <= 8 && threat.safe.has(base + m);
  // a suji is safe from a two-sided wait: 1-4-7, 2-5-8, 3-6-9
  const covered = n <= 2 ? suji(n + 3) : n >= 6 ? suji(n - 3) : suji(n - 3) && suji(n + 3);
  if (covered) return 2;
  return n === 0 || n === 8 ? 3 : 4;
}

export function dangerOf(t, list, live) {
  return list.length ? Math.max(...list.map((x) => dangerAgainst(t, x, live))) : null;
}

const seatWind = (s, seat) => 27 + ((seat - s.kyokuNum + 4) % 4);

// The yaku a hand can still aim at, with how many tiles it is missing for
// that yaku alone (not for the whole hand): [{ key, need }], nearest first.
export function yakuTargets(s, seat, shanten = rawShanten) {
  const k = s.k;
  const hand = k.hands[seat];
  const melds = k.melds[seat];
  const closed = melds.every((m) => m.type === 'ankan');
  const c = counts34(hand);
  const meldTypes = melds.map((m) => m.tiles.map(tileType));
  const all = counts34([...hand, ...melds.flatMap((m) => m.tiles)]);
  const out = [];
  if (closed) out.push({ key: 'riichi', need: Math.max(0, shanten(c, melds.length)) });
  // tanyao: every terminal and honor has to go
  if (!meldTypes.flat().some((t) => YAOCHUU.includes(t))) {
    out.push({ key: 'tanyao', need: YAOCHUU.reduce((a, t) => a + c[t], 0) });
  }
  // yakuhai: a triplet of a dragon or of a useful wind
  const winds = { 31: 'haku', 32: 'hatsu', 33: 'chun' };
  winds[seatWind(s, seat)] = 'seatWind';
  if (27 + s.round !== seatWind(s, seat)) winds[27 + s.round] = 'roundWind';
  for (const [t, key] of Object.entries(winds)) {
    if (all[t] === 0) continue;
    out.push({ key, need: Math.max(0, 3 - all[t]) });
  }
  // honitsu / chinitsu: one suit (and honors, for honitsu)
  for (let suit = 0; suit < 3; suit++) {
    const others = (honors) => all.reduce((a, n, t) => a + (t >= 27 ? (honors ? 0 : n) : Math.floor(t / 9) !== suit ? n : 0), 0);
    const mixed = meldTypes.some((ts) => ts.some((t) => t < 27 && Math.floor(t / 9) !== suit));
    if (mixed) continue;
    out.push({ key: 'honitsu', need: others(true), suit });
    if (!meldTypes.some((ts) => ts.some((t) => t >= 27))) out.push({ key: 'chinitsu', need: others(false), suit });
  }
  // toitoi: four triplets and a pair, no sequence
  if (!melds.some((m) => m.type === 'chi')) {
    const made = melds.length + c.filter((n) => n >= 3).length;
    const pairs = c.filter((n) => n === 2).length;
    const missing = Math.max(0, 4 - made);
    const need = pairs ? Math.min(pairs - 1, missing) + 2 * Math.max(0, missing - (pairs - 1)) : 1 + 2 * missing;
    out.push({ key: 'toitoi', need });
  }
  // chiitoitsu: seven pairs, closed and without calls
  if (melds.length === 0) out.push({ key: 'chiitoitsu', need: 7 - c.filter((n) => n >= 2).length });
  // ittsu and sanshoku: the nine tiles each needs (sequences called count)
  const have = counts34([...hand, ...melds.filter((m) => m.type === 'chi').flatMap((m) => m.tiles)]);
  for (let suit = 0; suit < 3; suit++) {
    const types = Array.from({ length: 9 }, (_, i) => suit * 9 + i);
    out.push({ key: 'ittsu', need: types.filter((t) => !have[t]).length, suit });
  }
  for (let n = 0; n < 7; n++) {
    const types = [0, 1, 2].flatMap((suit) => [0, 1, 2].map((i) => suit * 9 + n + i));
    out.push({ key: 'sanshoku', need: types.filter((t) => !have[t]).length, start: n });
  }
  // the nearest of each yaku, close enough to be worth saying
  const best = new Map();
  for (const y of out) if (!best.has(y.key) || y.need < best.get(y.key).need) best.set(y.key, y);
  const limit = { riichi: 2, tanyao: 2, toitoi: 3, chiitoitsu: 3, ittsu: 3, sanshoku: 3, honitsu: 3, chinitsu: 3 };
  return [...best.values()]
    .filter((y) => y.need <= (limit[y.key] ?? 2))
    .sort((a, b) => a.need - b.need || a.key.localeCompare(b.key));
}

// A seat's hand at this moment: shanten, useful tiles (3n+1 tiles) or
// what each discard leaves (3n+2 tiles), danger and yaku.
export function analyzeHand(s, seat) {
  const shanten = memoShanten();
  const k = s.k;
  const hand = k.hands[seat];
  const m = k.melds[seat].length;
  const c = counts34(hand);
  const live = liveTiles(s, seat);
  const list = threats(s, seat);
  const out = {
    seat,
    shanten: shanten(c, m),
    threats: list.map((x) => ({ seat: x.seat, riichi: x.riichi })),
    yaku: yakuTargets(s, seat, shanten),
  };
  if (hand.length % 3 === 1) {
    out.useful = usefulTiles(c, m, live, out.shanten, shanten);
  } else {
    // every tile type it could throw: what is left, and its danger
    out.discards = [];
    for (let t = 0; t < 34; t++) {
      if (!c[t]) continue;
      c[t]--;
      const sh = shanten(c, m);
      const useful = usefulTiles(c, m, live, sh, shanten);
      c[t]++;
      out.discards.push({ t, shanten: sh, useful: useful.total, danger: dangerOf(t, list, live) });
    }
    out.discards.sort((a, b) => a.shanten - b.shanten || b.useful - a.useful || a.t - b.t);
  }
  return out;
}

// The comment on a move, from the state just before it: for a discard
// (or a riichi), what it left against the most efficient discard and how
// dangerous it was; for a call, the shanten before and after; for a pass,
// a win or a call let go. null when there is nothing to say.
export function analyzeMove(before, act, after) {
  const { seat, a } = act;
  // in riichi the drawn tile goes: there is no choice to comment on
  if (a.type === 'discard' && before.k.riichi[seat]) return { seat, kind: 'discard', forced: true, tile: a.tile };
  if (a.type === 'discard' || a.type === 'riichi') {
    const hand = analyzeHand(before, seat);
    const t = tileType(a.tile);
    const chosen = hand.discards.find((d) => d.t === t);
    const best = hand.discards[0];
    // the safest tile, when somebody is a threat
    const safest = hand.threats.length ? hand.discards.slice().sort((x, y) => x.danger - y.danger || x.shanten - y.shanten || y.useful - x.useful)[0] : null;
    return {
      seat,
      kind: a.type,
      tile: a.tile,
      red: isAka(a.tile),
      shantenBefore: hand.shanten,
      chosen,
      best,
      safest,
      threats: hand.threats,
      yaku: yakuTargets(after, seat),
      useful: analyzeHand(after, seat).useful || null,
    };
  }
  if (['chi', 'pon', 'minkan'].includes(a.type)) {
    const shanten = memoShanten();
    const was = shanten(counts34(before.k.hands[seat]), before.k.melds[seat].length);
    return { seat, kind: 'call', call: a.type, shantenBefore: was, yaku: yakuTargets(after, seat) };
  }
  if (a.type === 'pass') {
    const o = before.k.pending && before.k.pending.opts[seat];
    if (o && o.ron) return { seat, kind: 'pass', missedRon: true, tile: before.k.pending.tile };
    return null;
  }
  if (a.type === 'tsumo' || a.type === 'ron') return { seat, kind: 'win' };
  if (a.type === 'ankan' || a.type === 'kakan') return { seat, kind: 'kan' };
  return null;
}
