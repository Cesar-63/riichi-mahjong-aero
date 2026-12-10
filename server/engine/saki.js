// Saki cards in the engine (#137, shared/saki.js): the deck, the pick at
// the start of each hand and every ability. game.js calls in here at the
// points where an ability changes the rules; all of it is off when the game
// is played without cards (s.saki === null).
//
// State: s.saki lasts the whole game (deck, the cards each one holds, this
// hand's picks, Kuro's lost dora, Kirame's floor, who lost by ron last
// hand); k.saki lasts one hand (face-down discards used, Yukiko's chii,
// Megan's duel, the extra turn coming, Teru's honba).
import {
  tileType, isYaochuu, isAka, counts34, doraFromIndicator, sortTiles,
} from '../../public/js/shared/tiles.js';
import {
  SAKI_CARDS, SAKI_IDS, HAND_SIZE, SUITS, NELLY_OPTIONS, isWarm,
} from '../../public/js/shared/saki.js';
import { waits, isAgari } from './hand.js';
import { mjaiTile } from './mjai.js';

const SEATS = [0, 1, 2, 3];
const four = (f) => SEATS.map(f);

// ----------------------------------------------------------------- state

export function sakiState(mode) {
  return {
    mode,
    deck: [],
    hands: four(() => []),
    picks: four(() => null),
    params: four(() => null),
    dealt: false,
    kuroOff: four(() => false),
    kirameUsed: four(() => false),
    ronLost: four(() => false),
  };
}

function handState() {
  return {
    facedownUsed: four(() => false),
    chiFrom: four(() => []),
    duel: null,
    extraNext: null,
    inExtra: null,
    junNext: null,
    mustFacedown: null,
    honba: 0,
    nellyDouble: four(() => false),
    // the live tiles Koromo's punishment moved to the dead wall
    moved: [],
  };
}

