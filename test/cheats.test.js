import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../server/engine/game.js';
import { ownWall, tenpaiTypes, botCheat, tsubameBlock } from '../server/engine/cheats.js';
import { mjaiView, mjaiTile } from '../server/engine/mjai.js';
import { majiangAction } from '../server/engine/majiang-bot.js';
import { counts34, tileType, doraFromIndicator } from '../public/js/shared/tiles.js';
import { CHEATS, slotSeat } from '../public/js/shared/cheats.js';
import { handle } from '../server/handler.js';
import { createStore } from '../server/store.js';

function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The decisions before a hand (phase 'prehand'): picks by seat, nobody
// else plays a trick.
function answer(g, picks = {}) {
  while (g.s.phase === 'prehand') {
    const x = g.pendingSeats()[0];
    g.act(x, { type: 'prehand', kind: picks[x] ?? null });
  }
}
const garito = (seed = 1, picks = {}) => {
  const g = Game.create(['A', 'B', 'C', 'D'], { cheats: true }, mulberry32(seed));
  answer(g, picks);
  return g;
};
const indexOfSlot = (k, slot) => slot - (122 - k.wall.length - k.pops);

function checkTiles(g) {
  const k = g.k;
  const ids = [
    ...k.wall,
    ...k.dead.slice(k.kanCount),
    ...k.hands.flat(),
    ...k.melds.flat().flatMap((m) => m.tiles),
    ...k.discards.flat().filter((d) => !d.called).map((d) => d.tile),
  ];
  assert.equal(new Set(ids).size, ids.length, 'no duplicated tiles');
  assert.equal(ids.length, 136 - k.kanCount, 'tile count');
  const total = g.s.players.reduce((a, p) => a + p.score, 0) + g.s.kyoutaku * 1000;
  assert.equal(total, 100000, 'points conserved');
}

// The concealed hand a seat would rebuild from its own view of the mjai log
// (what the bots do) matches the real one, tile name by tile name.
function checkLog(g, seat) {
  const held = new Map();
  const add = (name, n) => held.set(name, (held.get(name) || 0) + n);
  for (const e of mjaiView(g.k.mjai, seat)) {
    if (e.type === 'start_kyoku') e.tehais[seat].forEach((x) => add(x, 1));
    if (e.actor !== seat) continue;
    if (e.type === 'tsumo') add(e.pai, 1);
    if (e.type === 'dahai') add(e.pai, -1);
    if (['chi', 'pon', 'daiminkan', 'ankan', 'kakan'].includes(e.type)) {
      for (const x of e.consumed) add(x, -1);
      if (e.type === 'kakan') add(e.pai, -1);
    }
    for (const n of held.values()) assert.ok(n >= 0, 'never a tile the seat does not hold');
  }
  const real = new Map();
  for (const id of g.k.hands[seat]) real.set(mjaiTile(id), (real.get(mjaiTile(id)) || 0) + 1);
  for (const [name, n] of held) assert.equal(n, real.get(name) || 0, `log of seat ${seat}: ${name}`);
}

test('before the hand: tsumikomi only for the dealer; it stacks the deal and loads the dice', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const g = Game.create(['A', 'B', 'C', 'D'], { cheats: true }, mulberry32(seed));
    assert.equal(g.s.phase, 'prehand', 'the dealer always has a choice in the first hand');
    for (const x of [1, 2, 3]) assert.equal(g.prehandOptions(x).includes('tsumikomi'), false, 'only the dealer loads the dice');
    assert.equal(g.view(0).options.kind, 'prehand');
    assert.ok(g.view(0).options.tricks.includes('tsumikomi'));
    assert.equal(g.k.hands[0].length, 0, 'nothing dealt yet');
    assert.throws(() => g.act(0, { type: 'discard', tile: 0 }));
    answer(g, { 0: 'tsumikomi' });
    const k = g.k;
    assert.equal(g.s.phase, 'turn');
    const c = counts34(k.hands[0]);
    const dragon = [31, 32, 33].find((t) => c[t] >= 3);
    assert.ok(dragon !== undefined, `seed ${seed}: a dragon triplet`);
    assert.equal(doraFromIndicator(tileType(k.dead[4])), dragon, 'the triplet is dora');
    assert.equal((k.dice[0] + k.dice[1] - 1) % 4, 0, 'the loaded dice break the dealer\'s own wall');
    assert.equal(g.s.cheats.uses[0].tsumikomi, CHEATS.tsumikomi.uses - 1);
    assert.ok(g.s.events.some((e) => e.type === 'cheat' && e.seat === 0 && e.kind === 'tsumikomi'));
    checkTiles(g);
    for (let x = 0; x < 4; x++) checkLog(g, x);
  }
});

