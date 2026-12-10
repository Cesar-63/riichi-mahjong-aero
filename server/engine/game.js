// Authoritative riichi mahjong state machine (Tenhou-style rules).
// The whole game lives in a plain JSON-serializable object (`game.s`), so it
// can be stored between stateless serverless invocations.
import {
  tileType, isYaochuu, isWind, isDragon, counts34, sortTiles, YAOCHUU, deadSlot, isGlass,
} from '../../public/js/shared/tiles.js';
import { waits, isAgari, isKokushi, decompose } from './hand.js';
import { evaluate, ronValue, tsumoValues, limitName } from './score.js';
import { mjaiTile, mjaiWind } from './mjai.js';
import { nearestYakuman, yakumanPlan } from './fluid.js';
import {
  BLOOD_LIMIT, BLOOD_UMA, COIN_FACES, bloodRate, ccLost, bloodFate,
} from '../../public/js/shared/blood.js';
import { CHEATS, CHEAT_KINDS, ACCUSE_FINE } from '../../public/js/shared/cheats.js';
import {
  ownWall, wallSlot, stackDragons, tenpaiTypes, idsFor, rewriteLog,
} from './cheats.js';
import { CARD_MODES, SAKI_START } from '../../public/js/shared/saki.js';
import {
  sakiState, sakiDeal, sakiPick, defaultPick, plays, agariFor, waitsFor, blockedWin,
  scoreMods, wildFor, ignoresFuriten, turnMods, onDiscard, extraTurn, extraOffer, declineExtra, onRiichi, onCall,
  responseMods, priorityCaller, swapWind, sakiPay, kirameDora, nellyRefund, notenPay,
  onEndKyoku, revealedSeats, sakiView, pondView,
} from './saki.js';

export const DEFAULT_CONFIG = {
  startScore: 25000,
  targetScore: 30000, // also the "return" score for final points
  uma: [20, 10, -10, -20],
  rounds: 1, // 1 = tonpuusen (East only), 2 = hanchan (East-South)
  // 'normal', or 'yakuman': the fluid wall that always feeds a yakuman (fluid.js)
  wall: 'normal',
  // Washizu mode: three of every four copies are glass (isGlass), so the
  // others see them in a hand; only the opaque copy stays hidden
  washizu: false,
  // Blood duel: null, 'washizu' (1000 points = 10 cc) or 'akagi' (100 cc).
  // The duelists bleed; it plays with the uma of the manga (BLOOD_UMA).
  blood: null,
  // the seats that bleed: null = all four (each on their own). By teams,
  // one per team, and the blood only moves between those two (a duel).
  duelists: null,
  // The back room (modo garito, shared/cheats.js): every player has a few
  // tricks, and anybody may accuse a player of cheating
  cheats: false,
  // Saki cards (shared/saki.js, engine/saki.js): null, 'saki' (four cards
  // for the game, one picked each hand) or 'race' (two new ones each hand)
  cards: null,
};

function cryptoRandom() {
  const a = new Uint32Array(1);
  globalThis.crypto.getRandomValues(a);
  return a[0] / 2 ** 32;
}

const SEATS = [0, 1, 2, 3];
const LAST = -1; // call(): the last discard

export { deadSlot };

// The fields of an action worth keeping in the record (a client may send more).
const ACT_FIELDS = ['type', 'tile', 't', 'tiles', 'call', 'kind', 'give', 'take', 'target', 'card', 'suit', 'option', 'facedown'];
const cleanAction = (a) => Object.fromEntries(ACT_FIELDS.filter((f) => a[f] !== undefined).map((f) => [f, a[f]]));

export class Game {
  // record: false for a hand played again from its record (replay.js),
  // which must not record itself. time: when the next move happens (ms),
  // set by the server; the record keeps it for the delayed spectators.
  constructor(state, rng = cryptoRandom, { record = true } = {}) {
    this.s = state;
    this.recording = record;
    this.time = null;
    // every random number of a hand goes into its record: with them and
    // the moves, the hand can be played again exactly (replay.js)
    this.rng = () => {
      const v = rng();
      if (this.recording && this.s.rec) this.s.rec.rng.push(v);
      return v;
    };
  }

  static create(names, config = {}, rng = cryptoRandom) {
    const cfg = { ...DEFAULT_CONFIG, ...config };
    if (!bloodRate(cfg.blood)) cfg.blood = null;
    if (!CARD_MODES.includes(cfg.cards) || cfg.cards === 'none') cfg.cards = null;
    if (cfg.cards && !config.startScore) cfg.startScore = SAKI_START;
    if (cfg.blood && !config.uma) cfg.uma = BLOOD_UMA.slice();
    const s = {
      config: cfg,
      players: names.map((name) => ({ name, score: cfg.startScore })),
      round: 0,
      kyokuNum: 0,
      honba: 0,
      kyoutaku: 0,
      // the streak (apart from honba), held by one player: see updateStreaks
      streaks: [0, 0, 0, 0],
      phase: 'init',
      k: null,
      result: null,
      final: null,
      // blood duel: checked = the cc lost at each duelist's last check;
      // duel = by teams, the points each duelist won (+) or paid (-) to the
      // rival duelist; settled = the final balances once the game is over
      blood: cfg.blood ? {
        duelists: cfg.duelists ? cfg.duelists.slice() : SEATS.slice(),
        checked: [0, 0, 0, 0],
        duel: [0, 0, 0, 0],
        dead: [],
        tosses: [],
        settled: null,
      } : null,
      coin: null,
      // modo garito: the tricks each one has left, the tsumikomi armed for
      // the next hand, the tricks of this hand that may still be caught
      // (open), who already accused this hand and every trick played (log)
      cheats: cfg.cheats ? {
        uses: SEATS.map(() => Object.fromEntries(CHEAT_KINDS.map((x) => [x, CHEATS[x].uses]))),
        armed: [false, false, false, false],
        open: [],
        accused: [false, false, false, false],
        turnUsed: null,
        log: [],
      } : null,
      saki: cfg.cards ? sakiState(cfg.cards) : null,
      seq: 0,
      events: [],
    };
    const g = new Game(s, rng);
    g.startKyoku();
    return g;
  }

  get k() {
    return this.s.k;
  }

  dealer() {
    return this.s.kyokuNum;
  }

  seatWind(seat) {
    return 27 + ((seat - this.s.kyokuNum + 4) % 4);
  }

  event(e) {
    this.s.seq++;
    this.s.events.push({ ...e, id: this.s.seq });
    if (this.s.events.length > 12) this.s.events.shift();
  }

  // The record of the game (#67), one hand at a time. s.rec is the hand
  // being played: the state before its deal (start), the random numbers it
  // used (rng) and every move (acts: { seat, a, t }); with them replay.js
  // plays it again. A hand closed goes to s.recs, which the server empties
  // into the store; it keeps its mjai log and its result too.
  openRecord() {
    if (!this.recording) return;
    const s = this.s;
    this.closeRecord();
    const { k, rec, recs, events, result, next, ...rest } = s;
    s.rec = { n: s.recN || 0, t0: this.time, start: JSON.parse(JSON.stringify(rest)), rng: [], acts: [] };
    s.recN = (s.recN || 0) + 1;
  }

  closeRecord() {
    const s = this.s;
    if (!this.recording || !s.rec) return;
    const r = s.rec;
    r.mjai = s.k ? s.k.mjai : [];
    r.result = s.result ? (({ ready, ...x }) => x)(s.result) : null;
    (s.recs || (s.recs = [])).push(r);
    s.rec = null;
  }

  // Full mjai event log of the current kyoku (k.mjai), what the bots read.
  // A hand saved before the log existed starts one mid-way.
  log(e) {
    if (!this.k.mjai) this.k.mjai = [];
    this.k.mjai.push(e);
  }

  logStart() {
    const s = this.s;
    const k = this.k;
    this.log({
      type: 'start_kyoku',
      bakaze: mjaiWind(s.round),
      dora_marker: mjaiTile(k.dead[4]),
      kyoku: s.kyokuNum + 1,
      honba: s.honba,
      kyotaku: s.kyoutaku,
      oya: this.dealer(),
      scores: s.players.map((p) => p.score),
      tehais: k.hands.map((h) => h.map(mjaiTile)),
    });
  }

  // ---------------------------------------------------------------- kyoku

