import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PANEL, panelState, domeHop, sweepPose } from '../public/js/three3d/autopanel.js';

const players = (scores) => scores.map((score) => ({ score }));

test('the console: every side shows its player’s wind and score, the dealer’s lamp and the first dealer', () => {
  // East 1: seat 0 deals (and dealt first); I am seat 0
  let s = panelState({ seat: 0, dealer: 0, round: 0, kyokuNum: 0, honba: 0, kyoutaku: 0, players: players([25000, 24000, 26000, 25000]) });
  assert.deepEqual(s.sides.map((x) => x.wind), ['東', '南', '西', '北']);
  assert.deepEqual(s.sides.map((x) => x.dealer), [true, false, false, false]);
  assert.deepEqual(s.sides.map((x) => x.first), [true, false, false, false]);
  assert.equal(s.round, '東1局');
  // South 2, seat 1 deals, 2 honba and a deposit; I am seat 2: my right is
  // seat 3, across is seat 0 (the first dealer), my left is seat 1 (East):
  // I am South
  s = panelState({ seat: 2, dealer: 1, round: 1, kyokuNum: 1, honba: 2, kyoutaku: 1, players: players([31000, 18000, 26000, 25000]) });
  assert.deepEqual(s.sides.map((x) => x.rel), [0, 1, 2, 3]);
  assert.deepEqual(s.sides.map((x) => x.wind), ['南', '西', '北', '東']);
  assert.deepEqual(s.sides.map((x) => x.score), [26000, 25000, 31000, 18000]);
  assert.deepEqual(s.sides.map((x) => x.dealer), [false, false, false, true]);
  assert.deepEqual(s.sides.map((x) => x.first), [false, false, true, false]);
  assert.equal(s.round, '南2局');
  assert.equal(s.honba, 2);
  assert.equal(s.deposits, 1);
  // the key changes with what it shows, so the face is drawn again
  const again = panelState({ seat: 2, dealer: 1, round: 1, kyokuNum: 1, honba: 2, kyoutaku: 1, players: players([31000, 18000, 26000, 25000]) });
  assert.equal(again.key, s.key);
  assert.notEqual(panelState({ seat: 2, dealer: 1, round: 1, kyokuNum: 1, honba: 2, kyoutaku: 1, players: players([30000, 19000, 26000, 25000]) }).key, s.key);
});

test('the dice in the dome: they hop and spin, ever less, and end still where they lie', () => {
  const end = domeHop(1, 0.3);
  assert.equal(end.spin, 0);
  for (const k of ['dx', 'dy', 'dz']) assert.ok(Math.abs(end[k]) < 1e-9, k);
  assert.equal(domeHop(0, 0.3, { turns: 4 }).spin, 4);
  let lastSpin = Infinity;
  for (let u = 0; u <= 1; u += 0.01) {
    const h = domeHop(u, 0.7, { reach: 0.12, hop: 0.2 });
    assert.ok(h.dy >= 0 && h.dy <= 0.2 + 1e-9);
    assert.ok(Math.hypot(h.dx, h.dz) <= 0.12 + 1e-9);
    assert.ok(h.spin <= lastSpin);
    lastSpin = h.spin;
  }
  // a die (0.45) beside the other stays inside the dome as it hops
  const DIE = 0.45;
  for (let u = 0; u <= 1; u += 0.01) {
    const h = domeHop(u, 0.2, { reach: 0.12, hop: 0.2 });
    const x = DIE / 2 + 0.025 + Math.abs(h.dx);
    assert.ok(Math.hypot(x + DIE / 2, Math.abs(h.dz) + DIE / 2) < PANEL.dome + 0.05);
    assert.ok(DIE / 2 + h.dy + DIE / 2 < PANEL.dome);
  }
});

test('the tiles of the hand that ended go down the opening, over the walls when they come from further out', () => {
  const D = 0.74;
  // a tile of a hand, standing far out: lies down, slides in over the
  // walls (two tiles high, between 9.8 and 11.2 from the middle) and drops
  const x0 = 3;
  const z0 = 12.6;
  const r0 = Math.hypot(x0, z0);
  const start = sweepPose(x0, 0.67, z0, 0, { thick: D });
  assert.deepEqual([start.x, start.y, start.z, start.flat, start.gone], [x0, 0.67, z0, 0, false]);
  for (let u = 0; u <= 1; u += 0.005) {
    const at = sweepPose(x0, 0.67, z0, u, { thick: D });
    const r = Math.hypot(at.x, at.z);
    // along its own line to the middle, never past the edge of the opening
    assert.ok(Math.abs(at.x * z0 - at.z * x0) < 1e-6);
    assert.ok(r <= r0 + 1e-9 && r >= PANEL.opening - 0.56);
    if (r > 9.8 && r < 11.2) assert.ok(at.y - D / 2 > 2 * D, `over the wall at ${r.toFixed(2)}`);
  }
  const end = sweepPose(x0, 0.67, z0, 1, { thick: D });
  assert.ok(end.gone && end.y < -1.5 && end.flat === 1);
  assert.ok(Math.hypot(end.x, end.z) < PANEL.opening);
  // a discard near the middle just slides in, flat on the top
  for (let u = 0; u < 0.8; u += 0.02) assert.ok(Math.abs(sweepPose(0, D / 2, 4, u, { thick: D }).y - D / 2) < 1e-9);
});