test('before the hand: tsubame-gaeshi swaps the whole hand with the bottom row of the block in front', () => {
  let played = 0;
  let without = 0;
  for (let seed = 1; seed <= 80; seed++) {
    const g = Game.create(['A', 'B', 'C', 'D'], { cheats: true }, mulberry32(seed));
    for (let x = 0; x < 4; x++) {
      if (tsubameBlock(g.k.breakStack, x)) continue;
      without++;
      assert.equal(g.prehandOptions(x).includes('tsubame'), false, 'no block in front: not in the air');
    }
    const seat = [0, 1, 2, 3].find((x) => g.prehandOptions(x).includes('tsubame'));
    if (seat === undefined) continue;
    played++;
    // the same deal without the trick, to compare
    const clean = garito(seed);
    answer(g, { [seat]: 'tsubame' });
    const k = g.k;
    const e = g.s.events.find((x) => x.type === 'cheat' && x.kind === 'tsubame');
    assert.equal(e.seat, seat);
    assert.equal(e.stacks.length, 13);
    e.stacks.forEach((n, i) => {
      if (i) assert.equal(n, e.stacks[i - 1] + 1, 'a block in a row');
      assert.equal(slotSeat(k.breakStack, 2 * n), seat, 'in front of the cheat');
    });
    // the cheat's whole part of the wall was live: 17 stacks, none dealt, none dead
    const part = [];
    for (let n = 0; n < 68; n++) if (slotSeat(k.breakStack, 2 * n) === seat) part.push(n);
    assert.equal(part.length, 17);
    assert.ok(part.every((n) => n >= 27 && n <= 60), 'the whole wall in front, live');
    // the bottom row of the block holds the hand that was dealt
    const dealt = clean.k.mjai[0].tehais[seat].slice().sort();
    const bottom = e.stacks.map((n) => mjaiTile(k.wall[indexOfSlot(k, 2 * n + 1)])).sort();
    assert.deepEqual(bottom, dealt);
    // the others' deals are untouched
    for (let x = 0; x < 4; x++) if (x !== seat) assert.deepEqual(k.mjai[0].tehais[x], clean.k.mjai[0].tehais[x]);
    // the new hand is ready
    const thirteen = k.hands[seat].filter((id) => !(seat === g.dealer() && id === k.drawn));
    assert.equal(thirteen.length, 13);
    assert.ok(g.realWaits(seat, thirteen).length > 0, `seed ${seed}: tenpai`);
    assert.equal(g.s.cheats.uses[seat].tsubame, 0);
    checkTiles(g);
    for (let x = 0; x < 4; x++) checkLog(g, x);
  }
  assert.ok(played > 15, `played ${played}`);
  assert.ok(without > 80, 'most of the time a seat has no whole wall in front');
});