  startKyoku() {
    this.openRecord();
    const tiles = Array.from({ length: 136 }, (_, i) => i);
    for (let i = tiles.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
    }
    // modo garito: a tsumikomi armed during the last hand stacks this
    // deal (one per hand: the first in the order of the deal)
    const c = this.s.cheats;
    const stacker = c ? [0, 1, 2, 3].map((i) => (this.dealer() + i) % 4).find((x) => c.armed[x]) : undefined;
    if (stacker !== undefined) {
      stackDragons(tiles, (stacker - this.dealer() + 4) % 4, this.rng);
      c.armed[stacker] = false;
      c.uses[stacker].tsumikomi--;
    }
    if (c) {
      c.open = [];
      c.accused = [false, false, false, false];
      c.turnUsed = null;
    }
    const dead = tiles.splice(tiles.length - 14, 14);
    // Dice choose whose wall is broken and where (counting the dealer as 1,
    // counter-clockwise; then that many stacks from the wall's right end).
    const dice = [1 + Math.floor(this.rng() * 6), 1 + Math.floor(this.rng() * 6)];
    const sum = dice[0] + dice[1];
    const breakWall = (this.dealer() + sum - 1) % 4;
    const four = (v) => SEATS.map(() => (typeof v === 'function' ? v() : v));
    const k = {
      wall: tiles,
      // dead[0..3] rinshan tiles, dead[4..8] dora indicators, dead[9..13] ura
      dead,
      kanCount: 0,
      dice,
      // first live stack, in clockwise stack order starting at seat 0's right end
      breakStack: ((4 - breakWall) % 4) * 17 + sum,
      pops: 0, // live tiles moved to the dead wall by kans
      lastDraw: null,
      doraCount: 1,
      pendingDora: 0,
      hands: four(() => []),
      melds: four(() => []),
      discards: four(() => []),
      drawn: null,
      riichi: four(null),
      riichiPending: null,
      furitenTemp: four(false),
      furitenRiichi: four(false),
      discardCount: four(0),
      callsMade: false,
      kansBy: four(0),
      firstDiscards: [],
      turn: this.dealer(),
      afterCall: false,
      rinshan: false,
      kuikae: [],
      pending: null,
      pao: four(() => ({ daisangen: null, daisuushii: null })),
      mjai: [],
    };
    this.s.k = k;
    this.s.result = null;
    for (let i = 0; i < 4; i++) {
      const seat = (this.dealer() + i) % 4;
      k.hands[seat] = k.wall.splice(0, 13);
    }
    if (this.s.config.wall === 'yakuman') this.fluidStart();
    this.logStart();
    this.event({ type: 'start' });
    if (stacker !== undefined) this.suspect(stacker, 'tsumikomi');
    this.draw(this.dealer());
    // Saki cards: everybody picks a card before the first discard
    if (this.s.saki) sakiDeal(this);
  }

  // Fluid wall ("always a yakuman", fluid.js): the hands are dealt as
  // usual; then a seat is picked at random, and the yakuman nearest to its
  // hand is the one the wall will bring it for the whole hand.
  fluidStart() {
    const k = this.k;
    const seat = Math.floor(this.rng() * 4);
    const plan = nearestYakuman(k.hands[seat], k.melds[seat], k.wall);
    k.fluid = plan ? { seat, key: plan.key } : null;
    if (plan) this.fluidPlan();
  }

  // what the fed seat is still missing for its yakuman (it follows what they keep and call)
  fluidPlan() {
    const k = this.k;
    const f = k.fluid;
    const plan = yakumanPlan(f.key, k.hands[f.seat], k.melds[f.seat], k.wall);
    f.need = plan ? plan.need : [];
    f.keep = plan ? plan.keep : null;
  }

  // Before a draw. The fed seat gets a tile it is missing, from the live
  // wall or, after a kan, in the dead wall's replacement tile. Anybody
  // else gets a tile the yakuman needs only when the live wall has more
  // copies than the fed hand is still missing: otherwise the yakuman could
  // no longer be drawn. The walls only swap tiles between their own slots.
  fluidDraw(seat, rinshan) {
    const k = this.k;
    const f = k.fluid;
    if (seat === f.seat) {
      this.fluidPlan();
      const i = k.wall.findIndex((id) => f.need.includes(tileType(id)));
      if (i < 0) return;
      const r = k.kanCount - 1;
      if (rinshan) [k.dead[r], k.wall[i]] = [k.wall[i], k.dead[r]];
      else [k.wall[0], k.wall[i]] = [k.wall[i], k.wall[0]];
      return;
    }
    if (rinshan) return; // a dead wall tile takes nothing from the live wall
    const left = counts34(k.wall);
    for (const t of f.need) left[t]--; // copies to spare, by type
    if (left[tileType(k.wall[0])] > 0) return;
    const i = k.wall.findIndex((id) => left[tileType(id)] > 0);
    if (i > 0) [k.wall[0], k.wall[i]] = [k.wall[i], k.wall[0]];
  }

  draw(seat, rinshan = false) {
    const k = this.k;
    let tile;
    let slot;
    if (rinshan) {
      if (k.fluid) this.fluidDraw(seat, true);
      tile = k.dead[k.kanCount - 1];
      k.wall.pop(); // keep the dead wall at 14 tiles
      k.pops++;
      slot = deadSlot(k.kanCount - 1);
    } else {
      if (k.wall.length === 0) return this.exhaustiveDraw();
      slot = 122 - k.wall.length - k.pops;
      if (k.fluid) this.fluidDraw(seat, false);
      tile = k.wall.shift();
    }
    k.hands[seat].push(tile);
    if (k.fluid && k.fluid.seat === seat) this.fluidPlan();
    this.s.drawSeq = (this.s.drawSeq || 0) + 1;
    k.lastDraw = { seat, slot, n: this.s.drawSeq };
    k.drawn = tile;
    k.turn = seat;
    k.afterCall = false;
    k.rinshan = rinshan;
    k.kuikae = [];
    this.s.phase = 'turn';
    this.log({ type: 'tsumo', actor: seat, pai: mjaiTile(tile) });
  }

  // -------------------------------------------------------------- helpers

  isClosed(seat) {
    return this.k.melds[seat].every((m) => m.type === 'ankan');
  }

  meldCount(seat, t) {
    let n = 0;
    for (const m of this.k.melds[seat]) for (const id of m.tiles) if (tileType(id) === t) n++;
    return n;
  }

  // Waits excluding tiles the player already holds all four copies of.
  realWaits(seat, hand = this.k.hands[seat]) {
    const c = counts34(hand);
    if (this.s.saki) {
      // (Saki's winds all stand for West: no copies to count)
      const w = waitsFor(this, seat, hand);
      return plays(this, seat, 'saki') ? w : w.filter((t) => c[t] + this.meldCount(seat, t) < 4);
    }
    return waits(c).filter((t) => c[t] + this.meldCount(seat, t) < 4);
  }

  // The shape's waits, as the seat's card reads the hand (Saki cards)
  handWaits(seat, hand = this.k.hands[seat]) {
    return this.s.saki ? waitsFor(this, seat, hand) : waits(counts34(hand));
  }

  // A complete hand (14 tiles' worth), as the seat's card reads it
  agariOf(seat, ids) {
    return this.s.saki ? agariFor(this, seat, ids) : isAgari(counts34(ids));
  }

  // The hand's best reading. Miyanaga Saki *may* treat winds as West: both
  // ways are tried.
  score(ctx) {
    const r = evaluate(ctx);
    if (!ctx.saki || !ctx.saki.west) return r;
    const plain = evaluate({ ...ctx, saki: { ...ctx.saki, west: false } });
    if (!r || (plain && plain.base > r.base)) return plain;
    return r;
  }

  isFuriten(seat) {
    const k = this.k;
    if (this.s.saki && ignoresFuriten(this, seat)) return false;
    if (k.furitenTemp[seat] || k.furitenRiichi[seat]) return true;
    // (a face-down discard does not exist: no furiten for it)
    const own = new Set(k.discards[seat].filter((d) => !d.facedown).map((d) => tileType(d.tile)));
    return this.handWaits(seat).some((t) => own.has(t));
  }

  breakIppatsu() {
    for (const r of this.k.riichi) if (r) r.ippatsu = false;
  }

  flushPendingDora() {
    const k = this.k;
    for (; k.pendingDora > 0; k.pendingDora--) this.revealDora();
  }

  revealDora() {
    const k = this.k;
    this.log({ type: 'dora', dora_marker: mjaiTile(k.dead[4 + k.doraCount]) });
    k.doraCount++;
  }

