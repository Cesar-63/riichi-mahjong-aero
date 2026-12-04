// The commentary's numbers without AI (#67): server/engine/analysis.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../server/engine/game.js';
import { analyzeHand, analyzeMove, liveTiles, threats, yakuTargets } from '../server/engine/analysis.js';
import { parseIds, parseTypes, tileType } from '../public/js/shared/tiles.js';

const T = (s) => parseTypes(s)[0];

// A table whose hands are given (seat 0 deals and has drawn).
function table(hands, front = '') {
  const g = Game.create(['A', 'B', 'C', 'D'], {}, () => 0.5);
  const used = new Set();
  const k = g.s.k;
  k.hands = hands.map((h) => parseIds(h, used));
  const first = parseIds(front, used);
  const rest = Array.from({ length: 136 }, (_, i) => i).filter((i) => !used.has(i));
  k.dead = rest.splice(rest.length - 14, 14);
  k.wall = [...first, ...rest];
  k.mjai = [];
  g.draw(0);
  return g;
}

test('live tiles: what the seat has not seen', () => {
  const g = table(['1112345678999m', '123456789p1112z', '123456789s2233z', '2345678p3456s77z'], '1m');
  const live = liveTiles(g.s, 0);
  assert.equal(live[T('1m')], 0, 'all four 1m in my hand');
  // a rival's hand is not in sight
  assert.equal(live[T('1z')], 4);
  const dora = tileType(g.s.k.dead[4]);
  assert.equal(live[dora], 4 - g.s.k.hands[0].filter((x) => tileType(x) === dora).length - 1, 'the indicator is in sight');
});

test('shanten and useful tiles of a hand', () => {
  const g = table(['123m456p789s1122z', '123456789p3344z', '123456789s5566z', '2345678m3456s77z'], '5z');
  const h = analyzeHand(g.s, 0);
  assert.equal(h.shanten, 0);
  assert.ok(h.discards, '14 tiles: what each discard leaves');
  const best = h.discards[0];
  assert.equal(best.shanten, 0);
  assert.equal(best.t, T('5z'), 'the drawn haku goes');
  assert.ok(best.useful > 0);
  g.act(0, { type: 'discard', tile: g.s.k.drawn });
  const after = analyzeHand(g.s, 0);
  assert.deepEqual(after.useful.tiles.map((x) => x.t).sort((a, b) => a - b), [T('1z'), T('2z')]);
  const live = liveTiles(g.s, 0);
  assert.equal(after.useful.total, live[T('1z')] + live[T('2z')], 'the copies of the waits left');
});

test('danger against a riichi: genbutsu, suji, honors', () => {
  const g = table(['147m258p369s1234z', '123456789p1155s', '23456789s22334z', '2345678m3456p77z'], '7z');
  const k = g.s.k;
  // seat 1 declared riichi and threw 4m; after it, seat 2 threw 6p
  k.riichi[1] = { double: false, ippatsu: false };
  const four = k.wall.find((x) => tileType(x) === T('4m'));
  k.wall.splice(k.wall.indexOf(four), 1);
  k.discards[1].push({ tile: four, tsumogiri: false, riichi: true, called: false });
  k.mjai.push({ type: 'reach', actor: 1 }, { type: 'dahai', actor: 1, pai: '4m' }, { type: 'dahai', actor: 2, pai: '6p' });
  const list = threats(g.s, 0);
  assert.deepEqual(list.map((x) => x.seat), [1]);
  assert.ok(list[0].safe.has(T('4m')) && list[0].safe.has(T('6p')));
  const h = analyzeHand(g.s, 0);
  const danger = (s) => h.discards.find((d) => d.t === T(s)).danger;
  assert.equal(danger('4m'), 0, 'genbutsu');
  assert.equal(danger('1m'), 2, '1m is suji of the 4m');
  assert.equal(danger('7m'), 2, '7m too');
  assert.equal(danger('5p'), 4, 'a middle tile with no suji');
  assert.equal(danger('3s'), 4);
  assert.ok(danger('7z') <= 3, 'an honor');
});

test('yaku a hand can aim at', () => {
  const g = table(['234m567p345s5566z', '1112345678999m', '123456789s1122z', '13579m2468p1357s'], '8m');
  const keys = yakuTargets(g.s, 0).map((y) => y.key);
  assert.ok(keys.includes('riichi'));
  assert.ok(keys.includes('haku') && keys.includes('hatsu'), 'a pair of each dragon is one tile from yakuhai');
  const honitsu = table(['1235689m11z2p3p55z', '456789p1234567s', '123456789s2233z', '2345678m3456p77z'], '9m');
  const y = yakuTargets(honitsu.s, 0).find((x) => x.key === 'honitsu');
  assert.equal(y.need, 2, 'the two pinzu go');
  assert.equal(y.suit, 0);
});

test('a move: the discard made against the most efficient one', () => {
  const g = table(['123m456p789s1122z', '123456789p3344z', '123456789s5566z', '2345678m3456s77z'], '9m');
  const before = JSON.parse(JSON.stringify(g.s));
  const bad = g.s.k.hands[0].find((x) => tileType(x) === T('3m'));
  const act = { seat: 0, a: { type: 'discard', tile: bad } };
  g.act(0, act.a);
  const c = analyzeMove(before, act, g.s);
  assert.equal(c.kind, 'discard');
  assert.equal(c.shantenBefore, 0);
  assert.equal(c.chosen.shanten, 1, 'breaking the sequence loses tenpai');
  assert.equal(c.best.shanten, 0);
  assert.equal(c.best.t, T('9m'));
  assert.equal(c.useful.total > 0, true);
});
