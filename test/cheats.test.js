import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../server/engine/game.js';
import { ownWall, tenpaiTypes, botCheat } from '../server/engine/cheats.js';
import { mjaiView, mjaiTile } from '../server/engine/mjai.js';
import { majiangAction } from '../server/engine/majiang-bot.js';
import { counts34, tileType, doraFromIndicator } from '../public/js/shared/tiles.js';
import { CHEATS, ACCUSE_FINE, slotSeat } from '../public/js/shared/cheats.js';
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

const garito = (seed = 1) => Game.create(['A', 'B', 'C', 'D'], { cheats: true }, mulberry32(seed));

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

test('tsumikomi: the next deal brings a dragon triplet that is dora', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const g = garito(seed);
    const seat = seed % 4;
    g.act(seat, { type: 'cheat', kind: 'tsumikomi' });
    assert.equal(g.s.cheats.armed[seat], true);
    assert.throws(() => g.act(seat, { type: 'cheat', kind: 'tsumikomi' }), /no puedes/);
    // nothing shows until the next hand is dealt
    assert.equal(g.s.events.some((e) => e.type === 'cheat'), false);
    g.startKyoku();
    const k = g.k;
    const c = counts34(k.hands[seat]);
    const dragon = [31, 32, 33].find((t) => c[t] >= 3);
    assert.ok(dragon !== undefined, `seed ${seed}: a dragon triplet`);
    assert.equal(doraFromIndicator(tileType(k.dead[4])), dragon, 'the triplet is dora');
    const sum = k.dice[0] + k.dice[1];
    assert.equal((g.dealer() + sum - 1) % 4, seat, 'the loaded dice break the cheat\'s own wall');
    assert.equal(g.s.cheats.uses[seat].tsumikomi, CHEATS.tsumikomi.uses - 1);
    assert.equal(g.s.cheats.armed[seat], false);
    assert.ok(g.s.events.some((e) => e.type === 'cheat' && e.seat === seat && e.kind === 'tsumikomi'));
    checkTiles(g);
    for (let x = 0; x < 4; x++) checkLog(g, x);
  }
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
    assert.equal(g.canCheat(seat, 'tsubame'), false);
    checkTiles(g);
    checkLog(g, seat);
    // the bot still reads its hand from the log
    const a = majiangAction(g, seat);
    assert.ok(a && ['discard', 'riichi', 'tsumo', 'ankan', 'kakan', 'kyuushu'].includes(a.type));
  }
  assert.ok(played > 20);
});