  // closed: the closed tiles with the winning one, when they are not the
  // hand's own (a Saki card's wildcard)
  buildCtx(seat, winTile, tsumo, chankan = false, closed = null) {
    const k = this.k;
    const r = k.riichi[seat];
    const hand = k.hands[seat];
    const firstGo = !k.callsMade && k.discardCount[seat] === 0;
    const ctx = {
      closed: closed || (tsumo ? hand.slice() : [...hand, winTile]),
      melds: k.melds[seat].map((m) => ({ type: m.type, tiles: m.tiles })),
      winTile,
      tsumo,
      seatWind: this.seatWind(seat),
      roundWind: 27 + this.s.round,
      riichi: r ? (r.double ? 2 : 1) : 0,
      ippatsu: !!(r && r.ippatsu),
      haitei: tsumo && !k.rinshan && k.wall.length === 0,
      houtei: !tsumo && !chankan && k.wall.length === 0,
      rinshan: tsumo && k.rinshan,
      chankan,
      tenhou: tsumo && seat === this.dealer() && firstGo,
      chiihou: tsumo && seat !== this.dealer() && firstGo,
      dora: k.dead.slice(4, 4 + k.doraCount),
      ura: k.dead.slice(9, 9 + k.doraCount),
    };
    if (this.s.saki) ctx.saki = scoreMods(this, seat, ctx);
    return ctx;
  }

  // ------------------------------------------------------------- options

  turnOptions(seat) {
    const k = this.k;
    if (this.s.phase !== 'turn' || k.turn !== seat) return null;
    const hand = k.hands[seat];
    const opts = { discard: [], riichi: [], tsumo: false, ankan: [], kakan: [], kyuushu: false };
    if (k.afterCall) {
      opts.discard = hand.filter((id) => !k.kuikae.includes(tileType(id)));
      return this.s.saki ? turnMods(this, seat, opts) : opts;
    }
    const r = k.riichi[seat];
    const c = counts34(hand);
    if (this.agariOf(seat, hand) && !(this.s.saki && blockedWin(this, seat, this.tilesOf(seat)))
        && this.score(this.buildCtx(seat, k.drawn, true))) opts.tsumo = true;
    opts.discard = r ? [k.drawn] : hand.slice();

    if (!r && this.isClosed(seat) && this.s.players[seat].score >= 1000 && k.wall.length >= 4 && this.riichiBloodOk(seat)) {
      const byType = new Map();
      for (const id of hand) {
        const t = tileType(id);
        if (!byType.has(t)) {
          const rest = hand.filter((x) => x !== id);
          byType.set(t, this.realWaits(seat, rest).length > 0);
        }
        if (byType.get(t)) opts.riichi.push(id);
      }
    }

    if (k.wall.length > 0 && k.kanCount < 4) {
      for (let t = 0; t < 34; t++) {
        if (c[t] !== 4) continue;
        if (!r || (tileType(k.drawn) === t && this.riichiKanOk(seat, t))) opts.ankan.push(t);
      }
      if (!r) {
        for (const m of k.melds[seat]) {
          const t = tileType(m.tiles[0]);
          if (m.type === 'pon' && c[t] > 0) opts.kakan.push(t);
        }
      }
    }

    if (k.discardCount[seat] === 0 && !k.callsMade) {
      const kinds = YAOCHUU.filter((t) => c[t] > 0).length;
      if (kinds >= 9) opts.kyuushu = true;
    }
    return this.s.saki ? turnMods(this, seat, opts) : opts;
  }

  // every tile of a seat: the closed hand and its melds
  tilesOf(seat, extra = []) {
    return [...this.k.hands[seat], ...extra, ...this.k.melds[seat].flatMap((m) => m.tiles)];
  }

  // A closed kan during riichi must not change the waits or the hand reading.
  riichiKanOk(seat, t) {
    const k = this.k;
    const hand13 = k.hands[seat].filter((id) => id !== k.drawn);
    const c13 = counts34(hand13);
    const before = waits(c13);
    const after = counts34(hand13.filter((id) => tileType(id) !== t));
    const afterWaits = waits(after);
    if (before.length === 0 || before.join() !== afterWaits.join()) return false;
    for (const w of before) {
      c13[w]++;
      const decs = decompose(c13.slice());
      c13[w]--;
      if (!decs.length || decs.some((d) => !d.sets.some((s) => s.k === 'k' && s.t === t))) return false;
    }
    return true;
  }

  canRon(seat, id, kind) {
    const k = this.k;
    const c = counts34(k.hands[seat]);
    c[tileType(id)]++;
    if (kind === 'ankan') {
      if (k.melds[seat].length || !isKokushi(c)) return false;
    } else if (!this.agariOf(seat, [...k.hands[seat], id])) {
      // Karijuku Tomoe in riichi: the white dragon is always her winning tile
      return !!this.s.saki && kind === 'discard' && !this.isFuriten(seat) && wildFor(this, seat, id, false) !== null;
    }
    if (this.isFuriten(seat)) return false;
    if (this.s.saki && blockedWin(this, seat, this.tilesOf(seat, [id]))) return false;
    return !!this.score(this.buildCtx(seat, id, false, kind !== 'discard'));
  }

  responseOptions(from, id, kind) {
    const k = this.k;
    const t = tileType(id);
    const out = {};
    // a face-down discard (Saki cards) does not exist: nobody may take it
    if (kind === 'discard' && k.discards[from].length && k.discards[from].at(-1).facedown) return out;
    for (const s of SEATS) {
      if (s === from) continue;
      const o = {};
      if (this.canRon(s, id, kind)) o.ron = true;
      if (kind === 'discard' && !k.riichi[s] && k.wall.length > 0) {
        const hand = k.hands[s];
        const same = hand.filter((x) => tileType(x) === t);
        if (same.length >= 2) {
          const pons = idPairs([same], [same]).filter(
            (pair) => hand.some((x) => !pair.includes(x) && tileType(x) !== t),
          );
          if (pons.length) o.pon = pons;
        }
        if (same.length === 3 && k.kanCount < 4) o.minkan = true;
        if (s === (from + 1) % 4 && t < 27) {
          const chis = this.chiOptions(hand, t);
          if (chis.length) o.chi = chis;
        }
      }
      if (Object.keys(o).length) out[s] = o;
    }
    return this.s.saki ? responseMods(this, from, id, kind, out) : out;
  }

  chiOptions(hand, t) {
    const n = t % 9;
    const out = [];
    const patterns = [];
    if (n >= 2) patterns.push([t - 2, t - 1, n >= 3 ? t - 3 : null]);
    if (n >= 1 && n <= 7) patterns.push([t - 1, t + 1, null]);
    if (n <= 6) patterns.push([t + 1, t + 2, n <= 5 ? t + 3 : null]);
    for (const [a, b, extra] of patterns) {
      const ia = hand.filter((x) => tileType(x) === a);
      const ib = hand.filter((x) => tileType(x) === b);
      if (!ia.length || !ib.length) continue;
      const forbid = extra === null ? [t] : [t, extra];
      for (const pair of idPairs([ia], [ib], true)) {
        const rest = hand.filter((x) => !pair.includes(x));
        if (rest.some((x) => !forbid.includes(tileType(x)))) out.push({ tiles: pair, forbid });
      }
    }
    return out;
  }

  pendingSeats() {
    const s = this.s;
    if (s.phase === 'turn') return [s.k.turn];
    if (s.phase === 'response') {
      const p = s.k.pending;
      return Object.keys(p.opts).map(Number).filter((x) => !p.resp[x]);
    }
    if (s.phase === 'result') return SEATS.filter((x) => !s.result.ready[x]);
    if (s.phase === 'coin') return s.coin.seats.filter((x) => !s.coin.tosses[x]);
    if (s.phase === 'pick') return SEATS.filter((x) => s.saki.picks[x] === null);
    return [];
  }

  // True when the seat's only legal move is forced (riichi tsumogiri).
  isForced(seat) {
    if (this.s.phase !== 'turn' || this.k.turn !== seat || !this.k.riichi[seat]) return false;
    const o = this.turnOptions(seat);
    return !o.tsumo && o.ankan.length === 0;
  }

  // -------------------------------------------------------------- actions

  // A move, recorded before it is made (a move may start the next hand,
  // whose record it does not belong to) and taken back if it is illegal.
  act(seat, a) {
    const rec = this.recording ? this.s.rec : null;
    const mark = rec && { acts: rec.acts.length, rng: rec.rng.length };
    if (rec) {
      const last = rec.acts.length ? rec.acts[rec.acts.length - 1].t : rec.t0;
      // in the order they were made, even when the server catches up late
      const t = this.time === null ? undefined : Math.max(this.time, last ?? -Infinity);
      rec.acts.push(t === undefined ? { seat, a: cleanAction(a) } : { seat, a: cleanAction(a), t });
    }
    try {
      return this.move(seat, a);
    } catch (e) {
      if (rec) {
        rec.acts.length = mark.acts;
        rec.rng.length = mark.rng;
      }
      throw e;
    }
  }

