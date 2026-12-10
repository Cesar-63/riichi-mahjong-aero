// The record of a game (#67): every hand can be played again from it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../server/engine/game.js';
import { replayHand } from '../server/engine/replay.js';
import { botCheat } from '../server/engine/cheats.js';
import { shanten } from '../server/engine/hand.js';
import { counts34 } from '../public/js/shared/tiles.js';

function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A quick legal move (the record does not care how well one plays): wins
// always, the other options now and then (calls, kans, riichi), and a
// discard that keeps the shanten low.
function randomMove(g, seat, rng) {
  const o = g.view(seat).options;
  // Saki cards: the hand's card, and the abilities now and then
  if (o.kind === 'pick') {
    const hand = g.s.saki.hands[seat];
    return { type: 'pick', card: hand[Math.floor(rng() * hand.length)], suit: 'p', target: (seat + 2) % 4, option: 1 };
  }
  if (o.kind === 'response') {
    if (o.ron) return { type: 'ron' };
    if (o.ronPrev !== undefined) return { type: 'ronPrev' };
    if (o.extra) return { type: rng() < 0.7 ? 'extra' : 'pass' };
    if (o.ponRed && rng() < 0.5) return { type: 'ponRed' };
    if (o.swap && rng() < 0.5) return { type: 'swap', give: o.swap[0] };
    if (o.minkan && rng() < 0.2) return { type: 'minkan' };
    if (o.pon && rng() < 0.15) return { type: 'pon', tiles: o.pon[0] };
    if (o.chi && rng() < 0.1) return { type: 'chi', tiles: o.chi[Math.floor(rng() * o.chi.length)].tiles };
    return { type: 'pass' };
  }
  if (o.tsumo) return { type: 'tsumo' };
  if (o.ankan.length && rng() < 0.5) return { type: 'ankan', t: o.ankan[0] };
  if (o.kakan.length && rng() < 0.5) return { type: 'kakan', t: o.kakan[0] };
  if (o.riichi.length && rng() < 0.6) return { type: 'riichi', tile: o.riichi[Math.floor(rng() * o.riichi.length)] };
  const k = g.s.k;
  const after = (id) => shanten(counts34(k.hands[seat].filter((x) => x !== id)), k.melds[seat].length);
  const scored = o.discard.map((id) => ({ id, sh: after(id) + rng() * 0.9 }));
  const tile = scored.sort((a, b) => a.sh - b.sh)[0].id;
  return o.facedown && rng() < 0.4 ? { type: 'discard', tile, facedown: true } : { type: 'discard', tile };
}

// A whole game (in the back room the players also play tricks and accuse),
// saved and parsed again like the store does. Every hand's mjai log and
// result as it was played are kept apart, to compare.
function playGame(seed, config = {}) {
  const rng = mulberry32(seed);
  const g = Game.create(['A', 'B', 'C', 'D'], config, rng);
  const played = [];
  for (let steps = 0; g.s.phase !== 'end'; steps++) {
    assert.ok(steps < 20000, 'the game ends');
    g.time = steps * 10;
    const seat = g.pendingSeats()[0];
    if (g.s.phase === 'result') {
      if (!played.some((p) => p.k === g.s.k)) played.push({ k: g.s.k, mjai: JSON.stringify(g.s.k.mjai), result: g.s.result });
      g.act(seat, { type: 'ok' });
      continue;
    }
    if (g.s.phase === 'coin') {
      g.act(seat, { type: 'coin', call: rng() < 0.5 ? 'cara' : 'sello' });
      continue;
    }
    const accuse = g.dueAccusation(seat);
    const trick = accuse === null && config.cheats ? botCheat(g, seat, rng) : null;
    const a = accuse !== null ? { type: 'accuse', target: accuse } : trick || randomMove(g, seat, rng);
    try {
      g.act(seat, a);
    } catch {
      g.defaultAction(seat);
    }
    // an illegal move asked for leaves nothing in the record
    try {
      g.act(seat, { type: 'nonsense' });
    } catch { /* expected */ }
  }
  return { g, played, recs: JSON.parse(JSON.stringify(g.s.recs)) };
}

function checkReplay({ g, played, recs }) {
  assert.equal(g.s.rec, null, 'the last hand is closed at the end');
  assert.equal(recs.length, played.length, 'one record per hand');
  recs.forEach((rec, n) => {
    assert.equal(rec.n, n);
    const { game } = replayHand(rec);
    assert.equal(game.s.phase, 'result', `hand ${n} replays to its result`);
    assert.equal(JSON.stringify(game.s.k.mjai), played[n].mjai, `hand ${n}: same moves`);
    assert.equal(JSON.stringify(rec.mjai), played[n].mjai, `hand ${n}: the record keeps its log`);
    // the coin of a blood duel is tossed after the result: the replay stops before
    const plain = (r) => {
      const { ready, ...x } = JSON.parse(JSON.stringify(r));
      if (x.blood) x.blood.tosses = null;
      return x;
    };
    assert.deepEqual(plain(game.s.result), plain(played[n].result), `hand ${n}: same result`);
    const { ready, ...result } = JSON.parse(JSON.stringify(played[n].result));
    assert.deepEqual(rec.result, result, `hand ${n}: the record keeps its result`);
    assert.ok(rec.acts.every((x) => typeof x.t === 'number' && x.a.type !== 'nonsense'));
  });
}

