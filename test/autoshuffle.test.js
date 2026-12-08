import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMachine, machinePhase, SHUFFLE_SECONDS } from '../public/js/three3d/autoshuffle.js';

// small deterministic generator, so a failure can be reproduced
const lcg = (seed) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const RADIUS = 9.1;
const GATES = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const machine = (seed) => createMachine({ hw: 0.43, hh: 0.573, radius: RADIUS, gates: GATES, rand: lcg(seed) });

test('the machine shuffles for a whole minute, unless the hand ends first', () => {
  assert.equal(SHUFFLE_SECONDS, 60);
  assert.deepEqual(machinePhase(0), { phase: 'spin', left: 60000 });
  assert.deepEqual(machinePhase(59000), { phase: 'spin', left: 1000 });
  assert.deepEqual(machinePhase(60000), { phase: 'drain', since: 0 });
  // a hand that lasts longer does not keep it going
  assert.deepEqual(machinePhase(75000, 70000), { phase: 'drain', since: 15000 });
  // a hand over in 40 s cuts it short then
  assert.deepEqual(machinePhase(39000, 40000), { phase: 'spin', left: 1000 });
  assert.deepEqual(machinePhase(41000, 40000), { phase: 'drain', since: 1000 });
});

test('the tiles pour into the tub, swirl round it both ways and never sink into each other', () => {
  for (const seed of [1, 2]) {
    const m = machine(seed);
    assert.equal(m.inside(), 0);
    m.pour();
    // 3 s at 30 fps: all of them have dropped in and lie on the disc
    for (let f = 0; f < 90; f++) m.step(1 / 30);
    assert.equal(m.tiles.filter((t) => t.state === 'tub').length, 136, `seed ${seed}: not all in the tub`);
    let worst = 0;
    let path = 0;
    let near = 0;
    let far = 0;
    const turns = new Set();
    for (let f = 0; f < 20 * 30; f++) {
      const before = m.tiles.map((t) => [t.x, t.z]);
      m.step(1 / 30);
      m.tiles.forEach((t, i) => {
        path += Math.hypot(t.x - before[i][0], t.z - before[i][1]);
        const r = Math.hypot(t.x, t.z);
        assert.ok(r < RADIUS, `seed ${seed}: a tile left the tub (${r.toFixed(2)})`);
        if (r < 5) near++;
        if (r > 8) far++;
      });
      if (Math.abs(m.omega) > 1) turns.add(Math.sign(m.omega));
      worst = Math.max(worst, m.maxOverlap());
    }
    const speed = path / 136 / 20;
    assert.ok(speed > 3, `seed ${seed}: tiles barely move (${speed.toFixed(2)} units/s)`);
    assert.ok(near > 0 && far > 0, `seed ${seed}: the tiles keep to one band of the tub`);
    assert.equal(turns.size, 2, `seed ${seed}: the disc never changed direction`);
    // a corner may ride over a neighbour for a moment, never deep
    assert.ok(worst < 0.3, `seed ${seed}: tiles overlap by ${worst.toFixed(3)}`);
  }
});

test('once drained, every tile has gone out through one of the four gates', () => {
  const m = machine(3);
  m.pour();
  for (let f = 0; f < 5 * 30; f++) m.step(1 / 30);
  m.drain();
  assert.equal(m.mode, 'drain');
  let f = 0;
  const outAt = new Map();
  while (m.inside() > 0 && f < 40 * 30) {
    m.step(1 / 30);
    f++;
    // where each one crosses the tub's wall
    m.tiles.forEach((t, i) => {
      if (t.state === 'exit' && Math.hypot(t.x, t.z) > RADIUS && !outAt.has(i)) outAt.set(i, [t.x, t.z]);
    });
  }
  assert.equal(m.inside(), 0, 'tiles left in the tub');
  assert.ok(f / 30 < 30, `the lifts took ${(f / 30).toFixed(1)} s to fill`);
  assert.equal(m.mode, 'idle');
  assert.equal(outAt.size, 136);
  for (const [x, z] of outAt.values()) {
    // across the gate's line, it is at most a little off its middle
    const side = Math.min(Math.abs(x), Math.abs(z));
    assert.ok(side < 0.45, `a tile went through the wall ${side.toFixed(2)} off a gate`);
  }
});

test('coming in halfway through the shuffle, the tiles are already spread over the tub', () => {
  const m = machine(4);
  m.scatter();
  assert.equal(m.inside(), 136);
  assert.equal(m.maxOverlap(), 0);
  for (const t of m.tiles) assert.ok(Math.hypot(t.x, t.z) < RADIUS);
  assert.ok(Math.abs(m.omega) > 1, 'the disc is already turning');
  m.clear();
  assert.equal(m.inside(), 0);
  assert.equal(m.mode, 'idle');
});