  move(seat, a) {
    const s = this.s;
    const k = s.k;
    if (a.type === 'cheat') return this.cheat(seat, a);
    if (a.type === 'accuse') return this.accuse(seat, a.target);
    if (s.phase === 'pick') return sakiPick(this, seat, a);
    if (s.phase === 'turn') {
      if (k.turn !== seat) throw new Error('not your turn');
      const o = this.turnOptions(seat);
      switch (a.type) {
        case 'discard':
          if (!o.discard.includes(a.tile)) throw new Error('illegal discard');
          if (a.facedown && !o.facedown && !o.facedownOnly) throw new Error('No puedes descartar boca abajo');
          return this.discard(seat, a.tile, false, !!(a.facedown || o.facedownOnly));
        case 'riichi':
          if (!o.riichi.includes(a.tile)) throw new Error('illegal riichi');
          return this.discard(seat, a.tile, true);
        case 'tsumo':
          if (!o.tsumo) throw new Error('cannot tsumo');
          return this.agari([seat], null, k.drawn, 'tsumo');
        case 'ankan':
          if (!o.ankan.includes(a.t)) throw new Error('illegal ankan');
          return this.ankan(seat, a.t);
        case 'kakan':
          if (!o.kakan.includes(a.t)) throw new Error('illegal kakan');
          return this.kakan(seat, a.t);
        case 'kyuushu':
          if (!o.kyuushu) throw new Error('cannot kyuushu');
          return this.abortiveDraw('kyuushu', { seat, hand: sortTiles(k.hands[seat]) });
        default:
          throw new Error('bad action');
      }
    }
    if (s.phase === 'response') {
      const p = k.pending;
      const o = p.opts[seat];
      if (!o || p.resp[seat]) throw new Error('no decision pending');
      if (a.type === 'ron' && !o.ron) throw new Error('cannot ron');
      if (a.type === 'minkan' && !o.minkan) throw new Error('cannot kan');
      if (a.type === 'pon' && !(o.pon || []).some((x) => sameIds(x, a.tiles))) throw new Error('cannot pon');
      if (a.type === 'chi' && !(o.chi || []).some((x) => sameIds(x.tiles, a.tiles))) throw new Error('cannot chi');
      // Saki cards: Yuu's pon of a red dragon, Sumire's ron on the previous
      // discard, Choe's swap of a wind
      if (a.type === 'ponRed' && !o.ponRed) throw new Error('cannot pon');
      if (a.type === 'ronPrev' && o.ronPrev === undefined) throw new Error('cannot ron');
      if (a.type === 'swap' && !(o.swap || []).includes(a.give)) throw new Error('cannot swap');
      if (a.type === 'extra' && !o.extra) throw new Error('No tienes un turno extra');
      if (!['ron', 'pon', 'chi', 'minkan', 'pass', 'ponRed', 'ronPrev', 'swap', 'extra'].includes(a.type)) throw new Error('bad action');
      p.resp[seat] = a;
      if (this.pendingSeats().length === 0) this.resolveWindow();
      return;
    }
    if (s.phase === 'result') {
      if (a.type !== 'ok') throw new Error('bad action');
      s.result.ready[seat] = true;
      if (s.result.ready.every(Boolean)) this.proceed();
      return;
    }
    if (s.phase === 'coin') {
      if (!s.coin.seats.includes(seat) || s.coin.tosses[seat]) throw new Error('no decision pending');
      if (a.type !== 'coin' || !COIN_FACES.includes(a.call)) throw new Error('bad action');
      return this.toss(seat, a.call);
    }
    throw new Error('game over');
  }

  defaultAction(seat) {
    const s = this.s;
    if (s.phase === 'pick') return this.act(seat, defaultPick(this, seat));
    if (s.phase === 'turn') {
      const o = this.turnOptions(seat);
      const tile = o.discard.includes(this.k.drawn) ? this.k.drawn : o.discard[o.discard.length - 1];
      return this.act(seat, { type: 'discard', tile });
    }
    // (an extra turn left unanswered is taken, as it always was)
    if (s.phase === 'response') return this.act(seat, { type: this.k.pending.opts[seat] && this.k.pending.opts[seat].extra ? 'extra' : 'pass' });
    if (s.phase === 'result') return this.act(seat, { type: 'ok' });
    if (s.phase === 'coin') return this.act(seat, { type: 'coin', call: COIN_FACES[Math.floor(this.rng() * 2)] });
  }

  // facedown: a Saki card's face-down discard (it does not exist for the
  // others: no calls, no ron, no furiten)
  discard(seat, id, riichi, facedown = false) {
    const k = this.k;
    const tsumogiri = id === k.drawn;
    if (this.s.saki) {
      onDiscard(this, seat, id, {
        facedown, riichi, tsumogiri, afterCall: k.afterCall,
        dealerFirst: seat === this.dealer() && k.discardCount[seat] === 0 && !k.callsMade,
      });
    }
    const hand = k.hands[seat];
    hand.splice(hand.indexOf(id), 1);
    const r = k.riichi[seat];
    // (an extra turn coming keeps a riichi's ippatsu for one more draw)
    if (r && !(k.saki && k.saki.extraNext && k.saki.extraNext.seat === seat)) r.ippatsu = false;
    const d = { tile: id, tsumogiri, riichi, called: false };
    if (facedown) d.facedown = true;
    // (Saki cards: the order of every discard, for genbutsu)
    if (this.s.saki) d.n = (k.saki.n = (k.saki.n || 0) + 1);
    k.discards[seat].push(d);
    k.furitenTemp[seat] = false;
    if (riichi) k.riichiPending = { seat, double: k.discardCount[seat] === 0 && !k.callsMade };
    if (!facedown && !k.callsMade && k.discardCount.reduce((a, b) => a + b, 0) < 4) k.firstDiscards.push(tileType(id));
    k.discardCount[seat]++;
    k.drawn = null;
    k.afterCall = false;
    k.rinshan = false;
    k.kuikae = [];
    this.flushPendingDora();
    if (riichi) this.log({ type: 'reach', actor: seat });
    this.log({ type: 'dahai', actor: seat, pai: mjaiTile(id), tsumogiri });
    this.event(facedown ? { type: 'discard', seat, tile: null, facedown: true } : { type: riichi ? 'riichi' : 'discard', seat, tile: id });
    this.openWindow('discard', seat, id);
  }

  ankan(seat, t) {
    const k = this.k;
    const ids = k.hands[seat].filter((x) => tileType(x) === t);
    k.hands[seat] = k.hands[seat].filter((x) => tileType(x) !== t);
    k.melds[seat].push({ type: 'ankan', tiles: ids, from: seat });
    k.kanCount++;
    k.kansBy[seat]++;
    this.flushPendingDora();
    this.log({ type: 'ankan', actor: seat, consumed: ids.map(mjaiTile) });
    this.revealDora();
    this.breakIppatsu();
    k.callsMade = true;
    k.drawn = null;
    this.event({ type: 'kan', seat });
    this.openWindow('ankan', seat, ids[0]);
  }

  kakan(seat, t) {
    const k = this.k;
    const id = k.hands[seat].find((x) => tileType(x) === t);
    k.hands[seat].splice(k.hands[seat].indexOf(id), 1);
    const m = k.melds[seat].find((x) => x.type === 'pon' && tileType(x.tiles[0]) === t);
    const consumed = m.tiles.map(mjaiTile);
    m.type = 'kakan';
    m.added = id;
    m.tiles.push(id);
    k.kanCount++;
    k.kansBy[seat]++;
    this.flushPendingDora();
    this.log({ type: 'kakan', actor: seat, pai: mjaiTile(id), consumed });
    k.pendingDora++;
    this.breakIppatsu();
    k.callsMade = true;
    k.drawn = null;
    this.event({ type: 'kan', seat });
    this.openWindow('kakan', seat, id);
  }

  openWindow(kind, from, tile) {
    const k = this.k;
    const opts = this.responseOptions(from, tile, kind);
    // Saki cards: an extra turn is optional, the one who earned it says so
    // while the others decide on the discard (a call cancels it anyway)
    const extra = this.s.saki && kind === 'discard' ? extraOffer(this, from) : null;
    if (extra) opts[from] = { extra };
    k.pending = { kind, from, tile, opts, resp: {} };
    this.s.phase = 'response';
    if (this.pendingSeats().length === 0) this.resolveWindow();
  }

