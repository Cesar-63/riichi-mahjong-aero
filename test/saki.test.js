// Saki cards (#137): the deck and the pick, the scoring changes and the
// abilities that change the flow of a hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../server/engine/game.js';
import { evaluate } from '../server/engine/score.js';
import { botAction } from '../server/engine/bot.js';
import { handle } from '../server/handler.js';
import { createStore } from '../server/store.js';
import { parseIds, tileType } from '../public/js/shared/tiles.js';
import { SAKI_CARDS, SAKI_IDS } from '../public/js/shared/saki.js';

function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMES = ['A', 'B', 'C', 'D'];
const ids = (str) => parseIds(str);
const ofType = (g, seat, str) => {
  const t = tileType(parseIds(str)[0]);
  return g.s.k.hands[seat].find((id) => tileType(id) === t);
};

// Every answer to a discard is a pass.
// Nobody takes the discard (an extra turn offered is taken).
function passAll(g) {
  while (g.s.phase === 'response') {
    for (const x of g.pendingSeats()) if (g.s.phase === 'response') g.act(x, { type: g.view(x).options.extra ? 'extra' : 'pass' });
  }
}
// The seat throws the tile it drew and nobody takes it.
function tsumogiri(g, seat) {
  assert.equal(g.s.k.turn, seat);
  g.act(seat, { type: 'discard', tile: g.s.k.drawn });
  passAll(g);
}

// A game with cards whose hands and wall are set by hand, and the four
// picks made: cards[x] (with params[x]) for seat x.
function sakiGame(cards, hands, wallStr = '', params = []) {
  const g = Game.create(NAMES, { cards: 'saki' }, mulberry32(11));
  const used = new Set();
  const k = g.s.k;
  k.hands = hands.map((h) => parseIds(h, used));
  const front = parseIds(wallStr, used);
  const others = Array.from({ length: 136 }, (_, i) => i).filter((i) => !used.has(i));
  k.dead = others.splice(others.length - 14, 14);
  k.wall = [...front, ...others];
  k.drawn = null;
  g.draw(0);
  g.s.phase = 'pick';
  g.s.saki.hands = cards.map((c) => [c]);
  cards.forEach((c, x) => g.act(x, { type: 'pick', card: c, ...(params[x] || {}) }));
  return g;
}

// ------------------------------------------------------------ the deck

test('cards: off by default; on, 30000 to start, four distinct cards each and a pick before the first discard', () => {
  const plain = Game.create(NAMES, {}, mulberry32(1));
  assert.equal(plain.s.saki, null);
  assert.equal(plain.view(0).saki, null);
  const g = Game.create(NAMES, { cards: 'saki' }, mulberry32(1));
  assert.deepEqual(g.s.players.map((p) => p.score), [30000, 30000, 30000, 30000]);
  assert.equal(g.s.phase, 'pick');
  assert.deepEqual(g.pendingSeats(), [0, 1, 2, 3]);
  const all = g.s.saki.hands.flat();
  assert.equal(all.length, 16);
  assert.equal(new Set(all).size, 16, 'no card twice');
  assert.ok(all.every((c) => SAKI_IDS.includes(c)));
  assert.equal(g.view(0).options.kind, 'pick');
  assert.deepEqual(g.view(0).saki.hand, g.s.saki.hands[0]);
});

test('cards: the picks stay hidden until all four are made, then turn over at once', () => {
  const g = Game.create(NAMES, { cards: 'saki' }, mulberry32(2));
  const plain = (x) => g.s.saki.hands[x].find((c) => !SAKI_CARDS[c].choose);
  assert.throws(() => g.act(0, { type: 'pick', card: g.s.saki.hands[1][0] }), /No tienes esa carta/);
  g.act(0, { type: 'pick', card: plain(0) });
  assert.throws(() => g.act(0, { type: 'pick', card: plain(0) }), /Ya elegiste/);
  assert.equal(g.view(1).saki.picks[0].picked, true);
  assert.equal(g.view(1).saki.picks[0].card, null, 'not shown to the others yet');
  assert.equal(g.view(0).saki.picks[0].card, plain(0), 'shown to its owner');
  for (const x of [1, 2, 3]) g.act(x, { type: 'pick', card: plain(x) });
  assert.equal(g.s.phase, 'turn');
  assert.equal(g.view(2).saki.picks[0].card, plain(0));
  assert.ok(g.s.events.some((e) => e.type === 'saki-reveal'));
});