function shuffle(g, list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(g.rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// At the start of a hand, after the deal: the cards are dealt (the whole
// game's four once; in the race, two new ones every hand) and every seat
// picks one, face down.
export function sakiDeal(g) {
  const s = g.s;
  const sk = s.saki;
  g.k.saki = handState();
  const size = HAND_SIZE[sk.mode] || 4;
  if (sk.mode === 'race' || !sk.dealt) {
    sk.deck = shuffle(g, SAKI_IDS);
    sk.hands = four(() => sk.deck.splice(0, size));
    sk.dealt = true;
  }
  sk.picks = four(() => null);
  sk.params = four(() => null);
  s.phase = 'pick';
}

// What a pick may carry: Kasumi's suit, Megan's rival, Nelly's option.
function cleanParam(card, a, seat) {
  const need = SAKI_CARDS[card].choose;
  if (need === 'suit') {
    if (!SUITS.includes(a.suit)) throw new Error('Elige una pinta');
    return { suit: a.suit };
  }
  if (need === 'target') {
    if (!SEATS.includes(a.target) || a.target === seat) throw new Error('Elige a quién retar');
    return { target: a.target };
  }
  if (need === 'option') {
    if (!NELLY_OPTIONS.includes(a.option)) throw new Error('Elige una opción');
    return { option: a.option };
  }
  return null;
}

export function sakiPick(g, seat, a) {
  const sk = g.s.saki;
  if (a.type !== 'pick') throw new Error('bad action');
  if (sk.picks[seat] !== null) throw new Error('Ya elegiste tu carta');
  if (!sk.hands[seat].includes(a.card)) throw new Error('No tienes esa carta');
  sk.params[seat] = cleanParam(a.card, a, seat);
  sk.picks[seat] = a.card;
  if (sk.picks.every((x) => x !== null)) reveal(g);
}

// Everybody picked: the cards turn over at once and the dealer plays.
function reveal(g) {
  const s = g.s;
  const sk = s.saki;
  const k = g.k;
  s.phase = 'turn';
  const megan = SEATS.find((x) => sk.picks[x] === 'megan');
  if (megan !== undefined) k.saki.duel = { a: megan, b: sk.params[megan].target };
  g.event({ type: 'saki-reveal', picks: sk.picks.slice() });
}

// The pick of a seat that let its time run out: the same card as last hand
// if it still holds it, else its first one, with plain choices.
export function defaultPick(g, seat) {
  const s = g.s;
  const sk = s.saki;
  const prev = s.sakiPrev && s.sakiPrev[seat];
  const card = sk.hands[seat].includes(prev) ? prev : sk.hands[seat][0];
  return { type: 'pick', card, ...defaultParam(g, seat, card) };
}

export function defaultParam(g, seat, card) {
  const need = SAKI_CARDS[card].choose;
  if (need === 'suit') {
    const c = counts34(g.k.hands[seat]);
    const by = SUITS.map((x, i) => c.slice(i * 9, i === 3 ? 34 : i * 9 + 9).reduce((a, b) => a + b, 0));
    return { suit: SUITS[by.indexOf(Math.max(...by))] };
  }
  if (need === 'target') {
    // the rival who leads (the most to win from a duel)
    const rivals = SEATS.filter((x) => x !== seat);
    return { target: rivals.reduce((a, b) => (g.s.players[b].score > g.s.players[a].score ? b : a)) };
  }
  if (need === 'option') return { option: 1 };
  return {};
}

// A bot's pick: each card it holds gets a rough score for this hand; the
// best one (with a little chance) is played.
export function botPick(g, seat) {
  const s = g.s;
  const sk = s.saki;
  const hand = g.k.hands[seat];
  const c = counts34(hand);
  const pin = c.slice(9, 18).reduce((a, b) => a + b, 0);
  const warm = hand.filter(isWarm).length;
  const dora = hand.filter((id) => isAka(id) || doraTypes(g).includes(tileType(id))).length;
  const last = g.ranking()[3] === seat;
  const yao = hand.filter((id) => isYaochuu(tileType(id))).length;
  const value = {
    arata: pin >= 6 ? 3 + pin - 6 : 0,
    yuu: warm >= 7 ? 2 + warm - 7 : 0,
    kuro: sk.kuroOff[seat] ? -5 : dora * 1.5,
    kana: last ? 3 : 0,
    kasumi: 1.5,
    nodoka: yao <= 3 ? 2.5 : 1,
    tomoki: 1.5,
    touka: seat === g.dealer() ? 1 : 2.5,
    komaki: 2,
    seiko: 1,
    hiroe: 1.5,
    kaori: yao >= 6 ? 3 : 1.5,
    teru: 1.5,
    megan: 2,
    huiyu: 2,
    kirame: s.players[seat].score < 8000 ? 3 : 0.5,
    koromo: 1.5,
    saki: 1,
    tomoe: c[31] ? 2 : 1,
    aislinn: 1.5,
    jun: 1.5,
    yukiko: 1.5,
    sumire: 2,
    shiromi: 1.5,
    mihoko: last ? 2.5 : 0.5,
    choe: 1.5,
    nelly: 1,
  };
  let best = null;
  for (const card of sk.hands[seat]) {
    const v = (value[card] ?? 1) + Math.random() * 1.5;
    if (!best || v > best.v) best = { card, v };
  }
  return { type: 'pick', card: best.card, ...defaultParam(g, seat, best.card) };
}

// ---------------------------------------------------------------- helpers

// The card a seat plays this hand, while it works: not while picking, and
// not for the rival Megan Davin challenged while their duel lasts.
export function cardOf(g, seat) {
  const s = g.s;
  if (!s.saki || s.phase === 'pick' || !g.k || !g.k.saki) return null;
  const id = s.saki.picks[seat];
  const d = g.k.saki.duel;
  if (d && d.b === seat) return null;
  return id;
}

export const plays = (g, seat, id) => cardOf(g, seat) === id;
// the seats playing a card (other than `but`)
const whoPlays = (g, id, but = -1) => SEATS.filter((x) => x !== but && plays(g, x, id));

function doraTypes(g) {
  const k = g.k;
  return k.dead.slice(4, 4 + k.doraCount).map((ind) => doraFromIndicator(tileType(ind)));
}

// Teru: a call, a riichi, a swap or an extra turn adds one honba to the hand
function teruHonba(g) {
  if (whoPlays(g, 'teru').length) {
    g.k.saki.honba++;
    g.event({ type: 'saki', kind: 'teru', seat: whoPlays(g, 'teru')[0] });
  }
}

// How a seat's hand is read: Saki (every wind is West) and Kaori (honor runs).
export function shapeOf(g, seat) {
  return { west: plays(g, seat, 'saki'), honors: plays(g, seat, 'kaori') };
}

export function mapWest(c) {
  c[29] += c[27] + c[28] + c[30];
  c[27] = c[28] = c[30] = 0;
  return c;
}

export function shapeCounts(g, seat, ids) {
  const c = counts34(ids);
  return shapeOf(g, seat).west ? mapWest(c) : c;
}

export function agariFor(g, seat, ids) {
  return isAgari(shapeCounts(g, seat, ids), shapeOf(g, seat).honors);
}

export function waitsFor(g, seat, ids) {
  const sh = shapeOf(g, seat);
  const c = shapeCounts(g, seat, ids);
  const out = waits(c, sh.honors, sh.west ? 99 : 4);
  // a wait on West stands for every wind
  return sh.west && out.includes(29) ? [...new Set([...out, 27, 28, 30])].sort((a, b) => a - b) : out;
}

// Choe Myeonghwa: nobody else wins holding her seat wind or the round wind.
export function blockedWin(g, seat, ids) {
  for (const choe of whoPlays(g, 'choe', seat)) {
    const winds = [g.seatWind(choe), 27 + g.s.round];
    if (ids.some((id) => winds.includes(tileType(id)))) return true;
  }
  return false;
}

// The seat's tiles with a melds' ones, for counts
const allTiles = (g, seat, closed) => [...closed, ...g.k.melds[seat].flatMap((m) => m.tiles)];

// What a seat's card changes in the scoring of a hand (score.js ctx.saki),
// or null. ctx: the rest of the context, built by game.buildCtx.
export function scoreMods(g, seat, ctx) {
  const s = g.s;
  const k = g.k;
  const id = cardOf(g, seat);
  const m = { bonus: [] };
  const tiles = [...ctx.closed, ...ctx.melds.flatMap((x) => x.tiles)];
  const closed = k.melds[seat].every((x) => x.type === 'ankan');
  if (id === 'saki') m.west = true;
  if (id === 'kaori') {
    m.honorSeq = true;
    m.noYaku = true;
  }
  if (id === 'nodoka') {
    m.tanyao2 = true;
    m.pinfu2 = true;
  }
  if (id === 'tomoki') {
    m.peikou = true;
    m.tsumoFu40 = true;
  }
  if (id === 'kana' && g.ranking()[3] === seat) m.oneToTwo = true;
  if (id === 'kuro') m.doraMult = s.saki.kuroOff[seat] ? 0 : 2;
  if (id === 'huiyu') m.noDora = true;
  if (id === 'shiromi' && closed) m.doraBoth = true;
  if (id === 'seiko') {
    const pons = k.melds[seat].filter((x) => x.type === 'pon' || x.type === 'minkan' || x.type === 'kakan').length;
    if (pons >= 2) m.bonus.push(['sakiSeiko', pons - 1]);
  }
  if (id === 'yuu') {
    const n = tiles.filter(isWarm).length;
    const han = n >= 14 ? 4 : n >= 13 ? 3 : n >= 11 ? 2 : n >= 9 ? 1 : 0;
    if (han) m.bonus.push(['sakiYuu', han]);
  }
  if (id === 'arata') {
    const n = tiles.filter((x) => tileType(x) >= 9 && tileType(x) < 18).length;
    const han = n >= 12 ? 3 : n >= 10 ? 2 : n >= 8 ? 1 : 0;
    if (han) m.bonus.push(['sakiArata', han]);
    const before = ctx.closed.slice();
    before.splice(before.indexOf(ctx.winTile), 1);
    if (waitsFor(g, seat, before).length >= 3) m.bonus.push(['sakiTriple', 1]);
  }
  if (id === 'kasumi') {
    const suit = SUITS.indexOf(s.saki.params[seat].suit);
    if (tiles.filter((x) => Math.min(3, Math.floor(tileType(x) / 9)) === suit).length >= 6) m.bonus.push(['sakiKasumi', 1]);
  }
  if (id === 'tomoe' && ctx.tsumo && tileType(k.drawn ?? -1) === 31) m.bonus.push(['sakiHaku', 1]);
  // a rival's Kasumi: 4 or more tiles of the suit she named take one han
  for (const x of whoPlays(g, 'kasumi', seat)) {
    const suit = SUITS.indexOf(s.saki.params[x].suit);
    if (tiles.filter((t) => Math.min(3, Math.floor(tileType(t) / 9)) === suit).length >= 4) m.minus = (m.minus || 0) + 1;
  }
  const empty = Object.keys(m).length === 1 && !m.bonus.length;
  return empty ? null : m;
}

// The wildcard of Koromo (the haitei tile), Saki (the rinshan tile) and
// Tomoe (the white dragon, in riichi): the tile counts as whichever tile
// wins best. Returns the tile id it stands for, or null (no wildcard, or
// the real tile is already the best). tile: the drawn tile (tsumo) or the
// discard (ron, Tomoe only).
export function wildFor(g, seat, tile, tsumo) {
  const k = g.k;
  if (!g.s.saki) return null;
  const id = cardOf(g, seat);
  const haku = tileType(tile) === 31 && id === 'tomoe' && !!k.riichi[seat];
  const wild = haku
    || (tsumo && id === 'koromo' && k.wall.length === 0 && !k.rinshan)
    || (tsumo && id === 'saki' && k.rinshan);
  if (!wild) return null;
  const rest = tsumo ? k.hands[seat].filter((x) => x !== tile) : k.hands[seat].slice();
  let best = null;
  const tryTile = (as) => {
    const closed = [...rest, as];
    if (!agariFor(g, seat, closed) || blockedWin(g, seat, allTiles(g, seat, closed))) return;
    const ctx = g.buildCtx(seat, as, tsumo, false, closed);
    const res = g.score(ctx);
    if (res && (!best || res.base > best.base)) best = { as, base: res.base };
  };
  tryTile(tile);
  for (const t of waitsFor(g, seat, rest)) {
    // a plain copy of the type (never a red five: the wildcard is not red)
    tryTile(t * 4 + 1);
  }
  return best && best.as !== tile ? best.as : null;
}

// Furiten does not stop Hao Huiyu, nor Atago Hiroe in riichi.
export function ignoresFuriten(g, seat) {
  return plays(g, seat, 'huiyu') || (plays(g, seat, 'hiroe') && !!g.k.riichi[seat]);
}

// ---------------------------------------------------------------- turn

// What a card adds to a seat's options on its turn.
export function turnMods(g, seat, opts) {
  const k = g.k;
  if (plays(g, seat, 'huiyu')) opts.riichi = [];
  if (k.saki.mustFacedown === seat) {
    opts.facedownOnly = true;
    opts.riichi = [];
  } else if (canFacedown(g, seat)) opts.facedown = true;
  if (!opts.tsumo && !k.afterCall && k.drawn !== null) {
    const as = wildFor(g, seat, k.drawn, true);
    if (as !== null) {
      opts.tsumo = true;
      opts.wild = as;
    }
  }
  return opts;
}

// A face-down discard: Nodoka once a hand, Tomoki while a rival in riichi
// still has their ippatsu, Mihoko when her last discard matches the
// shimocha's last one. Never with the riichi declaration.
function canFacedown(g, seat) {
  const k = g.k;
  const id = cardOf(g, seat);
  if (id === 'nodoka') return !k.saki.facedownUsed[seat];
  if (id === 'tomoki') return SEATS.some((x) => x !== seat && k.riichi[x] && k.riichi[x].ippatsu);
  if (id === 'mihoko') {
    const lastOf = (x) => k.discards[x].filter((d) => !d.facedown).at(-1);
    const mine = lastOf(seat);
    const next = lastOf((seat + 1) % 4);
    return !!mine && !!next && tileType(mine.tile) === tileType(next.tile);
  }
  return false;
}

// A discard is about to be made (before the hand changes): Kuro losing her
// dora, Koromo's punishment for a tsumogiri and who earns an extra turn.
export function onDiscard(g, seat, id, { facedown, riichi, tsumogiri, afterCall, dealerFirst }) {
  const s = g.s;
  const k = g.k;
  const ks = k.saki;
  if (facedown && plays(g, seat, 'nodoka')) ks.facedownUsed[seat] = true;
  if (ks.mustFacedown === seat) ks.mustFacedown = null;
  if (plays(g, seat, 'kuro') && !k.riichi[seat] && !s.saki.kuroOff[seat]
      && (isAka(id) || doraTypes(g).includes(tileType(id)))) {
    s.saki.kuroOff[seat] = true;
    g.event({ type: 'saki', kind: 'kuro', seat });
  }
  if (tsumogiri && !k.riichi[seat] && !riichi && !facedown) {
    for (const x of whoPlays(g, 'koromo', seat)) {
      if (k.wall.length <= 2) break;
      ks.moved.push(k.wall.pop(), k.wall.pop());
      k.pops += 2;
      g.event({ type: 'saki', kind: 'koromo', seat: x, target: seat });
    }
  }
  // the extra turn (one per normal turn, and a call in between cancels it)
  let extra = null;
  if (ks.inExtra !== seat) {
    const card = cardOf(g, seat);
    if (card === 'aislinn' && !afterCall && (!tsumogiri || dealerFirst)
        && SEATS.every((x) => x === seat || g.isClosed(x))) extra = { by: 'aislinn' };
    if (card === 'tomoe' && tileType(id) === 31) extra = { by: 'tomoe' };
    if (card === 'jun' && ks.junNext === seat) extra = { by: 'jun' };
    if (card === 'shiromi' && !facedown && SEATS.some((x) => x !== seat && k.riichi[x] && safeAgainst(g, x, id))) {
      extra = { by: 'shiromi', facedown: true };
    }
  }
  ks.junNext = null;
  ks.extraNext = extra ? { seat, ...extra } : null;
}

// Suji or genbutsu against a riichi seat: in their discards, discarded by
// anybody after their riichi, or three away from one of their discards.
function safeAgainst(g, x, id) {
  const k = g.k;
  const t = tileType(id);
  const theirs = k.discards[x].filter((d) => !d.facedown).map((d) => tileType(d.tile));
  if (theirs.includes(t)) return true;
  const r = k.discards[x].find((d) => d.riichi);
  if (r && SEATS.some((y) => k.discards[y].some((d) => d.n > r.n && !d.facedown && tileType(d.tile) === t))) return true;
  if (t >= 27) return false;
  const n = t % 9;
  return theirs.some((u) => u < 27 && Math.floor(u / 9) === Math.floor(t / 9) && Math.abs((u % 9) - n) === 3);
}

// The extra turn the seat that just discarded has earned, offered to it
// with the discard (it is optional): what it will be ({ by, facedown }), or
// null. With no tile left to draw there is none.
export function extraOffer(g, from) {
  const e = g.k.saki.extraNext;
  if (!e || e.seat !== from || g.k.wall.length === 0) return null;
  return e.facedown ? { by: e.by, facedown: true } : { by: e.by };
}

// The seat passed on its extra turn: the turn goes on.
export function declineExtra(g, from) {
  const ks = g.k.saki;
  if (!ks.extraNext || ks.extraNext.seat !== from) return;
  g.event({ type: 'saki', kind: 'extra-pass', seat: from, by: ks.extraNext.by });
  ks.extraNext = null;
}

// Nobody called the last discard: the seat that earned an extra turn draws
// again (true), else the turn goes on (false).
export function extraTurn(g, from) {
  const ks = g.k.saki;
  const e = ks.extraNext;
  ks.extraNext = null;
  if (!e || e.seat !== from || g.k.wall.length === 0) {
    ks.inExtra = null;
    return false;
  }
  ks.inExtra = from;
  if (e.facedown) ks.mustFacedown = from;
  g.event({ type: 'saki', kind: 'extra', seat: from, by: e.by });
  teruHonba(g);
  g.draw(from);
  return true;
}

// A riichi has just been accepted.
export function onRiichi(g, seat) {
  const k = g.k;
  const ks = k.saki;
  teruHonba(g);
  // Megan's duel ends when somebody else declares riichi
  if (ks.duel && seat !== ks.duel.a && seat !== ks.duel.b) {
    g.event({ type: 'saki', kind: 'duel-end', seat: ks.duel.a, target: ks.duel.b });
    ks.duel = null;
  }
  // Nelly (option 2): riichi in her first row after losing by ron last hand
  if (plays(g, seat, 'nelly') && g.s.saki.params[seat].option === 2 && g.s.saki.ronLost[seat] && k.discardCount[seat] <= 6) {
    ks.nellyDouble[seat] = true;
    g.event({ type: 'saki', kind: 'nelly', seat });
  }
}

// A call has just been made (chi, pon, open kan; before the meld is added).
export function onCall(g, seat, from, type) {
  const s = g.s;
  const k = g.k;
  const ks = k.saki;
  ks.extraNext = null;
  ks.inExtra = null;
  ks.mustFacedown = null;
  // Aislinn: whoever opens their hand bets 2000
  if (g.isClosed(seat)) {
    for (const x of whoPlays(g, 'aislinn', seat)) {
      const sticks = Math.min(2, Math.max(0, Math.floor(s.players[seat].score / 1000)));
      if (!sticks) continue;
      s.players[seat].score -= sticks * 1000;
      s.kyoutaku += sticks;
      g.event({ type: 'saki', kind: 'aislinn', seat: x, target: seat, n: sticks * 1000 });
    }
  }
  if (plays(g, seat, 'jun')) {
    s.players[from].score -= 300;
    s.players[seat].score += 300;
    ks.junNext = seat;
    g.event({ type: 'saki', kind: 'jun', seat, target: from });
  }
  if (type === 'chi' && plays(g, seat, 'yukiko') && !ks.chiFrom[seat].includes(from)) ks.chiFrom[seat].push(from);
  teruHonba(g);
}

// ------------------------------------------------------------ responses

// What the cards add to the answers to a discard (or a kan's tile): Yukiko's
// chii from anybody, Saki's pon of any winds, Yuu's pon of a red dragon,
// Sumire's ron on the previous discard and Choe's swap. out: seat ->
// options, as game.responseOptions builds them.
export function responseMods(g, from, id, kind, out) {
  const k = g.k;
  const t = tileType(id);
  if (kind !== 'discard') return out;
  for (const x of SEATS) {
    if (x === from) continue;
    const o = out[x] || {};
    const card = cardOf(g, x);
    const hand = k.hands[x];
    const free = !k.riichi[x] && k.wall.length > 0;
    if (card === 'yukiko' && free && t < 27) {
      const chis = g.chiOptions(hand, t);
      if (chis.length) {
        o.chi = chis;
        o.chiPriority = true;
      }
    }
    if (card === 'saki' && free && t >= 27 && t <= 30) {
      const winds = hand.filter((y) => tileType(y) >= 27 && tileType(y) <= 30);
      const seen = new Set((o.pon || []).map((p) => p.map(tileType).sort().join()));
      const pons = o.pon ? o.pon.slice() : [];
      for (let i = 0; i < winds.length; i++) {
        for (let j = i + 1; j < winds.length; j++) {
          const pair = [winds[i], winds[j]];
          const key = pair.map(tileType).sort().join();
          if (seen.has(key) || !hand.some((y) => !pair.includes(y) && !(tileType(y) === t))) continue;
          seen.add(key);
          pons.push(pair);
        }
      }
      if (pons.length) o.pon = pons;
    }
    if (card === 'yuu' && free) {
      const chun = hand.filter((y) => tileType(y) === 33);
      const river = redInRiver(g, x, from);
      if (chun.length >= 2 && river && hand.length > 2) {
        o.ponRed = { seat: river.seat, index: river.index, tile: river.tile, tiles: chun.slice(0, 2) };
        if (t === 33) delete o.pon;
      }
    }
    if (card === 'sumire') {
      const prev = k.discards[from].slice(0, -1).filter((d) => !d.facedown && !d.called).at(-1);
      if (prev && !blockedWin(g, x, allTiles(g, x, [...hand, prev.tile])) && g.canRon(x, prev.tile, 'discard')) o.ronPrev = prev.tile;
    }
    if (card === 'choe' && !k.riichi[x] && [g.seatWind(x), 27 + g.s.round].includes(t)) {
      const seen = new Set();
      const give = hand.filter((y) => {
        const u = tileType(y);
        if (!isYaochuu(u) || seen.has(u)) return false;
        seen.add(u);
        return true;
      });
      if (give.length) o.swap = give;
    }
    if (Object.keys(o).length) out[x] = o;
  }
  return out;
}

// A red dragon Yuu may take: the discard just made, else the latest one
// still lying face up in another player's pond.
function redInRiver(g, yuu, from) {
  const k = g.k;
  const last = k.discards[from].at(-1);
  if (last && tileType(last.tile) === 33 && !last.facedown) return { seat: from, index: k.discards[from].length - 1, tile: last.tile };
  for (const x of SEATS) {
    if (x === yuu) continue;
    const i = k.discards[x].findLastIndex((d) => tileType(d.tile) === 33 && !d.called && !d.facedown);
    if (i >= 0) return { seat: x, index: i, tile: k.discards[x][i].tile };
  }
  return null;
}

// The answers with priority over everything (ron included): Yuu's pon of a
// red dragon and Yukiko's chii; between two, the one closer to the
// discarder in turn order.
export function priorityCaller(g, order, resp, opts) {
  return order.find((x) => resp[x] && (resp[x].type === 'ponRed' || (resp[x].type === 'chi' && opts[x] && opts[x].chiPriority)));
}

// Choe's swap: the wind just discarded goes to her hand and her tile takes
// its place in the pond (nobody may call it there).
export function swapWind(g, choe, from, give) {
  const k = g.k;
  const d = k.discards[from].at(-1);
  const take = d.tile;
  const hand = k.hands[choe];
  hand.splice(hand.indexOf(give), 1, take);
  d.tile = give;
  d.swapped = true;
  // the bots read the table from the log: the pond and her hand as they are now
  const dahai = k.mjai.findLast((e) => e.type === 'dahai' && e.actor === from);
  if (dahai) dahai.pai = mjaiTile(give);
  rewriteHand(k.mjai, choe, give, take);
  g.event({ type: 'saki', kind: 'choe', seat: choe, target: from, give, take });
  teruHonba(g);
}

function rewriteHand(log, seat, from, to) {
  const a = mjaiTile(from);
  const b = mjaiTile(to);
  for (let i = log.length - 1; i >= 0; i--) {
    const e = log[i];
    if (e.type === 'tsumo' && e.actor === seat && e.pai === a) {
      e.pai = b;
      return;
    }
    if (e.type === 'start_kyoku') {
      const j = e.tehais[seat].lastIndexOf(a);
      if (j >= 0) e.tehais[seat][j] = b;
      return;
    }
  }
}

// --------------------------------------------------------------- payment

// What a win pays, with the cards: who counts as dealer, the rank up,
// Teru's honba, Hao's self draw, who pays nothing (Hiroe), who pays double
// (Yukiko, the duel, Komaki, Nelly). Returns { pay, notes, split } where
// pay[x] is what seat x owes the winner and split the self-draw split for
// the result screen (null when it is not a plain one).
export function sakiPay(g, w, from, res, ctx, honba, paoSeat, values) {
  const s = g.s;
  const k = g.k;
  const ks = k.saki;
  const tsumo = from === null;
  const card = cardOf(g, w);
  const dealer = g.dealer();
  const notes = [];
  let isDealer = w === dealer;
  let base = res.base;
  if (card === 'touka' && ctx.riichi) {
    if (isDealer && base >= 2000) {
      base = rankUp(base);
      notes.push('Touka: un rango más');
    } else if (!isDealer) {
      isDealer = true;
      notes.push('Touka: cobra como dealer');
    }
  }
  let unit = honba;
  if (card === 'teru' && honba) {
    unit = honba * Math.max(1, res.han);
    notes.push(`Teru: honba ×${Math.max(1, res.han)}`);
  }
  const pay = [0, 0, 0, 0];
  let split = null;
  if (tsumo) {
    if (paoSeat !== null) pay[paoSeat] = values.ronValue(base, isDealer) + unit * 300;
    else if (card === 'huiyu') {
      for (const x of SEATS) if (x !== w) pay[x] = values.ronValue(base, isDealer) + 1000 + unit * 100;
      notes.push('Hao: cada uno paga como ron + 1.000');
    } else {
      const tv = values.tsumoValues(base, isDealer);
      split = tv;
      for (const x of SEATS) if (x !== w) pay[x] = (x === dealer && w !== dealer ? tv.dealer : tv.other) + unit * 100;
    }
    // Hiroe in damaten pays nothing for somebody else's self draw
    for (const x of whoPlays(g, 'hiroe', w)) {
      if (!k.riichi[x] && g.isClosed(x) && g.realWaits(x).length && pay[x]) {
        pay[x] = 0;
        notes.push(`${s.players[x].name} (Hiroe) no paga`);
        split = null;
      }
    }
    if (card === 'yukiko') {
      for (const x of ks.chiFrom[w]) {
        if (!pay[x]) continue;
        pay[x] *= 2;
        notes.push(`Yukiko: ${s.players[x].name} paga el doble`);
        split = null;
      }
    }
  } else {
    const total = values.ronValue(base, isDealer);
    if (paoSeat !== null && paoSeat !== from) {
      pay[paoSeat] += total / 2;
      pay[from] += total / 2 + unit * 300;
    } else pay[from] += total + unit * 300;
  }
  const d = ks.duel;
  if (d && (d.a === w || d.b === w)) {
    const rival = d.a === w ? d.b : d.a;
    if (pay[rival]) {
      pay[rival] *= 2;
      notes.push('Duelo: pago doble');
      split = null;
    }
  }
  if (card === 'komaki') {
    for (const x of SEATS) pay[x] *= 2;
    notes.push('Komaki: valor ×2');
    split = split && { dealer: split.dealer * 2, other: split.other * 2 };
  }
  if (card === 'nelly' && ks.nellyDouble[w]) {
    for (const x of SEATS) pay[x] *= 2;
    notes.push('Nelly: valor ×2');
    split = split && { dealer: split.dealer * 2, other: split.other * 2 };
  }
  return { pay, notes, split, base, honbaUnit: unit, dealerCalc: isDealer };
}

function rankUp(base) {
  if (base >= 8000) return base + 8000;
  return { 2000: 3000, 3000: 4000, 4000: 6000, 6000: 8000 }[base] || base;
}

// Kirame wins with riichi on few points: extra dora indicators turn over
// first (as many as the dead wall holds).
export function kirameDora(g, w) {
  const k = g.k;
  if (!plays(g, w, 'kirame') || !k.riichi[w]) return 0;
  const score = g.s.players[w].score;
  const n = score < 2000 ? 3 : score < 5000 ? 2 : score < 8000 ? 1 : 0;
  let shown = 0;
  for (let i = 0; i < n && k.doraCount < 5; i++, shown++) g.revealDora();
  if (shown) g.event({ type: 'saki', kind: 'kirame', seat: w, n: shown });
  return shown;
}

// Nelly (option 1) loses by ron or the hand is a draw: the sticks on the
// table go to her and everybody else pays her 1000. deltas: the hand's.
// Returns true when she took the sticks.
export function nellyRefund(g, seat, deltas) {
  const s = g.s;
  if (!plays(g, seat, 'nelly') || s.saki.params[seat].option !== 1) return false;
  deltas[seat] += s.kyoutaku * 1000;
  for (const x of SEATS) {
    if (x === seat) continue;
    deltas[x] -= 1000;
    deltas[seat] += 1000;
  }
  g.event({ type: 'saki', kind: 'nelly-refund', seat, n: s.kyoutaku * 1000 + 3000 });
  s.kyoutaku = 0;
  return true;
}

// The tenpai payments of an exhaustive draw with the cards: Hao takes no
// part, and between Megan's duelists it is doubled.
export function notenPay(g, tenpai) {
  const ks = g.k.saki;
  const deltas = [0, 0, 0, 0];
  const part = SEATS.filter((x) => !plays(g, x, 'huiyu'));
  const ten = part.filter((x) => tenpai.includes(x));
  const not = part.filter((x) => !tenpai.includes(x));
  if (!ten.length || !not.length) return deltas;
  const each = 3000 / (ten.length * not.length);
  const d = ks.duel;
  for (const a of not) {
    for (const b of ten) {
      const dual = d && ((d.a === a && d.b === b) || (d.a === b && d.b === a));
      const p = each * (dual ? 2 : 1);
      deltas[a] -= p;
      deltas[b] += p;
    }
  }
  return deltas;
}

// At the end of a hand: Kirame's floor (the first time she would fall
// under zero) and who lost by ron (for Nelly's next hand).
export function onEndKyoku(g, result) {
  const s = g.s;
  const sk = s.saki;
  for (const x of SEATS) {
    if (plays(g, x, 'kirame') && !sk.kirameUsed[x] && s.players[x].score < 0) {
      result.deltas[x] -= s.players[x].score;
      s.players[x].score = 0;
      sk.kirameUsed[x] = true;
      g.event({ type: 'saki', kind: 'kirame-floor', seat: x });
    }
  }
  sk.ronLost = four((x) => result.type === 'agari' && result.wins.some((w) => !w.tsumo && w.from === x));
  s.sakiPrev = sk.picks.slice();
}

// ------------------------------------------------------------------ view

// Seats whose hand everybody sees: Komaki's own, and with Mihoko in last
// place, everybody else's.
export function revealedSeats(g) {
  const out = new Set();
  if (!g.s.saki || g.s.phase === 'pick') return out;
  for (const x of SEATS) if (plays(g, x, 'komaki')) out.add(x);
  for (const x of SEATS) {
    if (plays(g, x, 'mihoko') && g.ranking()[3] === x) for (const y of SEATS) if (y !== x) out.add(y);
  }
  return out;
}

export function sakiView(g, seat) {
  const s = g.s;
  const sk = s.saki;
  if (!sk) return null;
  const k = g.k;
  const ks = k && k.saki;
  const picking = s.phase === 'pick';
  return {
    mode: sk.mode,
    hand: sk.hands[seat].slice(),
    picking,
    // during the pick only whether each one has chosen; then the cards
    picks: SEATS.map((x) => {
      if (picking) return { picked: sk.picks[x] !== null, card: x === seat ? sk.picks[x] : null, param: x === seat ? sk.params[x] : null };
      return { picked: true, card: sk.picks[x], param: sk.params[x], off: !!ks && !!ks.duel && ks.duel.b === x };
    }),
    duel: ks && ks.duel,
    kuroOff: sk.kuroOff.slice(),
    kirameUsed: sk.kirameUsed.slice(),
    ronLost: sk.ronLost.slice(),
    nellyDouble: ks ? ks.nellyDouble.slice() : [false, false, false, false],
    facedownUsed: ks ? ks.facedownUsed.slice() : [false, false, false, false],
    extra: ks && ks.inExtra,
    honba: ks ? ks.honba : 0,
  };
}

// A seat's view of a pond: face-down tiles are hidden from the others
export function pondView(discards, mine) {
  return discards.map((d) => (d.facedown && !mine ? { ...d, tile: null } : d));
}

export { sortTiles };