  resolveWindow() {
    const k = this.k;
    const { kind, from, tile, resp } = k.pending;
    const t = tileType(tile);
    const order = [1, 2, 3].map((d) => (from + d) % 4);
    const opts = k.pending.opts;
    // Saki cards: Yuu's pon of a red dragon and Yukiko's chii go before a ron
    const prio = this.s.saki ? priorityCaller(this, order, resp, opts) : undefined;
    const rons = prio !== undefined ? [] : order.filter((x) => resp[x] && resp[x].type === 'ron');
    const facedown = kind === 'discard' && !!k.discards[from].at(-1).facedown;

    // Passing on a winning tile causes furiten (an ankan only counts for
    // players who could actually rob it; nobody sees a face-down discard).
    for (const x of order) {
      if (rons.includes(x) || facedown || (prio !== undefined && resp[x] && resp[x].type === 'ron')) continue;
      const missed = kind === 'ankan' ? !!(k.pending.opts[x] && k.pending.opts[x].ron) : this.handWaits(x).includes(t);
      if (missed) {
        if (k.riichi[x]) k.furitenRiichi[x] = true;
        else k.furitenTemp[x] = true;
      }
    }

    if (rons.length === 3) return this.abortiveDraw('sanchahou');
    if (rons.length) return this.agari(rons, from, tile, kind);
    k.pending = null;

    if (kind === 'kakan' || kind === 'ankan') return this.draw(from, true);

    if (k.riichiPending) {
      const { seat, double } = k.riichiPending;
      k.riichiPending = null;
      this.s.players[seat].score -= 1000;
      this.s.kyoutaku++;
      k.riichi[seat] = { double, ippatsu: true };
      this.log({ type: 'reach_accepted', actor: seat });
      if (this.s.saki) onRiichi(this, seat);
      if (k.riichi.every(Boolean)) return this.abortiveDraw('suucha');
    }
    if (k.kanCount === 4 && k.kansBy.filter((n) => n > 0).length > 1) {
      return this.abortiveDraw('suukaikan');
    }

    const caller = prio ?? order.find((x) => resp[x] && (resp[x].type === 'pon' || resp[x].type === 'minkan'))
      ?? order.find((x) => resp[x] && resp[x].type === 'chi');
    if (caller !== undefined && resp[caller].type === 'ponRed') {
      const r = opts[caller].ponRed;
      return this.call(caller, r.seat, r.tile, { type: 'pon', tiles: r.tiles }, r.index);
    }
    if (caller !== undefined) return this.call(caller, from, tile, resp[caller]);

    if (this.s.saki) {
      // nobody took the discard: Sumire's ron on the one before it, then Choe's swap
      const sumire = order.find((x) => resp[x] && resp[x].type === 'ronPrev');
      if (sumire !== undefined) return this.agari([sumire], from, opts[sumire].ronPrev, 'discard');
      const choe = order.find((x) => resp[x] && resp[x].type === 'swap');
      if (choe !== undefined) swapWind(this, choe, from, resp[choe].give);
    }

    if (!k.callsMade && k.firstDiscards.length === 4
        && isWind(k.firstDiscards[0]) && k.firstDiscards.every((x) => x === k.firstDiscards[0])) {
      return this.abortiveDraw('suufon');
    }
    if (k.wall.length === 0) return this.exhaustiveDraw();
    // (the extra turn: taken unless its owner passed on it)
    if (this.s.saki && resp[from] && resp[from].type === 'pass') declineExtra(this, from);
    if (this.s.saki && extraTurn(this, from)) return undefined;
    return this.draw((from + 1) % 4);
  }

  // at: the pond index of the tile taken, when it is not the last discard
  // (Matsumi Yuu's pon of an older red dragon)
  call(seat, from, tile, a, at = LAST) {
    const k = this.k;
    const t = tileType(tile);
    k.discards[from][at === LAST ? k.discards[from].length - 1 : at].called = true;
    if (this.s.saki) onCall(this, seat, from, a.type);
    this.breakIppatsu();
    k.callsMade = true;
    const hand = k.hands[seat];
    const take = (ids) => ids.forEach((id) => hand.splice(hand.indexOf(id), 1));
    let meld;
    let consumed;
    if (a.type === 'chi') {
      const opt = this.chiOptions(hand, t).find((x) => sameIds(x.tiles, a.tiles));
      take(a.tiles);
      consumed = a.tiles;
      meld = { type: 'chi', tiles: [tile, ...sortTiles(a.tiles)], called: tile, from };
      k.kuikae = opt.forbid;
    } else if (a.type === 'pon') {
      take(a.tiles);
      consumed = a.tiles;
      meld = { type: 'pon', tiles: [...a.tiles, tile], called: tile, from };
      k.kuikae = [t];
    } else {
      const ids = hand.filter((x) => tileType(x) === t);
      take(ids);
      consumed = ids;
      meld = { type: 'minkan', tiles: [...ids, tile], called: tile, from };
      k.kanCount++;
      k.kansBy[seat]++;
      this.flushPendingDora();
      k.pendingDora++;
    }
    k.melds[seat].push(meld);
    this.log({
      type: a.type === 'minkan' ? 'daiminkan' : a.type,
      actor: seat,
      target: from,
      pai: mjaiTile(tile),
      consumed: consumed.map(mjaiTile),
    });

    if (meld.type !== 'chi') {
      const trips = k.melds[seat].filter((m) => m.type !== 'chi').map((m) => tileType(m.tiles[0]));
      if (isDragon(t) && trips.filter(isDragon).length === 3) k.pao[seat].daisangen = from;
      if (isWind(t) && trips.filter(isWind).length === 4) k.pao[seat].daisuushii = from;
    }
    this.event({ type: a.type === 'minkan' ? 'kan' : a.type, seat });

    if (meld.type === 'minkan') return this.draw(seat, true);
    k.turn = seat;
    k.drawn = null;
    k.afterCall = true;
    k.rinshan = false;
    this.s.phase = 'turn';
  }

  // -------------------------------------------------------------- endings

  agari(winners, from, tile, kind) {
    const s = this.s;
    const k = s.k;
    const tsumo = from === null;
    const deltas = [0, 0, 0, 0];
    const wins = [];
    const dealer = this.dealer();
    // (Saki cards: Teru adds honba during the hand)
    const honba = s.honba + (k.saki ? k.saki.honba : 0);
    // Nelly (option 1) dealing in: the sticks on the table go to her
    const nelly = !tsumo && !!s.saki && plays(this, from, 'nelly') && s.saki.params[from].option === 1;
    winners.forEach((w, i) => {
      // a Saki card's wildcard: the tile (which stays in the hand) is
      // scored as the winning tile that is worth the most
      let wild = null;
      if (s.saki) {
        kirameDora(this, w);
        const as = wildFor(this, w, tile, tsumo);
        if (as !== null) wild = { real: tile, as };
      }
      const rest = tsumo ? k.hands[w].filter((x) => x !== tile) : k.hands[w];
      const ctx = wild
        ? this.buildCtx(w, wild.as, tsumo, kind === 'kakan' || kind === 'ankan', [...rest, wild.as])
        : this.buildCtx(w, tile, tsumo, kind === 'kakan' || kind === 'ankan');
      const res = this.score(ctx);
      const isDealer = w === dealer;
      let pay = [0, 0, 0, 0];
      // what each payer owes on a plain self draw (no pao), before honba
      let split = null;
      let paoSeat = null;
      let notes = [];
      let honbaPoints = honba * 300;
      if (res.yakumanKeys.includes('daisangen') && k.pao[w].daisangen !== null) paoSeat = k.pao[w].daisangen;
      if (res.yakumanKeys.includes('daisuushii') && k.pao[w].daisuushii !== null) paoSeat = k.pao[w].daisuushii;
      if (s.saki) {
        const r = sakiPay(this, w, from, res, ctx, honba, paoSeat, { ronValue, tsumoValues });
        ({ pay, split, notes } = r);
        honbaPoints = tsumo && paoSeat === null ? r.honbaUnit * 100 * pay.filter((p, x) => x !== w && p > 0).length : r.honbaUnit * 300;
      } else if (tsumo) {
        if (paoSeat !== null) {
          pay[paoSeat] = ronValue(res.base, isDealer) + honba * 300;
        } else {
          const tv = tsumoValues(res.base, isDealer);
          split = tv;
          for (const x of SEATS) {
            if (x !== w) pay[x] = (x === dealer ? tv.dealer : tv.other) + honba * 100;
          }
        }
      } else {
        const total = ronValue(res.base, isDealer);
        if (paoSeat !== null && paoSeat !== from) {
          pay[paoSeat] += total / 2;
          pay[from] += total / 2 + honba * 300;
        } else {
          pay[from] += total + honba * 300;
        }
      }
      const gain = pay.reduce((a, b) => a + b, 0);
      this.duelPay(w, pay);
      const own = pay.map((p) => -p);
      own[w] += gain + (i === 0 && !nelly ? s.kyoutaku * 1000 : 0);
      SEATS.forEach((x) => { deltas[x] += own[x]; });
      this.log({
        type: 'hora',
        actor: w,
        target: tsumo ? w : from,
        deltas: own,
        ura_markers: ctx.riichi ? ctx.ura.map(mjaiTile) : [],
      });
      const win = {
        seat: w,
        from,
        tsumo,
        hand: sortTiles(rest),
        winTile: tile,
        melds: k.melds[w],
        yaku: res.yaku,
        han: res.han,
        fu: res.fu,
        yakuman: res.yakuman,
        // points: all the winner collects (honba included; riichi deposits
        // are not). handPoints: the hand's own value; honbaPoints: the rest
        points: gain,
        handPoints: gain - honbaPoints,
        honbaPoints,
        tsumoSplit: split,
        label: limitName(res),
        pao: paoSeat,
        ura: ctx.riichi ? ctx.ura : [],
      };
      // Saki cards: what the cards changed in this win, and a wildcard
      if (s.saki) {
        win.saki = notes;
        if (wild) win.wild = wild;
        // Sumire's ron on the discard before the last one
        if (!tsumo && tile !== k.discards[from].at(-1).tile) win.prev = true;
      }
      wins.push(win);
    });
    if (nelly) nellyRefund(this, from, deltas);
    s.kyoutaku = 0;
    this.event({ type: tsumo ? 'tsumo' : 'ron', seat: winners[0], seats: winners });
    this.endKyoku({ type: 'agari', wins, deltas }, winners.includes(dealer));
  }