test('tsubame-gaeshi: only from the wall in front of the seat; the hand becomes tenpai', () => {
  let played = 0;
  let noRow = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const g = garito(seed);
    const seat = g.k.turn;
    const front = ownWall(g.k, seat).map((i) => g.k.wall[i]);
    if (front.length < 14) {
      // no row of the wall in front: not in the air
      noRow++;
      assert.equal(g.canCheat(seat, 'tsubame'), false);
      assert.equal(g.view(seat).cheats.noWall.tsubame, true);
      assert.throws(() => g.act(seat, { type: 'cheat', kind: 'tsubame' }), /no puedes/);
      continue;
    }
    if (!g.canCheat(seat, 'tsubame')) continue; // the row does not make a ready hand
    played++;
    const before = g.k.hands[seat].slice();
    g.act(seat, { type: 'cheat', kind: 'tsubame' });
    const k = g.k;
    // every tile that came into the hand was in the wall in front of the seat
    for (const id of k.hands[seat]) assert.ok(before.includes(id) || front.includes(id), `seed ${seed}: tile from somebody else's wall`);
    assert.equal(k.hands[seat].length, 14);
    assert.ok(k.hands[seat].includes(k.drawn));
    const rest = k.hands[seat].filter((id) => id !== k.drawn);
    assert.ok(g.realWaits(seat, rest).length > 0, `seed ${seed}: tenpai after the drawn tile`);
    assert.equal(g.turnOptions(seat).tsumo, false, 'no win out of thin air');
    assert.ok(g.turnOptions(seat).riichi.includes(k.drawn), 'riichi right away');
    assert.equal(g.s.cheats.uses[seat].tsubame, 0);
    assert.equal(g.canCheat(seat, 'tsubame'), false);
    checkTiles(g);
    checkLog(g, seat);
    majiangAction(g, seat);
  }
  assert.ok(played > 15, `played ${played}`);
  assert.ok(noRow > 0, 'some deals leave no row in front of the dealer');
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

test('accusation: right is chombo and the hand is played again; wrong pays the fine', () => {
  let seed = 3;
  while (!garito(seed).canCheat(garito(seed).k.turn, 'tsubame')) seed++;
  const g = garito(seed);
  const cheat = g.k.turn;
  const [a, b] = [1, 2].map((d) => (cheat + d) % 4);
  // nobody cheated yet: a wrong accusation
  g.act(a, { type: 'accuse', target: cheat });
  assert.equal(g.s.players[a].score, 25000 - ACCUSE_FINE);
  assert.equal(g.s.players[cheat].score, 25000 + ACCUSE_FINE);
  assert.throws(() => g.act(a, { type: 'accuse', target: cheat }), /Ya acusaste/);
  assert.equal(g.s.events.at(-1).type, 'accuse');
  assert.equal(g.s.events.at(-1).ok, false);
  g.act(cheat, { type: 'cheat', kind: 'tsubame' });
  const before = { round: g.s.round, kyokuNum: g.s.kyokuNum, honba: g.s.honba };
  g.act(b, { type: 'accuse', target: cheat });
  assert.equal(g.s.phase, 'result');
  const r = g.s.result;
  assert.equal(r.reason, 'chombo');
  assert.equal(r.seat, cheat);
  assert.equal(r.by, b);
  assert.equal(r.kind, 'tsubame');
  assert.equal(r.deltas.reduce((x, y) => x + y, 0), 0);
  assert.equal(r.deltas[cheat], cheat === g.dealer() ? -12000 : -8000);
  assert.equal(r.gameEnds, false);
  assert.deepEqual(g.s.next, before, 'the same hand, the same honba');
  assert.ok(g.s.cheats.log.some((x) => x.seat === cheat && x.kind === 'tsubame' && x.caught && x.by === b));
  for (let x = 0; x < 4; x++) g.act(x, { type: 'ok' });
  assert.equal(g.s.kyokuNum, before.kyokuNum);
  assert.equal(g.s.honba, before.honba);
  assert.deepEqual(g.s.cheats.accused, [false, false, false, false], 'one accusation a hand');
});

test('accusation window: a trick can be caught only for a few discards', () => {
  let seed = 5;
  while (!ownWall(garito(seed).k, garito(seed).k.turn).length) seed++;
  const g = garito(seed);
  const cheat = g.k.turn;
  g.act(cheat, { type: 'cheat', kind: 'oruga', give: g.k.drawn, take: g.view(cheat).cheats.wall[0].id });
  for (let n = 0; n <= CHEATS.oruga.window; n++) {
    const seat = g.k.turn;
    g.act(seat, { type: 'discard', tile: g.turnOptions(seat).discard.at(-1) });
    while (g.s.phase === 'response') g.act(g.pendingSeats()[0], { type: 'pass' });
    if (g.s.phase !== 'turn') return; // the hand ended on its own (rare)
  }
  const accuser = (cheat + 1) % 4;
  g.act(accuser, { type: 'accuse', target: cheat });
  assert.notEqual(g.s.phase, 'result', 'too late: not caught');
  assert.equal(g.s.events.at(-1).ok, false);
});

test('no tricks outside the mode, in riichi, or out of uses', () => {
  const plain = Game.create(['A', 'B', 'C', 'D'], {}, mulberry32(1));
  assert.equal(plain.view(0).cheats, null);
  assert.throws(() => plain.act(plain.k.turn, { type: 'cheat', kind: 'tsubame' }));
  assert.throws(() => plain.act(0, { type: 'accuse', target: 1 }));
  const g = garito(2);
  const seat = g.k.turn;
  const other = (seat + 1) % 4;
  assert.equal(g.canCheat(other, 'oruga'), false, 'only in the own turn');
  assert.equal(g.canCheat(other, 'tsumikomi'), true, 'the dice, any time');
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
  let caught = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const rng = mulberry32(seed);
    const g = garito(seed + 100);
    for (let steps = 0; g.s.phase !== 'end'; steps++) {
      assert.ok(steps < 20000, 'terminates');
      const seat = g.pendingSeats()[0];
      const target = g.dueAccusation(seat);
      const trick = target === null ? botCheat(g, seat, rng) : null;
      if (target !== null) g.act(seat, { type: 'accuse', target });
      else if (trick) {
        g.act(seat, trick);
        if (trick.kind !== 'tsumikomi') tricks++;
        if (g.s.phase !== 'result' && g.s.phase !== 'end') checkLog(g, seat);
      } else if (g.s.phase === 'turn') {
        const o = g.turnOptions(seat);
        if (o.tsumo) g.act(seat, { type: 'tsumo' });
        else g.act(seat, { type: 'discard', tile: o.discard.includes(g.k.drawn) ? g.k.drawn : o.discard[0] });
      } else g.defaultAction(seat);
      if (!['result', 'end', 'coin'].includes(g.s.phase)) checkTiles(g);
    }
    caught += g.s.cheats.log.filter((x) => x.caught).length;
  }
  assert.ok(tricks > 0, 'bots cheat');
  assert.ok(caught > 0, 'and get caught now and then');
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
  const armed = await call({ op: 'act', action: { type: 'cheat', kind: 'tsumikomi' } });
  assert.equal(armed.error, undefined);
  assert.equal(armed.game.cheats.armed, true);
  // not in rooms with people
  const room = await call({ op: 'join', name: 'Yo', cheats: 'garito' }, 'sala');
  assert.equal(room.status, 'lobby');
});