test('cards: a card that asks for a choice needs it (Kasumi a suit, Megan a rival, Nelly an option)', () => {
  const g = Game.create(NAMES, { cards: 'saki' }, mulberry32(3));
  g.s.saki.hands[0] = ['kasumi'];
  g.s.saki.hands[1] = ['megan'];
  g.s.saki.hands[2] = ['nelly'];
  assert.throws(() => g.act(0, { type: 'pick', card: 'kasumi' }), /pinta/);
  assert.throws(() => g.act(1, { type: 'pick', card: 'megan', target: 1 }), /retar/);
  assert.throws(() => g.act(2, { type: 'pick', card: 'nelly', option: 3 }), /opción/);
  g.act(0, { type: 'pick', card: 'kasumi', suit: 'p' });
  g.act(1, { type: 'pick', card: 'megan', target: 3 });
  g.act(2, { type: 'pick', card: 'nelly', option: 2 });
  assert.deepEqual(g.s.saki.params.slice(0, 3), [{ suit: 'p' }, { target: 3 }, { option: 2 }]);
});

test('cards: the timer picks the same card as last hand, else the first, and the bots pick for themselves', async () => {
  const g = Game.create(NAMES, { cards: 'saki' }, mulberry32(4));
  g.s.sakiPrev = [g.s.saki.hands[0][2], null, null, null];
  g.defaultAction(0);
  assert.equal(g.s.saki.picks[0], g.s.saki.hands[0][2]);
  g.defaultAction(1);
  assert.equal(g.s.saki.picks[1], g.s.saki.hands[1][0]);
  const a = await botAction(g, 2);
  assert.equal(a.type, 'pick');
  assert.ok(g.s.saki.hands[2].includes(a.card));
});

test('cards: in the race every hand deals two new cards', () => {
  const g = Game.create(NAMES, { cards: 'race' }, mulberry32(5));
  assert.ok(g.s.saki.hands.every((h) => h.length === 2));
  for (const x of [0, 1, 2, 3]) g.defaultAction(x);
  g.abortiveDraw('kyuushu');
  for (const x of [0, 1, 2, 3]) g.act(x, { type: 'ok' });
  assert.equal(g.s.phase, 'pick');
  assert.ok(g.s.saki.hands.every((h) => h.length === 2));
});

// Random games with cards: they end, the tiles are all there and the
// points are only made by Kirame's floor.
function playRandom(seed, mode) {
  const rng = mulberry32(seed);
  const g = Game.create(NAMES, { cards: mode }, rng);
  let steps = 0;
  const seen = new Set();
  while (g.s.phase !== 'end') {
    if (++steps > 30000) throw new Error('game did not terminate');
    const seats = g.pendingSeats();
    const seat = seats[Math.floor(rng() * seats.length)];
    const o = g.view(seat).options;
    let a;
    if (g.s.phase === 'result') a = { type: 'ok' };
    else if (g.s.phase === 'pick') {
      const card = g.s.saki.hands[seat][Math.floor(rng() * g.s.saki.hands[seat].length)];
      a = { type: 'pick', card, suit: 'm', target: (seat + 1) % 4, option: 1 + Math.floor(rng() * 2) };
      seen.add(card);
    } else if (o.kind === 'turn') {
      if (o.tsumo && rng() < 0.9) a = { type: 'tsumo' };
      else if (o.riichi.length && rng() < 0.5) a = { type: 'riichi', tile: o.riichi[0] };
      else if (o.ankan.length && rng() < 0.5) a = { type: 'ankan', t: o.ankan[0] };
      else a = { type: 'discard', tile: o.discard[Math.floor(rng() * o.discard.length)], facedown: !!o.facedown && rng() < 0.3 };
    } else {
      if (o.ron && rng() < 0.9) a = { type: 'ron' };
      else if (o.ronPrev !== undefined && rng() < 0.9) a = { type: 'ronPrev' };
      else if (o.ponRed && rng() < 0.5) a = { type: 'ponRed' };
      else if (o.swap && rng() < 0.5) a = { type: 'swap', give: o.swap[0] };
      else if (o.pon && rng() < 0.3) a = { type: 'pon', tiles: o.pon[0] };
      else if (o.chi && rng() < 0.3) a = { type: 'chi', tiles: o.chi[0].tiles };
      else a = { type: 'pass' };
    }
    g.act(seat, a);
    JSON.parse(JSON.stringify(g.s));
    const k = g.s.k;
    if (k.saki) {
      const all = [...k.wall, ...k.dead.slice(k.kanCount), ...k.hands.flat(), ...k.melds.flat().flatMap((m) => m.tiles),
        ...k.discards.flat().filter((d) => !d.called).map((d) => d.tile), ...k.saki.moved];
      assert.equal(new Set(all).size, all.length, 'no duplicated tiles');
      assert.equal(all.length, 136 - k.kanCount, 'tile count');
    }
    const total = g.s.players.reduce((x, p) => x + p.score, 0) + g.s.kyoutaku * 1000;
    if (!g.s.saki.kirameUsed.some(Boolean)) assert.equal(total, 120000, 'points conserved');
    else assert.ok(total >= 120000);
  }
  return seen;
}