const plainGame = playGame(1);
test('every hand of a game is played again from its record', () => {
  checkReplay(plainGame);
  const kinds = new Set();
  for (const seed of [2, 3]) {
    const game = playGame(seed, { rounds: 2 });
    checkReplay(game);
    for (const r of game.recs) for (const e of r.mjai) kinds.add(e.type);
  }
  for (const k of ['chi', 'pon', 'reach', 'hora', 'ryukyoku']) assert.ok(kinds.has(k), `the games have ${k}`);
});

test('the record also plays again fluid wall, blood and back-room games', () => {
  checkReplay(playGame(5, { wall: 'yakuman' }));
  checkReplay(playGame(6, { blood: 'akagi', washizu: true }));
  checkReplay(playGame(7, { cheats: true }));
  checkReplay(playGame(8, { cheats: true, blood: 'washizu' }));
});

test('the record plays again a game with Saki cards: the picks, the face-down discards and the extra turns', () => {
  for (const [seed, cards] of [[12, 'saki'], [10, 'race']]) {
    const game = playGame(seed, { cards });
    checkReplay(game);
    const acts = game.recs.flatMap((r) => r.acts.map((x) => x.a));
    assert.ok(acts.some((a) => a.type === 'pick' && a.card), 'the picks are recorded');
    if (cards === 'saki') assert.ok(acts.some((a) => a.facedown), 'a face-down discard is recorded');
    if (cards === 'saki') assert.ok(acts.some((a) => a.type === 'extra'), 'an extra turn taken is recorded');
  }
});

test('a replay can stop at a move or at a time', () => {
  const { recs } = plainGame;
  const rec = recs[0];
  const { game, applied } = replayHand(rec, { upto: 5 });
  assert.equal(applied, 5);
  assert.equal(game.s.phase === 'turn' || game.s.phase === 'response', true);
  const t = rec.acts[10].t;
  const later = replayHand(rec, { until: t });
  assert.ok(later.applied >= 10 && rec.acts.slice(0, later.applied).every((x) => x.t <= t));
  // a record whose random numbers were tampered with does not replay silently
  assert.throws(() => replayHand({ ...rec, rng: rec.rng.slice(0, 10) }), /random numbers/);
});

test('the server saves a finished game, hand by hand, with what the game was', async () => {
  const { handle, recordKeys, RECORD_TTL } = await import('../server/handler.js');
  const { createStore } = await import('../server/store.js');
  globalThis.__mjStore = new Map();
  const store = createStore({});
  const token = 'f'.repeat(32);
  let now = 5_000_000;
  const call = async (body) => (await handle({ room: 'bots-rec', token, ...body }, store, now)).body;
  let v = await call({ op: 'join', name: 'Yo', hb: true });
  assert.equal(v.status, 'playing');
  assert.equal(v.record, undefined, 'no record link while the game is played');
  for (let i = 0; v.status === 'playing'; i++) {
    assert.ok(i < 5000, 'the game ends');
    now += 3000; // the player never acts: the clock plays for them
    v = await call({ op: 'poll', since: -1 });
  }
  assert.equal(v.status, 'finished');
  assert.match(v.record, /^[a-f0-9]{16}$/);
  const meta = JSON.parse(await store.get(recordKeys.game(v.record)));
  assert.equal(meta.room, 'bots-rec');
  assert.equal(meta.practice, true);
  assert.deepEqual(meta.final, v.game.final);
  assert.ok(meta.ended && meta.started < meta.ended);
  assert.equal(meta.players[0].bot || meta.players.some((p) => !p.bot), true);
  assert.equal(JSON.stringify(meta).includes(token), false, 'no tokens in the record');
  assert.ok(meta.hands.length >= 4);
  assert.deepEqual(meta.hands.map((h) => h.n), meta.hands.map((_, i) => i));
  const entry = globalThis.__mjStore.get(recordKeys.game(v.record));
  assert.ok(entry.exp - now > RECORD_TTL - 1000, 'kept for long');
  const room = JSON.parse(await store.get('mj:room:bots-rec'));
  assert.deepEqual(room.game.recs, [], 'the closed hands leave the room');
  let last = null;
  for (let n = 0; n < meta.hands.length; n++) {
    const rec = JSON.parse(await store.get(recordKeys.hand(v.record, n)));
    const { game } = replayHand(rec);
    assert.equal(JSON.stringify(game.s.k.mjai), JSON.stringify(rec.mjai), `hand ${n} plays again`);
    assert.ok(rec.acts.every((a, i) => a.t >= rec.t0 && (i === 0 || a.t >= rec.acts[i - 1].t)), 'moves in time order');
    assert.equal(JSON.stringify(game.s.result.scores), JSON.stringify(rec.result.scores));
    last = rec;
  }
  // the last hand's scores are the final ones (the top takes the deposits left)
  const left = v.game.final.reduce((a, f) => a + f.score, 0) - last.result.scores.reduce((a, b) => a + b, 0);
  assert.equal(left % 1000, 0);
});