test('practice by teams in modo garito: the bot teammate never accuses me', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  let now = 7_000_000;
  const token = 'e'.repeat(32);
  const call = async (body) => (await handle({ room: 'bots-garito-t', token, ...body }, store, now)).body;
  let v = await call({ op: 'join', name: 'Yo', mode: 'teams', cheats: 'garito', timing: 'free' });
  const me = v.game.seat;
  const mate = v.game.players.findIndex((p, i) => i !== me && p.team === v.game.players[me].team);
  let accusedByMate = 0;
  let myTricks = 0;
  for (let step = 0; step < 4000 && v.status === 'playing'; step++) {
    now += 700;
    v = await call({ op: 'poll', hb: step % 5 === 0 });
    if (v.status !== 'playing') break;
    const gv = v.game;
    for (const e of gv.events) if (e.type === 'accuse' && e.seat === mate && e.target === me) accusedByMate++;
    if (gv.phase === 'result') {
      if (!gv.result.ready[me]) v = await call({ op: 'act', action: { type: 'ok' } });
    } else if (gv.options && gv.options.kind === 'turn') {
      // every trick I can play, every time
      for (const kind of ['tsubame', 'oruga', 'tsumikomi']) {
        if (!gv.cheats.can[kind]) continue;
        const action = kind === 'oruga' ? { type: 'cheat', kind, take: gv.cheats.wall[0].id, give: gv.drawn } : { type: 'cheat', kind };
        v = await call({ op: 'act', action });
        assert.equal(v.error, undefined);
        myTricks++;
        break;
      }
      if (v.game && v.game.options && v.game.options.kind === 'turn') {
        v = await call({ op: 'act', action: { type: 'discard', tile: v.game.drawn ?? v.game.options.discard[0] } });
      }
    } else if (gv.options && gv.options.kind !== 'coin') v = await call({ op: 'act', action: { type: 'pass' } });
    else if (gv.options) v = await call({ op: 'act', action: { type: 'coin', call: gv.options.faces[0] } });
  }
  assert.ok(myTricks > 0);
  assert.equal(accusedByMate, 0);
});
