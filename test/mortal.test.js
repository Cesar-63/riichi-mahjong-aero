import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../server/engine/game.js';
import { mjaiView } from '../server/engine/mjai.js';
import { majiangAction } from '../server/engine/majiang-bot.js';
import { encode, OBS_ROWS } from '../server/engine/mortal/encoder.js';
import { mortalAction } from '../server/engine/mortal/mortal-bot.js';
import { parseIds, tileType, isAka } from '../public/js/shared/tiles.js';

function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// As in bot.test.js: chosen hands and wall front, seat 0 draws first.
function scripted(hands, wallStr, { kyokuNum = 0, scores } = {}) {
  const g = Game.create(['A', 'B', 'C', 'D'], {}, mulberry32(7));
  g.s.kyokuNum = kyokuNum;
  if (scores) g.s.players.forEach((p, i) => { p.score = scores[i]; });
  const used = new Set();
  const k = g.s.k;
  k.hands = hands.map((h) => parseIds(h, used));
  const wallFront = parseIds(wallStr, used);
  const others = Array.from({ length: 136 }, (_, i) => i).filter((i) => !used.has(i));
  k.dead = others.splice(others.length - 14, 14);
  k.wall = [...wallFront, ...others];
  k.drawn = null;
  k.mjai = [];
  g.logStart();
  g.draw(0);
  return g;
}

const RON_HANDS = ['4m11z22z33z44z55z66z', '23m456p789s11p678s', '19m19p19s1234z56z7z', '258m258p258s1357z'];

test('the encoder sees the dealer\'s first decision, and only the dealer\'s', () => {
  const g = Game.create(['A', 'B', 'C', 'D'], {}, mulberry32(3));
  const log = g.s.k.mjai;
  const r = encode(mjaiView(log, 0), 0);
  assert.ok(r && r.cans.discard);
  assert.equal(r.obs.length, OBS_ROWS * 34);
  assert.equal(r.mask.length, 46);
  // the discard mask is exactly the tile kinds in hand (red fives apart)
  const kinds = new Set(g.s.k.hands[0].map((id) => (isAka(id) ? 34 + Math.floor(tileType(id) / 9) : tileType(id))));
  for (let a = 0; a <= 36; a++) assert.equal(!!r.mask[a], kinds.has(a), `discard ${a}`);
  assert.equal(encode(mjaiView(log, 1), 1), null, 'seat 1 has nothing to decide');
});

test('a hard bot wins by tsumo and by ron', async () => {
  let g = scripted(['23m456p789s11p678s', '4m11z22z33z44z55z66z', '19m19p19s1234z56z7z', '258m258p258s1357z'], '1m');
  assert.deepEqual(await mortalAction(g, 0), { type: 'tsumo' });
  g = scripted(RON_HANDS, '9p');
  g.act(0, { type: 'discard', tile: g.s.k.hands[0].find((id) => tileType(id) === 3) });
  assert.deepEqual(await mortalAction(g, 1), { type: 'ron' });
});

test('a hard bot does not win into last place either', async () => {
  const g = scripted(RON_HANDS, '9p', { kyokuNum: 3, scores: [40000, 10000, 25000, 25000] });
  g.act(0, { type: 'discard', tile: g.s.k.hands[0].find((id) => tileType(id) === 3) });
  assert.deepEqual(await mortalAction(g, 1), { type: 'pass' });
});

test('two hard bots play a whole game with two normal ones, always with a legal move', async () => {
  const g = Game.create(['H0', 'N1', 'H2', 'N3'], {}, mulberry32(21));
  const seen = {};
  for (let steps = 0; g.s.phase !== 'end'; steps++) {
    assert.ok(steps < 5000, 'terminates');
    const seat = g.pendingSeats()[0];
    if (g.s.phase === 'result') {
      g.act(seat, { type: 'ok' });
      continue;
    }
    let a;
    if (seat % 2 === 0) {
      a = await mortalAction(g, seat);
      assert.ok(a, `Mortal's choice maps to a legal move (${g.s.phase})`);
      seen[a.type] = (seen[a.type] || 0) + 1;
    } else a = majiangAction(g, seat);
    g.act(seat, a);
  }
  assert.equal(g.s.final.reduce((n, f) => n + f.score, 0), 100000);
  assert.ok(seen.discard > 0 && seen.pass > 0);
});

test('Mortal reviews a recorded hand: every decision of a seat, the move made and the loss', async () => {
  const { reviewHand, actualAction, describeAction } = await import('../server/engine/mortal/review.js');
  // what a seat did, read from the log
  const log = [
    { type: 'start_kyoku' },
    { type: 'tsumo', actor: 0, pai: '5mr' },
    { type: 'dahai', actor: 0, pai: '5mr', tsumogiri: true },
    { type: 'chi', actor: 1, target: 0, pai: '5m', consumed: ['6m', '7m'] },
    { type: 'dahai', actor: 1, pai: 'E', tsumogiri: false },
    { type: 'tsumo', actor: 2, pai: '1p' },
  ];
  assert.equal(actualAction(log, 2, 0), 34, 'the red five');
  assert.equal(actualAction(log, 3, 1), 38, 'chi with the called tile lowest');
  assert.equal(actualAction(log, 3, 2), 45, 'seat 2 let it go');
  assert.equal(actualAction(log, 5, 2), 45, 'and the east, drawing next');
  assert.deepEqual(describeAction(37), { kind: 'riichi' });
  assert.deepEqual(describeAction(35), { kind: 'discard', pai: '5pr' });

  const g = Game.create(['A', 'B', 'C', 'D'], {}, mulberry32(21));
  while (g.s.phase !== 'result') {
    const seat = g.pendingSeats()[0];
    g.act(seat, majiangAction(g, seat));
  }
  const decisions = await reviewHand(g.s.k.mjai, 0);
  assert.ok(decisions.length >= 5, 'one per decision');
  for (const d of decisions) {
    assert.ok(d.loss >= 0);
    assert.equal(d.options[0].action, d.best);
    assert.equal(d.options[0].loss, 0);
    assert.equal(d.loss === 0, d.actual === d.best || d.options.some((o) => o.action === d.actual && o.loss === 0));
  }
  // seat 0's discards are all there
  const discards = g.s.k.mjai.filter((e) => e.type === 'dahai' && e.actor === 0).length;
  assert.ok(decisions.filter((d) => d.actual <= 36).length >= discards - 2);
});