  exhaustiveDraw() {
    const k = this.k;
    const dealer = this.dealer();
    const tenpai = SEATS.filter((x) => this.realWaits(x).length > 0);
    // (a face-down discard does not exist)
    const pond = (x) => k.discards[x].filter((d) => !d.facedown);
    const nagashi = SEATS.filter(
      (x) => pond(x).length > 0 && pond(x).every((d) => isYaochuu(tileType(d.tile)) && !d.called),
    );
    let deltas = [0, 0, 0, 0];
    if (nagashi.length) {
      for (const n of nagashi) {
        for (const x of SEATS) {
          if (x === n) continue;
          const p = n === dealer || x === dealer ? 4000 : 2000;
          deltas[x] -= p;
          deltas[n] += p;
        }
      }
    } else if (this.s.saki) deltas = notenPay(this, tenpai);
    else if (tenpai.length > 0 && tenpai.length < 4) {
      for (const x of SEATS) {
        deltas[x] = tenpai.includes(x) ? 3000 / tenpai.length : -3000 / (4 - tenpai.length);
      }
    }
    if (this.s.saki) for (const x of SEATS) nellyRefund(this, x, deltas);
    const hands = {};
    for (const x of tenpai) hands[x] = sortTiles(k.hands[x]);
    this.log({ type: 'ryukyoku', deltas });
    this.event({ type: 'draw' });
    this.endKyoku(
      { type: 'draw', reason: nagashi.length ? 'nagashi' : 'exhaustive', tenpai, nagashi, hands, deltas },
      tenpai.includes(dealer),
    );
  }

  abortiveDraw(reason, extra = {}) {
    const deltas = [0, 0, 0, 0];
    if (this.s.saki) for (const x of SEATS) nellyRefund(this, x, deltas);
    this.log({ type: 'ryukyoku', deltas });
    this.event({ type: 'draw' });
    this.endKyoku({ type: 'draw', reason, abortive: true, deltas, tenpai: [], ...extra }, true);
  }

  // by score; in a blood duel the dead go last
  ranking() {
    const dead = (x) => (this.s.blood && this.s.blood.dead.includes(x) ? 1 : 0);
    return SEATS.slice().sort((a, b) => dead(a) - dead(b) || this.s.players[b].score - this.s.players[a].score || a - b);
  }

  // The streak, apart from honba. Only one player holds it at a time
  // (streaks: the holder's count, zero for everybody else).
  // - A win: the holder's streak grows by one; anybody else winning takes
  //   it, starting at one. With two winners at once (double ron) nothing
  //   changes.
  // - An exhaustive draw: a holder who is noten loses it; a holder who is
  //   tenpai keeps it, and it grows by one if they are the dealer. With
  //   nobody holding it, a tenpai dealer starts one.
  // - An abortive draw changes nothing.
  updateStreaks(result) {
    const s = this.s;
    const dealer = this.dealer();
    const next = (s.streaks || [0, 0, 0, 0]).slice(); // a game saved before streaks existed
    let holder = next.findIndex((n) => n > 0);
    if (result.type === 'agari') {
      if (result.wins.length === 1) {
        const w = result.wins[0].seat;
        const n = w === holder ? next[w] + 1 : 1;
        next.fill(0);
        next[w] = n;
      }
    } else if (!result.abortive) {
      const tenpai = result.tenpai || [];
      if (holder >= 0 && !tenpai.includes(holder)) {
        next[holder] = 0;
        holder = -1;
      }
      if (tenpai.includes(dealer) && (holder < 0 || holder === dealer)) next[dealer]++;
    }
    s.streaks = next;
  }

  endKyoku(result, renchan) {
    const s = this.s;
    s.players.forEach((p, i) => { p.score += result.deltas[i]; });
    if (s.saki) onEndKyoku(this, result);
    this.updateStreaks(result);
    s.k.pending = null;
    this.log({ type: 'end_kyoku' });
    const draw = result.type === 'draw';
    let { round, kyokuNum, honba } = s;
    // (Saki cards: the honba Teru added stay for what comes next)
    if (s.k.saki) honba += s.k.saki.honba;
    if (renchan) honba++;
    else {
      honba = draw ? honba + 1 : 0;
      kyokuNum++;
      if (kyokuNum === 4) {
        kyokuNum = 0;
        round++;
      }
    }

    const cfg = s.config;
    const top = Math.max(...s.players.map((p) => p.score));
    const dealerIsTop = this.ranking()[0] === this.dealer();
    const lastRegular = s.round === cfg.rounds - 1 && s.kyokuNum === 3;
    const extension = s.round >= cfg.rounds;
    let end = false;
    if (s.players.some((p) => p.score < 0)) end = true;
    // An abortive draw never ends the game, not even all-last or in the
    // extension: the hand is replayed with one more honba.
    else if (result.abortive) end = false;
    else if (extension) {
      if (top >= cfg.targetScore) end = true;
      if (s.kyokuNum === 3 && !renchan) end = true;
    } else if (lastRegular) {
      if (!renchan) end = top >= cfg.targetScore;
      else end = dealerIsTop && top >= cfg.targetScore; // agari-yame / tenpai-yame
    }
    const blood = s.blood ? this.bloodCheck() : null;
    if (blood && blood.dead.length) end = true;

    s.result = {
      ...result,
      blood,
      dora: s.k.dead.slice(4, 4 + s.k.doraCount),
      scores: s.players.map((p) => p.score),
      renchan,
      gameEnds: end,
      ready: [false, false, false, false],
    };
    s.next = { round, kyokuNum, honba };
    s.phase = 'result';
  }

  proceed() {
    const s = this.s;
    const b = s.result.blood;
    if (b && b.coins.length && !b.tosses) return this.startCoins(b.coins, 'kyoku');
    if (s.result.gameEnds || (s.blood && s.blood.dead.length)) return this.finish();
    Object.assign(s, s.next);
    s.next = null;
    this.startKyoku();
  }

  finish() {
    const s = this.s;
    const order = this.ranking();
    s.players[order[0]].score += s.kyoutaku * 1000;
    s.kyoutaku = 0;
    const cfg = s.config;
    const oka = ((cfg.targetScore - cfg.startScore) * 4) / 1000;
    s.final = order.map((seat, rank) => {
      const score = s.players[seat].score;
      const pts = (score - cfg.targetScore) / 1000 + cfg.uma[rank] + (rank === 0 ? oka : 0);
      return { seat, name: s.players[seat].name, score, rank: rank + 1, points: Math.round(pts * 10) / 10 };
    });
    if (s.blood) {
      this.settleBlood();
      const b = this.bloodCheck();
      this.markFinalBlood();
      if (b.coins.length) return this.startCoins(b.coins, 'end');
    }
    this.end();
  }

  end() {
    this.s.phase = 'end';
    this.event({ type: 'end' });
    this.closeRecord();
  }

  // ---------------------------------------------------------------- tricks

  // The discards (riichi ones included) made after event `id`, from hand to
  // hand: Tōzai counts them to swap a seat's players (#74). The events kept
  // are the last few, so it is asked after every action.
  discardsAfter(id) {
    return this.s.events.filter((e) => e.id > id && (e.type === 'discard' || e.type === 'riichi'));
  }