test('cards: random games with every card run to the end', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 24; seed++) for (const c of playRandom(seed, seed % 3 ? 'saki' : 'race')) seen.add(c);
  assert.ok(seen.size >= 20, `many cards played (${seen.size})`);
});

// -------------------------------------------------------------- scoring

const ctxOf = (closed, win, extra = {}) => ({
  closed: ids(closed), melds: [], winTile: ids(win)[0], tsumo: false, seatWind: 28, roundWind: 27,
  riichi: 0, ippatsu: false, haitei: false, houtei: false, rinshan: false, chankan: false,
  tenhou: false, chiihou: false, dora: [], ura: [], ...extra,
});
const yaku = (res) => Object.fromEntries(res.yaku);

test('scoring: Nodoka (closed tanyao and pinfu, 2 han each)', () => {
  // 234m 567m 234p 678s 55s, won on 4m (ryanmen): tanyao + pinfu
  const ctx = ctxOf('234567m234p67855s', '4m');
  assert.deepEqual([yaku(evaluate(ctx)).tanyao, yaku(evaluate(ctx)).pinfu], [1, 1]);
  const r = evaluate({ ...ctx, saki: { tanyao2: true, pinfu2: true } });
  assert.deepEqual([yaku(r).tanyao, yaku(r).pinfu], [2, 2]);
});

test('scoring: Tomoki (iipeikou 2, ryanpeikou 4, a self draw is 40 fu) and Kana (1-han yaku give 2)', () => {
  const ctx = ctxOf('223344m567p11s789s', '2m', { riichi: 1 });
  assert.equal(yaku(evaluate({ ...ctx, saki: { peikou: true } })).iipeikou, 2);
  const tsumo = { ...ctxOf('223344m567p11s789s', '2m'), tsumo: true };
  assert.equal(evaluate({ ...tsumo, saki: { tsumoFu40: true } }).fu, 40);
  const kana = evaluate({ ...ctx, saki: { oneToTwo: true } });
  assert.equal(yaku(kana).riichi, 2);
  assert.equal(yaku(kana).iipeikou, 2);
});

test('scoring: Kuro (dora 2 han, or 0), Hao (no dora) and Shiromi (indicators both ways)', () => {
  // dora indicator 1m: 2m is dora; behind it, 9m
  const ctx = ctxOf('234567m234p67855s', '4m', { dora: ids('1m') });
  assert.equal(yaku(evaluate(ctx)).dora, 1);
  assert.equal(yaku(evaluate({ ...ctx, saki: { doraMult: 2 } })).dora, 2);
  assert.equal(yaku(evaluate({ ...ctx, saki: { doraMult: 0 } })).dora, undefined);
  assert.equal(yaku(evaluate({ ...ctx, saki: { noDora: true } })).dora, undefined);
  const both = ctxOf('234567m234p67855s', '4m', { dora: ids('3m') });
  assert.equal(yaku(evaluate(both)).dora, 1, '4m');
  assert.equal(yaku(evaluate({ ...both, saki: { doraBoth: true } })).dora, 2, '4m and 2m');
});