test('oruga: a hand tile into the own part of the wall, the tile asked for out of it', () => {
  let played = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const g = garito(seed);
    const seat = g.k.turn;
    const v = g.view(seat);
    // the deal (or the dead wall) may have taken all of the seat's part
    if (!ownWall(g.k, seat).length) {
      assert.equal(v.cheats.can.oruga, false);
      continue;
    }
    played++;
    assert.ok(v.cheats.can.oruga);
    assert.ok(v.cheats.wall.length > 0);
    // the wall shown is the seat's own part
    for (const w of v.cheats.wall) assert.equal(slotSeat(g.k.breakStack, w.slot), seat);
    // somebody else's part of the wall is refused
    const other = g.k.wall.find((_, i) => !ownWall(g.k, seat).includes(i));
    assert.throws(() => g.act(seat, { type: 'cheat', kind: 'oruga', give: g.k.hands[seat][0], take: other }));
    const take = v.cheats.wall[seed % v.cheats.wall.length].id;
    const give = seed % 2 ? g.k.drawn : g.k.hands[seat][0];
    g.act(seat, { type: 'cheat', kind: 'oruga', give, take });
    assert.ok(g.k.hands[seat].includes(take));
    assert.ok(g.k.wall.includes(give));
    if (seed % 2) assert.equal(g.k.drawn, take, 'the drawn tile swapped stays the drawn one');
    assert.equal(g.s.cheats.uses[seat].oruga, CHEATS.oruga.uses - 1);
    const e = g.s.events.at(-1);
    assert.equal(e.type, 'cheat');
    assert.equal(e.kind, 'oruga');
    assert.equal(slotSeat(g.k.breakStack, e.slot), seat);
    // one trick a turn
    assert.equal(g.canCheat(seat, 'oruga'), false);
    checkTiles(g);
    checkLog(g, seat);
    // the bot still reads its hand from the log
    const a = majiangAction(g, seat);
    assert.ok(a && ['discard', 'riichi', 'tsumo', 'ankan', 'kakan', 'kyuushu'].includes(a.type));
  }
  assert.ok(played > 20);
});

test('tenpaiTypes: thirteen tiles in tenpai plus a tile that does not win', () => {
  const rng = mulberry32(7);
  const all = new Array(34).fill(4);
  for (let n = 0; n < 50; n++) {
    const types = tenpaiTypes(all, rng);
    assert.equal(types.length, 14);
  }
  assert.equal(tenpaiTypes(new Array(34).fill(0), rng, 5), null);
});

test('accusations are gone: "accuse" is no action', () => {
  const g = garito(3);
  assert.throws(() => g.act((g.k.turn + 1) % 4, { type: 'accuse', target: g.k.turn }));
  assert.equal('accused' in g.view(0).cheats, false);
});

test('no tricks outside the mode, in riichi, or out of uses', () => {
  const plain = Game.create(['A', 'B', 'C', 'D'], {}, mulberry32(1));
  assert.equal(plain.view(0).cheats, null);
  assert.throws(() => plain.act(plain.k.turn, { type: 'cheat', kind: 'tsubame' }));
  const g = garito(2);
  const seat = g.k.turn;
  const other = (seat + 1) % 4;
  assert.equal(g.canCheat(other, 'oruga'), false, 'only in the own turn');
  // the tricks of the start of a hand are never played in a turn
  assert.equal(g.canCheat(seat, 'tsumikomi'), false);
  assert.equal(g.canCheat(seat, 'tsubame'), false);
  assert.throws(() => g.act(seat, { type: 'cheat', kind: 'tsubame' }), /no puedes/);
  g.k.riichi[seat] = { double: false, ippatsu: true };
  assert.equal(g.canCheat(seat, 'oruga'), false);
  g.k.riichi[seat] = null;
  g.s.cheats.uses[seat].oruga = 0;
  assert.equal(g.canCheat(seat, 'oruga'), false);
  // the others never see what I have left or my wall
  const v = g.view(other);
  assert.equal(v.cheats.wall, null);
  assert.equal(v.cheats.uses.oruga, CHEATS.oruga.uses);
});

test('bots play their tricks and the games stay sound', () => {
  let tricks = 0;
  let before = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const rng = mulberry32(seed);
    const g = garito(seed + 100);
    for (let steps = 0; g.s.phase !== 'end'; steps++) {
      assert.ok(steps < 20000, 'terminates');
      const seat = g.pendingSeats()[0];
      const trick = botCheat(g, seat, rng);
      if (trick) {
        g.act(seat, trick);
        if (trick.type === 'cheat') tricks++;
        if (trick.type === 'prehand' && trick.kind) before++;
        if (g.s.phase !== 'result' && g.s.phase !== 'end') checkLog(g, seat);
      } else if (g.s.phase === 'turn') {
        const o = g.turnOptions(seat);
        if (o.tsumo) g.act(seat, { type: 'tsumo' });
        else g.act(seat, { type: 'discard', tile: o.discard.includes(g.k.drawn) ? g.k.drawn : o.discard[0] });
      } else g.defaultAction(seat);
      if (!['result', 'end', 'coin'].includes(g.s.phase)) checkTiles(g);
    }
  }
  assert.ok(tricks > 0, 'bots use the caterpillar');
  assert.ok(before > 0, 'and the tricks before a hand');
});