  // discards made so far this hand (the clock of the accusation windows)
  discardTotal() {
    return this.k.discardCount.reduce((a, b) => a + b, 0);
  }

  // Whether a seat may play a trick now (modo garito, shared/cheats.js).
  // The dice are loaded any time before the game ends, for the next hand;
  // the caterpillar and the swallow return in the seat's own turn, with a
  // tile just drawn, outside riichi, one trick a turn.
  canCheat(seat, kind) {
    const s = this.s;
    const c = s.cheats;
    if (!c || !CHEATS[kind] || c.uses[seat][kind] <= 0 || s.phase === 'end') return false;
    if (kind === 'tsumikomi') return !c.armed[seat];
    const k = this.k;
    if (s.phase !== 'turn' || k.turn !== seat || k.drawn === null || k.afterCall || k.riichi[seat]) return false;
    if (c.turnUsed === s.drawSeq || k.fluid || s.config.washizu) return false;
    if (kind === 'oruga') return ownWall(k, seat).length > 0;
    return k.melds[seat].length === 0 && k.wall.length >= 20;
  }

  cheat(seat, a) {
    const s = this.s;
    const c = s.cheats;
    const k = this.k;
    if (!this.canCheat(seat, a.kind)) throw new Error('Ahora no puedes hacer esa maña');
    if (a.kind === 'tsumikomi') {
      c.armed[seat] = true;
      return;
    }
    const hand = k.hands[seat];
    if (a.kind === 'oruga') {
      // a tile of the hand into the wall, the tile asked for out of it
      const i = k.wall.indexOf(a.take);
      if (!hand.includes(a.give) || i < 0 || !ownWall(k, seat).includes(i)) throw new Error('Esa ficha no está en tu tramo del muro');
      c.turnUsed = s.drawSeq;
      k.wall[i] = a.give;
      hand[hand.indexOf(a.give)] = a.take;
      if (k.drawn === a.give) k.drawn = a.take;
      rewriteLog(k.mjai, seat, a.give, a.take);
      c.uses[seat].oruga--;
      return this.suspect(seat, 'oruga', { slot: wallSlot(k, i) });
    }
    // tsubame: the hand changes places with a row of tiles made ready, from
    // the seat's own part of the wall if they are there, else from the
    // rest of the live wall; the tile to throw away is the drawn one
    const own = ownWall(k, seat).map((i) => k.wall[i]);
    const rest = k.wall.filter((id) => !own.includes(id));
    let types = tenpaiTypes(counts34([...hand, ...own]), this.rng);
    if (!types) types = tenpaiTypes(counts34([...hand, ...k.wall]), this.rng);
    if (!types) throw new Error('El muro no da para un tsubame-gaeshi');
    c.turnUsed = s.drawSeq;
    const junk = types.pop();
    const ids = idsFor([...types, junk], [hand, own, rest]);
    const out = hand.filter((id) => !ids.includes(id));
    const into = ids.filter((id) => !hand.includes(id));
    const done = new Set();
    into.forEach((id, n) => {
      k.wall[k.wall.indexOf(id)] = out[n];
      rewriteLog(k.mjai, seat, out[n], id, done);
    });
    k.hands[seat] = ids;
    k.drawn = ids[ids.length - 1];
    c.uses[seat].tsubame--;
    return this.suspect(seat, 'tsubame');
  }

  // A trick has just been played: it leaves its gesture on the table (the
  // event) and may be caught until `until` discards. Each rival notices it
  // or not now; one who did may accuse from discard `spots[x]` on (the
  // bots do, server/handler.js; a person accuses on their own).
  suspect(seat, kind, extra = {}) {
    const c = this.s.cheats;
    const total = this.discardTotal();
    const { window, spot } = CHEATS[kind];
    const spots = {};
    for (const x of SEATS) {
      if (x !== seat && this.rng() < spot) spots[x] = total + 1 + Math.floor(this.rng() * (window - 1));
    }
    c.open.push({ seat, kind, until: total + window, spots });
    c.log.push({ seat, kind, caught: false, by: null });
    this.event({ type: 'cheat', seat, kind, ...extra });
  }

  // the seat a bot that noticed a trick accuses now, or null
  dueAccusation(seat) {
    const c = this.s.cheats;
    if (!c || !['turn', 'response'].includes(this.s.phase) || c.accused[seat]) return null;
    const total = this.discardTotal();
    const o = c.open.find((x) => x.seat !== seat && x.spots[seat] !== undefined && x.spots[seat] <= total && total <= x.until);
    return o ? o.seat : null;
  }

  // "¡Te pillé!": right (a trick of theirs is still open), chombo for the
  // cheat and the hand is played again; wrong, the accuser pays the fine to
  // the accused. One accusation per player and hand.
  accuse(seat, target) {
    const s = this.s;
    const c = s.cheats;
    if (!c) throw new Error('En esta mesa no hay mañas');
    if (!['turn', 'response'].includes(s.phase)) throw new Error('Ahora no se puede acusar');
    if (!SEATS.includes(target) || target === seat) throw new Error('Acusación inválida');
    if (c.accused[seat]) throw new Error('Ya acusaste en esta mano');
    c.accused[seat] = true;
    const total = this.discardTotal();
    const o = c.open.find((x) => x.seat === target && total <= x.until);
    if (!o) {
      s.players[seat].score -= ACCUSE_FINE;
      s.players[target].score += ACCUSE_FINE;
      this.event({ type: 'accuse', seat, target, ok: false });
      return;
    }
    const entry = c.log.findLast((x) => x.seat === target && x.kind === o.kind);
    entry.caught = true;
    entry.by = seat;
    c.open = [];
    this.event({ type: 'accuse', seat, target, ok: true });
    this.chombo(target, seat, o.kind);
  }

  // Chombo: the cheat pays a mangan (a dealer 4000 to each; anybody else
  // 4000 to the dealer and 2000 to the others) and the same hand is played
  // again, with the same honba. Riichi deposits stay on the table.
  chombo(cheat, by, kind) {
    const s = this.s;
    const dealer = this.dealer();
    const deltas = [0, 0, 0, 0];
    for (const x of SEATS) {
      if (x === cheat) continue;
      const p = cheat === dealer || x === dealer ? 4000 : 2000;
      deltas[x] += p;
      deltas[cheat] -= p;
    }
    this.k.pending = null;
    this.log({ type: 'ryukyoku', deltas });
    this.event({ type: 'draw' });
    this.endKyoku({ type: 'draw', reason: 'chombo', abortive: true, deltas, tenpai: [], seat: cheat, by, kind }, true);
    s.next = { round: s.round, kyokuNum: s.kyokuNum, honba: s.honba };
  }

  // What a seat sees of the tricks: its own (what it has left, whether the
  // dice are loaded, what it may play now and the part of the wall it
  // built, for the caterpillar) and the tricks caught so far
  cheatView(seat) {
    const c = this.s.cheats;
    if (!c) return null;
    const k = this.k;
    const can = Object.fromEntries(CHEAT_KINDS.map((x) => [x, this.canCheat(seat, x)]));
    return {
      uses: c.uses[seat],
      armed: c.armed[seat],
      accused: c.accused[seat],
      can,
      wall: can.oruga ? ownWall(k, seat).map((i) => ({ id: k.wall[i], slot: wallSlot(k, i) })) : null,
      log: c.log.map((x) => (x.caught || x.seat === seat ? x : null)).filter(Boolean),
    };
  }

  // ---------------------------------------------------------------- blood

  isDuelist(seat) {
    return !!this.s.blood && this.s.blood.duelists.includes(seat);
  }

  // the rival duelist in a duel by teams (two duelists), or -1
  rivalOf(seat) {
    const d = this.s.blood ? this.s.blood.duelists : [];
    return d.length === 2 && d.includes(seat) ? d.find((x) => x !== seat) : -1;
  }

  // By teams only a payment between the two duelists draws blood (a direct
  // hit or the rival's share of a self draw), as between Akagi and Washizu.
  duelPay(winner, pay) {
    const b = this.s.blood;
    const rival = this.rivalOf(winner);
    if (!b || rival < 0 || !pay[rival]) return;
    b.duel[winner] += pay[rival];
    b.duel[rival] -= pay[rival];
  }

  // A duelist's balance in points: on their own, the score against the
  // starting one; in a duel, what they won or paid to the rival duelist.
  // Once the game is over, the final settlement (settleBlood).
  bloodBalance(seat) {
    const s = this.s;
    const b = s.blood;
    if (b.settled) return b.settled[seat];
    if (this.rivalOf(seat) >= 0) return b.duel[seat];
    return s.players[seat].score - s.config.startScore;
  }