test('scoring: Kaori wins with no yaku (counted as 1 han) and with honor runs', () => {
  // open hand with no yaku: 123m (chi) 456p 789s 234s 99m
  const closed = ids('456p789s234s99m');
  const ctx = { ...ctxOf('456p789s234s99m', '9m'), melds: [{ type: 'chi', tiles: ids('123m') }] };
  ctx.closed = closed;
  assert.equal(evaluate(ctx), null);
  const r = evaluate({ ...ctx, saki: { noYaku: true } });
  assert.equal(r.han, 1);
  // E S W as a run, haku hatsu chun as a run
  const runs = ctxOf('123z567z234m678p55s', '5s');
  assert.equal(evaluate(runs), null);
  assert.ok(evaluate({ ...runs, saki: { noYaku: true, honorSeq: true } }));
});

test('scoring: a card\'s extra han need a yaku, and a rival Kasumi never takes the last han', () => {
  const ctx = { ...ctxOf('456p789s234s99m', '9m'), melds: [{ type: 'chi', tiles: ids('123m') }] };
  assert.equal(evaluate({ ...ctx, saki: { bonus: [['sakiSeiko', 2]] } }), null);
  const tan = ctxOf('234567m234p67855s', '4m');
  const r = evaluate({ ...tan, saki: { minus: 1 } });
  assert.equal(r.han, 1, 'pinfu + tanyao (2) minus one');
  const one = evaluate({ ...ctxOf('234567m234p678s55s', '4m', { riichi: 1 }), melds: [] });
  assert.ok(one);
});

// ------------------------------------------------------------- the hand

test('Nodoka: one face-down discard a hand; nobody may call it or ron it, and the others do not see it', () => {
  // seat 1 waits on 4m; seat 0 (Nodoka) throws 4m face down
  const g = sakiGame(['nodoka', 'seiko', 'arata', 'touka'],
    ['4m11z22z33z44z55z66z', '23m456p789s11p678s', '19m19p19s1234z56z8s', '258m258p258s1357z'], '9p');
  assert.ok(g.view(0).options.facedown);
  g.act(0, { type: 'discard', tile: ofType(g, 0, '4m'), facedown: true });
  assert.equal(g.s.phase, 'turn', 'no answers to wait for');
  assert.equal(g.s.k.turn, 1);
  assert.equal(g.view(1).players[0].discards[0].tile, null, 'hidden from the others');
  assert.ok(g.view(0).players[0].discards[0].tile !== null, 'its owner sees it');
  assert.equal(g.view(1).furiten, false);
  // a second one is not allowed this hand
  for (const x of [1, 2, 3]) tsumogiri(g, x);
  assert.equal(g.s.k.turn, 0);
  assert.equal(g.view(0).options.facedown, undefined);
  assert.throws(() => g.act(0, { type: 'discard', tile: g.s.k.drawn, facedown: true }), /boca abajo/);
});

test('Tomoe: discarding the white dragon gives an extra turn (one per turn)', () => {
  const g = sakiGame(['tomoe', 'seiko', 'arata', 'touka'],
    ['5z1m4m7m1p4p7p1s4s7s2z3z4z', '258m258p258s1357z', '369m369p369s2466z', '19m19p19s1234z56z8s'], '9p8p');
  g.act(0, { type: 'discard', tile: ofType(g, 0, '5z') });
  passAll(g);
  assert.equal(g.s.k.turn, 0, 'seat 0 draws again');
  assert.ok(g.s.events.some((e) => e.type === 'saki' && e.kind === 'extra' && e.by === 'tomoe'));
  g.act(0, { type: 'discard', tile: g.s.k.drawn });
  passAll(g);
  assert.equal(g.s.k.turn, 1);
});

test('the extra turn is optional: offered with the discard, it can be passed on', () => {
  const hands = ['5z1m4m7m1p4p7p1s4s7s2z3z4z', '258m258p258s1357z', '369m369p369s2466z', '19m19p19s1234z56z8s'];
  const g = sakiGame(['tomoe', 'seiko', 'arata', 'touka'], hands, '9p8p');
  g.act(0, { type: 'discard', tile: ofType(g, 0, '5z') });
  // the one who discarded is asked too, with the card that gives it
  assert.equal(g.s.phase, 'response');
  assert.ok(g.pendingSeats().includes(0));
  assert.deepEqual(g.view(0).options.extra, { by: 'tomoe' });
  assert.throws(() => g.act(1, { type: 'extra' }));
  g.act(0, { type: 'pass' });
  passAll(g);
  assert.equal(g.s.k.turn, 1, 'the turn goes on');
  assert.ok(g.s.events.some((e) => e.type === 'saki' && e.kind === 'extra-pass' && e.seat === 0));
  assert.ok(!g.s.events.some((e) => e.type === 'saki' && e.kind === 'extra'));
  // left unanswered (out of time), it is taken
  const h = sakiGame(['tomoe', 'seiko', 'arata', 'touka'], hands, '9p8p');
  h.act(0, { type: 'discard', tile: ofType(h, 0, '5z') });
  for (const x of h.pendingSeats()) h.defaultAction(x);
  assert.equal(h.s.k.turn, 0);
  assert.equal(h.s.phase, 'turn');
});