test('practice room in modo garito: tricks, the usual wall, view of my tricks', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  const now = 5_000_000;
  const token = 'f'.repeat(32);
  const call = async (body, room = 'bots-garito') => (await handle({ room, token, ...body }, store, now)).body;
  const v = await call({ op: 'join', name: 'Yo', cheats: 'garito', wall: 'yakuman', tiles: 'washizu' });
  assert.equal(v.game.cheatsMode, 'garito');
  assert.equal(v.game.wallMode, 'normal');
  assert.equal(v.game.tiles, 'normal');
  assert.ok(v.game.cheats.uses);
  // before the first hand: a pause only if I have a trick to pick
  if (v.game.phase === 'prehand') {
    assert.equal(v.game.options.kind, 'prehand');
    assert.ok(v.game.options.tricks.length > 0);
    assert.equal(v.game.intro, null, 'the shuffle waits for the choice');
    const after = await call({ op: 'act', action: { type: 'prehand', kind: v.game.options.tricks[0] } });
    assert.equal(after.error, undefined);
    assert.notEqual(after.game.phase, 'prehand');
    assert.ok(after.game.intro);
  } else assert.ok(v.game.intro);
  // not in rooms with people
  const room = await call({ op: 'join', name: 'Yo', cheats: 'garito' }, 'sala');
  assert.equal(room.status, 'lobby');
});

test('practice by teams in modo garito: my tricks through the server, before the hands too', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  let now = 7_000_000;
  const token = 'e'.repeat(32);
  const call = async (body) => (await handle({ room: 'bots-garito-t', token, ...body }, store, now)).body;
  let v = await call({ op: 'join', name: 'Yo', mode: 'teams', cheats: 'garito', timing: 'free' });
  const me = v.game.seat;
  let accusations = 0;
  let myTricks = 0;
  let myBefore = 0;
  for (let step = 0; step < 4000 && v.status === 'playing'; step++) {
    now += 700;
    v = await call({ op: 'poll', hb: step % 5 === 0 });
    if (v.status !== 'playing') break;
    const gv = v.game;
    for (const e of gv.events) if (e.type === 'accuse') accusations++;
    if (gv.options && gv.options.kind === 'prehand') {
      // every trick I am offered before a hand
      const kind = gv.options.tricks[0] || null;
      v = await call({ op: 'act', action: { type: 'prehand', kind } });
      assert.equal(v.error, undefined);
      if (kind) myBefore++;
    } else if (gv.phase === 'result') {
      if (!gv.result.ready[me]) v = await call({ op: 'act', action: { type: 'ok' } });
    } else if (gv.options && gv.options.kind === 'turn') {
      // every trick I can play, every time
      if (gv.cheats.can.oruga) {
        v = await call({ op: 'act', action: { type: 'cheat', kind: 'oruga', take: gv.cheats.wall[0].id, give: gv.drawn } });
        assert.equal(v.error, undefined);
        myTricks++;
      }
      if (v.game && v.game.options && v.game.options.kind === 'turn') {
        v = await call({ op: 'act', action: { type: 'discard', tile: v.game.drawn ?? v.game.options.discard[0] } });
      }
    } else if (gv.options && gv.options.kind !== 'coin') v = await call({ op: 'act', action: { type: 'pass' } });
    else if (gv.options) v = await call({ op: 'act', action: { type: 'coin', call: gv.options.faces[0] } });
  }
  assert.ok(myTricks > 0);
  // (whether I am offered a trick before some hand depends on the seats
  // and the dice: myBefore may be 0; when I am, picking it works, above)
  assert.equal(accusations, 0);
});