  // cc a seat has lost so far (null for whoever does not bleed)
  bloodLost(seat) {
    if (!this.isDuelist(seat)) return null;
    return ccLost(this.bloodBalance(seat), bloodRate(this.s.config.blood));
  }

  // The final settlement, with uma and oka: on their own, the final points
  // (negative ones are paid in blood); in a duel, what was paid between the
  // duelists plus the difference of their final points.
  settleBlood() {
    const s = this.s;
    const b = s.blood;
    const pts = [0, 0, 0, 0];
    for (const f of s.final) pts[f.seat] = Math.round(f.points * 1000);
    b.settled = SEATS.map((x) => {
      const rival = this.rivalOf(x);
      return rival >= 0 ? b.duel[x] + pts[x] - pts[rival] : pts[x];
    });
  }

  // After a payment: who dies (over the limit) and who tosses the coin (in
  // the coin zone, having bled more since their last check). The dead are
  // marked at once. Returns what everybody sees on the result screen.
  bloodCheck() {
    const b = this.s.blood;
    const lost = SEATS.map((x) => this.bloodLost(x));
    const coins = [];
    const dead = [];
    for (const x of b.duelists) {
      if (b.dead.includes(x)) continue;
      const fate = bloodFate(lost[x], b.checked[x]);
      b.checked[x] = lost[x];
      if (fate === 'dead') dead.push(x);
      if (fate === 'coin') coins.push(x);
    }
    b.dead.push(...dead);
    return { lost, coins, dead, tosses: null };
  }

  // A riichi stick is paid in blood too (when the score is the balance):
  // it is not allowed when it would take the duelist over the limit.
  riichiBloodOk(seat) {
    const s = this.s;
    if (!this.isDuelist(seat) || this.rivalOf(seat) >= 0) return true;
    const after = s.players[seat].score - 1000 - s.config.startScore;
    return ccLost(after, bloodRate(s.config.blood)) <= BLOOD_LIMIT;
  }

  startCoins(seats, after) {
    const s = this.s;
    s.coin = { seats: seats.slice(), after, tosses: {} };
    s.phase = 'coin';
    this.event({ type: 'coin-start', seats: seats.slice() });
  }

  // Heads or tails: the engine tosses the coin; a wrong call kills.
  toss(seat, call) {
    const s = this.s;
    const face = COIN_FACES[Math.floor(this.rng() * 2)];
    const ok = face === call;
    s.coin.tosses[seat] = { call, face, ok };
    s.blood.tosses.push({ seat, call, face, ok, lost: this.bloodLost(seat) });
    if (!ok) s.blood.dead.push(seat);
    this.event({ type: 'coin', seat, call, face, ok });
    if (this.pendingSeats().length) return;
    const { after, tosses } = s.coin;
    s.coin = null;
    if (after === 'end') {
      this.markFinalBlood();
      return this.end();
    }
    s.result.blood.tosses = tosses;
    this.proceed();
  }

  // the blood of each final line: cc lost and whether they died
  markFinalBlood() {
    const b = this.s.blood;
    for (const f of this.s.final) {
      f.blood = this.isDuelist(f.seat) ? { lost: this.bloodLost(f.seat), dead: b.dead.includes(f.seat) } : null;
    }
  }

  // ----------------------------------------------------------------- view

  // A seat's concealed hand split like the owner sees it (drawn tile apart).
  handOf(seat) {
    const k = this.k;
    const drawn = k.turn === seat && k.drawn !== null ? k.drawn : null;
    return { hand: sortTiles(k.hands[seat].filter((x) => x !== drawn)), drawn };
  }

  // Washizu: the glass tiles of a seat's concealed hand, split like handOf
  glassOf(seat) {
    const { hand, drawn } = this.handOf(seat);
    return { hand: hand.filter(isGlass), drawn: drawn !== null && isGlass(drawn) ? drawn : null };
  }

  view(seat) {
    const s = this.s;
    const k = s.k;
    let options = null;
    if (s.phase === 'turn' && k.turn === seat) options = { kind: 'turn', ...this.turnOptions(seat) };
    if (s.phase === 'response' && k.pending.opts[seat] && !k.pending.resp[seat]) {
      options = { kind: 'response', tile: k.pending.tile, from: k.pending.from, ...k.pending.opts[seat] };
    }
    if (s.phase === 'coin' && this.pendingSeats().includes(seat)) options = { kind: 'coin', faces: COIN_FACES };
    if (s.phase === 'pick' && s.saki.picks[seat] === null) options = { kind: 'pick' };
    const mine = k.hands[seat];
    // Saki cards: the hands everybody sees (Komaki, Mihoko)
    const shown = s.saki ? revealedSeats(this) : null;
    const drawn = k.turn === seat && k.drawn !== null ? k.drawn : null;
    return {
      seat,
      phase: s.phase,
      round: s.round,
      kyokuNum: s.kyokuNum,
      honba: s.honba,
      // Saki cards: the honba Teru added this hand
      honbaExtra: k.saki ? k.saki.honba : 0,
      kyoutaku: s.kyoutaku,
      dealer: this.dealer(),
      wallLeft: k.wall.length,
      wall: {
        dice: k.dice,
        breakStack: k.breakStack,
        liveTaken: 122 - k.wall.length - k.pops,
        pops: k.pops,
        doraCount: k.doraCount,
        lastDraw: k.lastDraw,
      },
      dora: k.dead.slice(4, 4 + k.doraCount),
      turn: k.turn,
      players: s.players.map((p, i) => ({
        name: p.name,
        score: p.score,
        wind: this.seatWind(i) - 27,
        riichi: !!k.riichi[i],
        streak: (s.streaks || [])[i] || 0,
        handCount: k.hands[i].length - (k.turn === i && k.drawn !== null ? 1 : 0),
        hasDrawn: k.turn === i && k.drawn !== null,
        melds: k.melds[i],
        discards: s.saki ? pondView(k.discards[i], i === seat) : k.discards[i],
        // Saki cards: a hand on view for everybody (null: hidden, or my own)
        revealed: shown && shown.has(i) && i !== seat ? this.handOf(i) : null,
        // Washizu: the glass tiles of a rival's hand, which everybody sees
        // (never the opaque ones); null for my own hand and outside the mode
        glass: s.config.washizu && i !== seat ? this.glassOf(i) : null,
      })),
      hand: sortTiles(mine.filter((x) => x !== drawn)),
      drawn,
      furiten: this.isFuriten(seat),
      // fluid wall: who it feeds, towards which yakuman and how many tiles are left to come (public)
      fluid: k.fluid && k.fluid.key ? { seat: k.fluid.seat, yakuman: k.fluid.key, left: k.fluid.need.length } : null,
      options,
      result: s.result,
      final: s.final,
      // blood duel: what everybody sees (each duelist's cc lost, who died,
      // the coin being tossed); null outside the mode
      blood: s.blood ? {
        mode: s.config.blood,
        rate: bloodRate(s.config.blood),
        duelists: s.blood.duelists,
        lost: SEATS.map((x) => this.bloodLost(x)),
        dead: s.blood.dead,
        coin: s.coin ? { seats: s.coin.seats, tosses: s.coin.tosses } : null,
      } : null,
      // modo garito: my tricks (null outside the mode)
      cheats: this.cheatView(seat),
      // Saki cards: my cards and everybody's pick (null outside the mode)
      saki: sakiView(this, seat),
      events: s.events,
      config: s.config,
    };
  }
}

function sameIds(a, b) {
  return a.length === b.length && sortTiles(a).join() === sortTiles(b).join();
}

// Distinct id pairs drawn from candidate lists, distinguishing red fives.
// [[same]] x [[same]] -> pairs from one list; with `cross`, one from each list.
function idPairs([a], [b], cross = false) {
  const pick = (list) => {
    const reds = list.filter((x) => x === 16 || x === 52 || x === 88);
    const plain = list.filter((x) => !reds.includes(x));
    return { reds, plain };
  };
  const out = [];
  const seen = new Set();
  const add = (p) => {
    const key = p.map((x) => (x === 16 || x === 52 || x === 88 ? 'r' : 'n') + (x >> 2)).sort().join();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(p);
    }
  };
  if (cross) {
    const A = pick(a);
    const B = pick(b);
    for (const x of [...A.plain.slice(0, 1), ...A.reds]) for (const y of [...B.plain.slice(0, 1), ...B.reds]) add([x, y]);
    return out;
  }
  const { reds, plain } = pick(a);
  if (plain.length >= 2) add([plain[0], plain[1]]);
  if (reds.length && plain.length >= 1) add([reds[0], plain[0]]);
  return out;
}