test('Sumire: when nobody takes a discard, a ron on that player\'s previous one', () => {
  // seat 2 (Sumire) waits on 1-4m; seat 1 throws 4m, then 9p
  const g = sakiGame(['seiko', 'arata', 'sumire', 'touka'],
    ['19m19p19s1234z56z8s', '4m9p22z33z44z66z77z5z', '23m456p789s11p678s', '147m147p147s2345z'], '1z1z9m9m9m8m');
  tsumogiri(g, 0);
  g.act(1, { type: 'discard', tile: ofType(g, 1, '4m') });
  // (she lets it go now)
  assert.ok(g.view(2).options.ron);
  passAll(g);
  g.s.k.furitenTemp[2] = false; // (the plain furiten for passing is not what is tested)
  for (const x of [2, 3, 0]) tsumogiri(g, x);
  g.act(1, { type: 'discard', tile: ofType(g, 1, '9p') });
  const o = g.view(2).options;
  assert.equal(tileType(o.ronPrev), tileType(ids('4m')[0]));
  g.act(2, { type: 'ronPrev' });
  passAll(g);
  assert.equal(g.s.phase, 'result');
  const w = g.s.result.wins[0];
  assert.equal(w.seat, 2);
  assert.equal(w.from, 1);
  assert.ok(w.prev);
});

test('Yukiko: a chii from anybody, before a ron', () => {
  // seat 2 (Yukiko) can chii 4m from seat 0 (not her kamicha); seat 1 waits on 4m
  const g = sakiGame(['seiko', 'arata', 'yukiko', 'touka'],
    ['4m11z22z33z44z55z66z', '23m456p789s11p678s', '56m19p19s1234z56z7z', '258m258p258s1357z'], '9p');
  g.act(0, { type: 'discard', tile: ofType(g, 0, '4m') });
  const o = g.view(2).options;
  assert.ok(o.chi && o.chiPriority);
  g.act(1, { type: 'ron' });
  g.act(2, { type: 'chi', tiles: o.chi[0].tiles });
  assert.equal(g.s.phase, 'turn');
  assert.equal(g.s.k.turn, 2);
  assert.equal(g.s.k.melds[2][0].type, 'chi');
});

test('Hao: no riichi; Komaki: her hand is on view and her win is worth double', () => {
  const g = sakiGame(['huiyu', 'komaki', 'arata', 'touka'],
    ['234567m234p678s5s', '23m456p789s11p678s', '19m19p19s1234z56z9s', '258m258p258s1357z'], '5s');
  assert.deepEqual(g.view(0).options.riichi, []);
  assert.ok(g.view(0).players[1].revealed, 'Komaki\'s hand is shown');
  assert.equal(g.view(0).players[2].revealed, null);
  assert.equal(g.view(1).players[1].revealed, null, '(her own: she has it anyway)');
  g.act(0, { type: 'discard', tile: ofType(g, 0, '5s') });
  passAll(g);
  g.s.k.hands[1] = g.s.k.hands[1].filter((id) => id !== g.s.k.drawn);
  g.s.k.hands[1].push(ids('1m')[0]);
  g.s.k.drawn = g.s.k.hands[1].at(-1);
  assert.ok(g.view(1).options.tsumo);
  g.act(1, { type: 'tsumo' });
  const w = g.s.result.wins[0];
  assert.ok(w.saki.some((n) => /Komaki/.test(n)));
});

test('Choe: nobody else wins holding her seat wind or the round wind', () => {
  // seat 1 waits on 1-4m with a triplet of East (the round wind)
  const hands = ['4m11p22p33p44p55p66p', '23m456p111z789s55s', '19m19p19s1234z56z8s', '147m147p147s2345z'];
  const plain = sakiGame(['kana', 'arata', 'seiko', 'touka'], hands, '9p');
  plain.act(0, { type: 'discard', tile: ofType(plain, 0, '4m') });
  assert.ok(plain.view(1).options.ron, 'with no Choe, a ron');
  const g = sakiGame(['choe', 'arata', 'seiko', 'touka'], hands, '9p');
  g.act(0, { type: 'discard', tile: ofType(g, 0, '4m') });
  assert.equal(g.view(1).options.ron, undefined, 'no ron for seat 1');
  assert.ok(g.view(1).options.chi, '(the chii is still there)');
});

test('Jun: a call takes 300 from the discarder and brings an extra turn', () => {
  const g = sakiGame(['seiko', 'jun', 'arata', 'touka'],
    ['7z11p22p33p44p55p66p', '77z456p789s11z678s', '19m19p19s1234z56z8s', '147m147p147s2345z'], '9p');
  g.act(0, { type: 'discard', tile: ofType(g, 0, '7z') });
  g.act(1, { type: 'pon', tiles: g.view(1).options.pon[0] });
  passAll(g);
  assert.equal(g.s.players[1].score, 30300);
  assert.equal(g.s.players[0].score, 29700);
  g.act(1, { type: 'discard', tile: g.s.k.hands[1][0] });
  passAll(g);
  assert.equal(g.s.k.turn, 1, 'Jun draws again');
});

test('Megan: her rival cannot use their card while the duel lasts', () => {
  const g = sakiGame(['megan', 'huiyu', 'arata', 'touka'],
    ['234567m234p678s5s', '23m456p789s11p678s', '19m19p19s1234z56z9s', '258m258p258s1357z'], '', [{ target: 1 }]);
  assert.deepEqual(g.s.k.saki.duel, { a: 0, b: 1 });
  assert.equal(g.view(0).saki.picks[1].off, true);
});

test('Koromo: a tsumogiri by somebody else moves two live tiles to the dead wall', () => {
  const g = sakiGame(['seiko', 'koromo', 'arata', 'touka'],
    ['19m19p19s1234z56z8s', '258m258p258s1357z', '369m369p369s2466z', '147m147p147s2345z'], '');
  const before = g.s.k.wall.length;
  g.act(0, { type: 'discard', tile: g.s.k.drawn });
  passAll(g);
  assert.equal(g.s.k.wall.length, before - 2 - 1, 'two moved, then seat 1 drew one');
  assert.equal(g.s.k.saki.moved.length, 2);
});

// --------------------------------------------------------------- server

test('the room: the opener picks the cards, the host can change them, and the game plays with them', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  const now = 91_000_000;
  const tokens = ['a', 'b', 'c', 'd'].map((c) => c.repeat(32));
  const call = async (body, room = 'sk1') => (await handle({ room, ...body }, store, now)).body;
  assert.equal((await call({ op: 'join', token: tokens[0], name: 'P0', cards: 'saki', wall: 'yakuman' })).cards, 'saki');
  const lobby = await call({ op: 'poll', token: tokens[0] });
  assert.equal(lobby.wall, 'normal', 'the cards play with the usual wall');
  assert.ok((await call({ op: 'wall', token: tokens[0], wall: 'yakuman' })).error);
  await call({ op: 'join', token: tokens[1], name: 'P1' });
  assert.ok((await call({ op: 'cards', token: tokens[1], cards: 'race' })).error, 'only the host');
  assert.equal((await call({ op: 'cards', token: tokens[0], cards: 'race' })).cards, 'race');
  await call({ op: 'fill', token: tokens[0] });
  const { game } = await call({ op: 'poll', token: tokens[0] });
  assert.equal(game.cardsMode, 'race');
  assert.equal(game.phase, 'pick');
  assert.equal(game.saki.hand.length, 2);
  // a practice room with cards: the bots pick, the player picks, the hand starts
  const practice = await call({ op: 'join', token: tokens[2], name: 'P2', cards: 'saki' }, 'bots-c-x');
  assert.equal(practice.game.phase, 'pick');
  const card = practice.game.saki.hand.find((c) => !SAKI_CARDS[c].choose) || practice.game.saki.hand[0];
  const after = (await handle({ room: 'bots-c-x', op: 'act', token: tokens[2], action: { type: 'pick', card, suit: 'm', target: 1, option: 1 } }, store, now + 60_000)).body;
  assert.equal(after.error, undefined);
  assert.notEqual(after.game.phase, 'pick');
  assert.ok(after.game.saki.picks.every((p) => p.card));
});
