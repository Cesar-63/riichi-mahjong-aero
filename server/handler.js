// Stateless request handler: every call loads the room from the store,
// applies the request plus any expired timers, and saves it back.
import { Game } from './engine/game.js';
import { botAction, LEVELS } from './engine/bot.js';
import { CHARACTERS, characterId, isCharacter, fillCharacters } from '../public/js/shared/characters.js';
import { BLOOD_MODES, bled } from '../public/js/shared/blood.js';
import { riichiDrama } from '../public/js/shared/drama.js';
import { botCheat } from './engine/cheats.js';
import { handSummary } from './engine/replay.js';
import { RECORD_TTL, recordKeys, newRecordId } from './records.js';
import { watchView, SPECTATOR_DELAY } from './spectate.js';

export { RECORD_TTL, recordKeys };

const env = (typeof process !== 'undefined' && process.env) || {};
export const TIMING = {
  turnMs: Number(env.TURN_SECONDS || 5) * 1000,
  bankMs: Number(env.BANK_SECONDS || 10) * 1000,
  graceMs: 1200, // network/polling latency allowance
  resultMs: Number(env.RESULT_SECONDS || 20) * 1000, // the reveal and the payment in sticks come first
  autoMs: 700, // forced riichi tsumogiri
  botMs: 600, // test-mode bot thinking time
  // pause at the start of every hand for the shuffle/wall/dice/deal animation
  introMs: Number(env.INTRO_SECONDS ?? 8) * 1000,
  // pause after a riichi is declared, for its cinematic (table3d.js
  // RIICHI_CINEMA, plus room for the polling to catch up)
  cinemaMs: Number(env.CINEMA_SECONDS ?? 5) * 1000,
  // more time for the result sheet when a hand's payment draws a player's
  // blood, for its cinematic (#112, cinema.js BLOOD_SHOTS)
  bloodCinemaMs: Number(env.BLOOD_CINEMA_SECONDS ?? 7) * 1000,
  offlineMs: 1500, // decision time for disconnected players
  offlineAfterMs: 10000,
};
// Time per action, chosen per room by whoever opens it (the host can change
// it in the waiting room). "free": no clock for the players who are online.
export const TIME_PRESETS = {
  fast: { turnMs: 3000, bankMs: 5000 },
  normal: { turnMs: TIMING.turnMs, bankMs: TIMING.bankMs },
  slow: { turnMs: 10000, bankMs: 20000 },
  free: null,
};
const timingId = (id) => (Object.hasOwn(TIME_PRESETS, id) ? id : 'normal');
// the room's clock ({ turnMs, bankMs }), or null when there is no limit
const clockOf = (room) => TIME_PRESETS[timingId(room.timing)];
// The wall, chosen per room like the time: 'normal', or 'yakuman', the
// experiment of a fluid wall that always feeds somebody a yakuman
// (engine/fluid.js).
export const WALLS = ['normal', 'yakuman'];
const wallId = (id) => (WALLS.includes(id) ? id : 'normal');
// The tiles, chosen per room like the wall: 'normal', or 'washizu', where
// three of every four copies are glass and the others see them in a hand.
export const TILE_SETS = ['normal', 'washizu'];
const tilesId = (id) => (TILE_SETS.includes(id) ? id : 'normal');
// The blood duel, chosen per room like the tiles: 'none', 'washizu'
// (1000 points = 10 cc) or 'akagi' (100 cc): see engine/game.js.
export { BLOOD_MODES };
const bloodId = (id) => (BLOOD_MODES.includes(id) ? id : 'none');
// The back room (modo garito, shared/cheats.js): tricks and accusations.
// Only in practice for now: with polling, a gesture would reach some
// players later than others and the accusation window would not be fair
// (#66), so it plays against bots alone. It always plays with the usual
// wall and tiles (the tricks need a wall).
export const CHEAT_MODES = ['none', 'garito'];
const cheatsId = (id) => (CHEAT_MODES.includes(id) ? id : 'none');
const ROOM_TTL = 6 * 3600 * 1000;
const LOCK_MS = 5000;

const MODE_NAME = { classic: 'Clásico', teams: 'Por equipos' };

const keys = (code) => ({
  room: `mj:room:${code}`,
  meta: `mj:meta:${code}`,
  lock: `mj:lock:${code}`,
  seen: `mj:seen:${code}`,
});

function newRoom(code) {
  // mode: 'classic' (ranked, 4 individual players) or 'teams' (2 vs 2); set by whoever opens the room
  return { code, version: 0, status: 'lobby', mode: null, timing: 'normal', wall: 'normal', tiles: 'normal', blood: 'none', cheats: 'none', queue: [], seats: null, game: null, clock: null, deadline: null, recordId: null };
}

function cleanName(n) {
  return String(n || '').replace(/[<>&"'`]/g, '').trim().slice(0, 16) || 'Jugador';
}

export async function handle(body, store, now = Date.now()) {
  const op = body && body.op;
  const code = String(body.room || 'publica').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) || 'publica';
  const token = String(body.token || '');
  if (!/^[a-f0-9]{16,64}$/.test(token)) return { status: 400, body: { error: 'token inválido' } };
  const k = keys(code);

  // the heartbeat is written alongside the request, not before it
  const hb = body.hb ? store.hset(k.seen, token, String(now), ROOM_TTL) : null;
  try {
    return await route(body, store, now, op, code, token, k);
  } finally {
    await hb;
  }
}

async function route(body, store, now, op, code, token, k) {

  if (op === 'poll') {
    const meta = await store.get(k.meta);
    if (meta) {
      const [ver, dl] = meta.split(':').map(Number);
      if (ver === body.since && (!dl || now < dl)) return { status: 200, body: { same: true, version: ver, now } };
      if (dl && now >= dl) {
        const r = await withRoom(store, code, now, () => false, { wait: false, beat: body.hb ? token : null });
        if (r) return { status: 200, body: viewFor(r.room, token, r.seen, now) };
      }
    }
    const [room, allSeen] = await Promise.all([load(store, code), store.hgetall(k.seen)]);
    const seen = room.status === 'playing' ? allSeen : {};
    if (body.hb && room.status === 'playing') seen[token] = String(now);
    return { status: 200, body: viewFor(room, token, seen, now) };
  }

  if (op === 'watch') {
    // a spectator (#67): the table played again from the record, late
    const room = await load(store, code);
    return { status: 200, body: await watchView(room, store, token, body, now) };
  }

  if (['join', 'leave', 'act', 'abandon', 'team', 'ready', 'start', 'fill', 'request', 'timing', 'wall', 'tiles', 'blood', 'character', 'duelist'].includes(op)) {
    let error = null;
    const r = await withRoom(store, code, now, (room, seen) => {
      try {
        return apply(room, op, token, body, now, seen);
      } catch (e) {
        error = e.message;
        return false;
      }
    }, { beat: body.hb ? token : null });
    if (!r) return { status: 503, body: { error: 'sala ocupada, reintenta' } };
    const out = viewFor(r.room, token, r.seen, now);
    if (error) out.error = error;
    return { status: 200, body: out };
  }
  return { status: 400, body: { error: 'op desconocida' } };
}

export async function load(store, code) {
  const raw = await store.get(keys(code).room);
  return raw ? JSON.parse(raw) : newRoom(code);
}

// Runs fn on the room under the room lock. Two Redis round trips in all:
// lock + read, then write + unlock (or just unlock when nothing changed).
// `beat`: token whose heartbeat this request is writing at the same time.
async function withRoom(store, code, now, fn, { wait = true, beat = null } = {}) {
  const k = keys(code);
  const lockId = Math.random().toString(36).slice(2);
  let got = null;
  for (let i = 0; i < (wait ? 120 : 1); i++) {
    const r = await store.lockLoad(k.lock, lockId, LOCK_MS, k.room, k.seen);
    if (r.got) {
      got = r;
      break;
    }
    await new Promise((res) => setTimeout(res, 15 + Math.random() * 25));
  }
  if (!got) return null;
  let unlocked = false;
  try {
    const room = got.raw ? JSON.parse(got.raw) : newRoom(code);
    const seen = got.seen;
    if (beat) seen[beat] = String(now);
    let changed = fn(room, seen);
    if (room.status === 'playing') changed = (await processTimeouts(room, now, seen)) || changed;
    if (changed) {
      room.version++;
      const records = recordEntries(room, now);
      await store.saveUnlock([
        [k.room, JSON.stringify(room), ROOM_TTL],
        [k.meta, `${room.version}:${room.deadline || 0}`, ROOM_TTL],
        ...records,
      ], k.lock);
      unlocked = true;
    }
    return { room, seen };
  } finally {
    if (!unlocked) await store.del(k.lock);
  }
}

// The record of the game in the room, to save with the room: the hands
// closed since the last save (they leave the room) and, with them, what the
// game is. Moves and hands are stamped with the time they were made.
function recordEntries(room, now) {
  const s = room.game;
  if (!s) return [];
  if (!room.recordId) {
    // a game started before records existed: nothing to keep
    s.recs = [];
    return [];
  }
  for (const r of [...(s.recs || []), ...(s.rec ? [s.rec] : [])]) {
    if (r.t0 === null || r.t0 === undefined) r.t0 = now;
    for (const a of r.acts) if (a.t === undefined) a.t = now;
  }
  const done = s.recs || [];
  const ended = room.status === 'finished' && !room.recordSaved;
  const first = !room.recordList;
  if (!done.length && !ended && !first) return [];
  const out = done.map((r) => [recordKeys.hand(room.recordId, r.n), JSON.stringify(r), RECORD_TTL]);
  room.recordList = [...(room.recordList || []), ...done.map(handSummary)];
  s.recs = [];
  if (ended) room.recordSaved = true;
  out.push([recordKeys.game(room.recordId), JSON.stringify(recordMeta(room, now)), RECORD_TTL]);
  return out;
}

function recordMeta(room, now) {
  const s = room.game;
  return {
    id: room.recordId,
    room: room.code,
    mode: room.mode || 'classic',
    practice: isBotRoom(room.code),
    started: room.recordStarted,
    ended: room.status === 'finished' ? now : null,
    hands: room.recordList,
    rules: {
      timing: timingId(room.timing),
      wall: wallId(room.wall),
      tiles: tilesId(room.tiles),
      blood: bloodId(room.blood),
      cheats: cheatsId(room.cheats),
      config: s.config,
    },
    // never the tokens
    players: room.seats.map((p) => ({
      name: p.name,
      character: characterId(p.character),
      bot: !!p.bot,
      level: p.bot ? p.level || 'normal' : null,
      team: p.team || null,
    })),
    final: s.final,
  };
}

function apply(room, op, token, body, now, seen) {
  if (op === 'join') {
    const mine = room.status === 'playing' && room.seats.find((s) => s.token === token);
    if (mine) {
      // Rejoining after abandoning takes the seat back from the autopilot.
      if (!mine.abandoned) return false;
      mine.abandoned = false;
      delete room.clock.decisions[room.seats.indexOf(mine)];
      schedule(room, now, seen);
      return true;
    }
    if (room.status === 'finished') Object.assign(room, newRoom(room.code), { version: room.version });
    if (room.status === 'playing') throw new Error('Hay una partida en curso en esta sala');
    const name = cleanName(body.name);
    // the character they sit at the table as (several players may share one)
    const character = characterId(body.character);
    const mode = body.mode === 'teams' ? 'teams' : 'classic';
    if (isBotRoom(room.code)) {
      // Test mode, starts right away. Teams: the player and Bot 1 against two bots.
      room.mode = mode;
      room.timing = timingId(body.timing);
      room.wall = wallId(body.wall);
      room.tiles = tilesId(body.tiles);
      room.blood = bloodId(body.blood);
      room.cheats = cheatsId(body.cheats);
      if (room.cheats === 'garito') {
        room.wall = 'normal';
        room.tiles = 'normal';
      }
      const bots = [1, 2, 3].map((n) => newBot(n, body.levels));
      room.queue = [{ token, name, character }, ...bots];
      if (mode === 'teams') room.queue.forEach((q, i) => { q.team = i < 2 ? 'N' : 'S'; });
      startGame(room, now, seen);
      return true;
    }
    if (room.queue.length === 0) {
      // whoever opens the room sets its mode and its time
      room.mode = mode;
      room.timing = timingId(body.timing);
      room.wall = wallId(body.wall);
      room.tiles = tilesId(body.tiles);
      room.blood = bloodId(body.blood);
    } else if (room.mode !== mode) {
      throw new Error(`La sala "${room.code}" es de modo ${MODE_NAME[room.mode]}: elige ese modo o usa otra sala`);
    }
    const existing = room.queue.find((q) => q.token === token);
    if (existing) Object.assign(existing, { name, character });
    else {
      if (room.queue.length >= 4) throw new Error('La sala está llena (4/4)');
      room.queue.push(mode === 'teams' ? { token, name, character, team: null, ready: false } : { token, name, character });
    }
    // Classic (ranked) rooms start as soon as four players are in.
    if (mode === 'classic' && room.queue.length === 4) startGame(room, now, seen);
    return true;
  }
  if (op === 'team' || op === 'ready' || op === 'start') {
    if (room.status !== 'lobby') return false;
    if (room.mode !== 'teams') throw new Error('Esta sala no es de modo por equipos');
    const me = room.queue.find((q) => q.token === token);
    if (!me) throw new Error('No estás en esta sala');
    if (op === 'team') {
      const team = body.team === 'N' || body.team === 'S' ? body.team : null;
      if (team && room.queue.filter((q) => q !== me && q.team === team).length >= 2) {
        throw new Error('Ese equipo ya está completo');
      }
      me.team = team;
      me.ready = false;
      // a duelist who changes team is no longer the old team's duelist
      delete me.duelist;
      return true;
    }
    if (op === 'ready') {
      if (!me.team) throw new Error('Elige un equipo primero');
      me.ready = !!body.ready;
      return true;
    }
    if (room.queue[0] !== me) throw new Error('Solo el host puede comenzar la partida');
    const n = room.queue.filter((q) => q.team === 'N').length;
    if (room.queue.length !== 4 || n !== 2) throw new Error('Hacen falta 2 jugadores en cada equipo');
    if (!room.queue.every((q) => q.ready)) throw new Error('Todos tienen que estar listos');
    startGame(room, now, seen);
    return true;
  }
  if (op === 'duelist') {
    // Blood duel by teams: a player asks to be the one who bleeds for their
    // team. Whoever was the duelist stops being it, and both lose "ready".
    if (room.status !== 'lobby') return false;
    if (room.mode !== 'teams') throw new Error('Esta sala no es de modo por equipos');
    if (bloodId(room.blood) === 'none') throw new Error('La sala no juega con sangre');
    const me = room.queue.find((q) => q.token === token);
    if (!me) throw new Error('No estás en esta sala');
    if (!me.team) throw new Error('Elige un equipo primero');
    const before = lobbyDuelist(room.queue, me.team);
    if (before === me) return false;
    for (const q of room.queue) if (q.team === me.team) delete q.duelist;
    me.duelist = true;
    me.ready = false;
    if (before) before.ready = false;
    return true;
  }
  if (op === 'character') {
    // Changing character in the waiting room.
    if (room.status !== 'lobby') throw new Error('La partida ya empezó');
    const me = room.queue.find((q) => q.token === token);
    if (!me) throw new Error('No estás en esta sala');
    if (!isCharacter(body.character)) throw new Error('Personaje desconocido');
    if (me.character === body.character) return false;
    me.character = body.character;
    return true;
  }
  if (op === 'timing') {
    // The host picks the time per action before the game starts. By teams it
    // takes everyone's "ready" away, as changing team does.
    if (room.status !== 'lobby') return false;
    if (!room.queue.length || room.queue[0].token !== token) throw new Error('Solo el anfitrión puede cambiar el tiempo');
    if (!Object.hasOwn(TIME_PRESETS, body.timing)) throw new Error('Tiempo desconocido');
    if (room.timing === body.timing) return false;
    room.timing = body.timing;
    for (const q of room.queue) if ('ready' in q) q.ready = false;
    return true;
  }
  if (op === 'wall') {
    // The host picks the wall before the game starts, as with the time.
    if (room.status !== 'lobby') return false;
    if (!room.queue.length || room.queue[0].token !== token) throw new Error('Solo el anfitrión puede cambiar el muro');
    if (!WALLS.includes(body.wall)) throw new Error('Muro desconocido');
    if (wallId(room.wall) === body.wall) return false;
    room.wall = body.wall;
    for (const q of room.queue) if ('ready' in q) q.ready = false;
    return true;
  }
  if (op === 'tiles') {
    // The host picks the tiles before the game starts, as with the wall.
    if (room.status !== 'lobby') return false;
    if (!room.queue.length || room.queue[0].token !== token) throw new Error('Solo el anfitrión puede cambiar las fichas');
    if (!TILE_SETS.includes(body.tiles)) throw new Error('Fichas desconocidas');
    if (tilesId(room.tiles) === body.tiles) return false;
    room.tiles = body.tiles;
    for (const q of room.queue) if ('ready' in q) q.ready = false;
    return true;
  }
  if (op === 'blood') {
    // The host picks the blood duel before the game starts, as with the tiles.
    if (room.status !== 'lobby') return false;
    if (!room.queue.length || room.queue[0].token !== token) throw new Error('Solo el anfitrión puede cambiar la sangre');
    if (!BLOOD_MODES.includes(body.blood)) throw new Error('Modo de sangre desconocido');
    if (bloodId(room.blood) === body.blood) return false;
    room.blood = body.blood;
    for (const q of room.queue) if ('ready' in q) q.ready = false;
    return true;
  }
  if (op === 'fill') {
    // The host starts now and bots take the empty seats. By teams, anyone
    // without a team joins the one with room; the bots fill what is left.
    if (room.status !== 'lobby') return false;
    if (room.queue[0] && room.queue[0].token !== token) throw new Error('Solo el anfitrión puede empezar la partida');
    if (!room.queue.length) throw new Error('No estás en esta sala');
    const bots = [];
    for (let n = 1; room.queue.length + bots.length < 4; n++) {
      if (!room.queue.some((q) => q.name === `Bot ${n}`)) bots.push(newBot(n, body.levels));
    }
    room.queue.push(...bots);
    if (room.mode === 'teams') {
      const count = (t) => room.queue.filter((q) => q.team === t).length;
      // the humans first, then the bots
      for (const q of [...room.queue.filter((x) => !x.bot), ...bots]) {
        if (!q.team) q.team = count('N') <= count('S') ? 'N' : 'S';
      }
    }
    startGame(room, now, seen);
    return true;
  }
  if (op === 'request') {
    // Instructions for the teammate: discard one of their tiles (a hint,
    // not enforced) and/or "no riichi" for the rest of the hand (a bot obeys,
    // a person sees a notice). { tile } and { noRiichi } can come apart.
    if (room.status !== 'playing') return false;
    const seat = room.seats.findIndex((x) => x.token === token);
    const mate = partnerOf(room, seat);
    if (seat < 0 || mate < 0) throw new Error('No tienes compañero en esta partida');
    if (typeof body.noRiichi === 'boolean') {
      room.noRiichi = room.noRiichi || {};
      if (body.noRiichi) room.noRiichi[seat] = true;
      else delete room.noRiichi[seat];
      if (!('tile' in body)) return true;
    }
    room.requests = room.requests || {};
    const tile = Number.isInteger(body.tile) ? body.tile : null;
    if (tile === null) delete room.requests[seat];
    else {
      if (!room.game.k.hands[mate].includes(tile)) throw new Error('Esa ficha ya no está en la mano de tu compañero');
      room.requests[seat] = { tile };
    }
    return true;
  }
  if (op === 'leave') {
    if (room.status !== 'lobby') return false;
    const before = room.queue.length;
    room.queue = room.queue.filter((q) => q.token !== token);
    return room.queue.length !== before;
  }
  if (op === 'abandon') {
    if (room.status !== 'playing') return false;
    const seat = room.seats.findIndex((s) => s.token === token);
    if (seat < 0 || room.seats[seat].abandoned) return false;
    room.seats[seat].abandoned = true;
    // Nobody left to play for: free the room instead of letting bots/autopilot run on.
    if (room.seats.every((s) => s.bot || s.abandoned)) {
      Object.assign(room, newRoom(room.code), { version: room.version });
      return true;
    }
    delete room.clock.decisions[seat];
    schedule(room, now, seen);
    return true;
  }
  // act
  if (room.status !== 'playing') throw new Error('No hay partida en curso');
  const seat = room.seats.findIndex((s) => s.token === token);
  if (seat < 0) throw new Error('No estás en esta partida');
  const g = new Game(room.game);
  g.time = now;
  const dec = room.clock.decisions[seat];
  const clk = clockOf(room);
  if (clk && dec && !dec.auto && g.s.phase !== 'result') {
    const over = now - dec.start - clk.turnMs - TIMING.graceMs;
    if (over > 0) room.clock.bank[seat] = Math.max(0, room.clock.bank[seat] - over);
  }
  g.act(seat, body.action || {});
  afterChange(room, g, now);
  schedule(room, now, seen);
  return true;
}

const shuffled = (list) => {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// Teammates sit next to each other: one team takes seats 0-1, the other 2-3.
function startGame(room, now, seen) {
  const players = room.mode === 'teams'
    ? shuffled(['N', 'S']).flatMap((t) => shuffled(room.queue.filter((q) => q.team === t))).map(({ ready, ...p }) => p)
    : shuffled(room.queue).map(({ team, ready, ...p }) => p);
  // the bots sit as characters nobody at the table picked
  const cast = fillCharacters(players.map((p) => (p.bot ? null : characterId(p.character))), shuffled(CHARACTERS.map((c) => c.id)));
  players.forEach((p, i) => { p.character = cast[i]; });
  const blood = bloodId(room.blood);
  const duelists = blood !== 'none' && room.mode === 'teams' ? duelistsOf(players, room.queue) : null;
  players.forEach((p, i) => {
    if (duelists) p.duelist = duelists.includes(i);
    else delete p.duelist; // asked for in the waiting room, but no blood
  });
  room.seats = players;
  room.requests = {};
  room.noRiichi = {};
  room.queue = [];
  room.status = 'playing';
  room.game = Game.create(players.map((p) => p.name), {
    wall: wallId(room.wall),
    washizu: tilesId(room.tiles) === 'washizu',
    blood: blood === 'none' ? null : blood,
    duelists,
    cheats: isBotRoom(room.code) && cheatsId(room.cheats) === 'garito',
  }).s;
  room.clock = { bank: [0, 0, 0, 0], decisions: {}, kyokuKey: null };
  room.recordId = newRecordId();
  room.recordStarted = now;
  room.recordList = null;
  room.recordSaved = false;
  afterChange(room, new Game(room.game), now);
  schedule(room, now, seen);
}

// Blood duel by teams: one duelist per team (seats 0-1 and 2-3), the other
// one is the support. The duelist is whoever asked for it in the waiting
// room (op 'duelist'); otherwise the team's person who came into the room
// first. A team of bots sends its first bot.
const duelistOrder = (p, queue) => (p.duelist ? -100 : 0) + (p.bot ? 100 : 0) + Math.max(0, queue.findIndex((q) => q.token === p.token));
function duelistsOf(players, queue) {
  const order = (p) => duelistOrder(p, queue);
  return [[0, 1], [2, 3]].map((pair) => pair.reduce((a, b) => (order(players[b]) < order(players[a]) ? b : a)));
}

// The team's duelist as things stand in the waiting room (null: nobody in it).
function lobbyDuelist(queue, team) {
  const members = queue.filter((q) => q.team === team);
  return members.reduce((a, b) => (!a || duelistOrder(b, queue) < duelistOrder(a, queue) ? b : a), null);
}

function afterChange(room, g, now) {
  const s = g.s;
  const key = `${s.round}-${s.kyokuNum}-${s.honba}`;
  if (room.clock.kyokuKey !== key && s.phase !== 'result') {
    room.clock.kyokuKey = key;
    room.clock.bank = [0, 0, 0, 0].map(() => (clockOf(room) ? clockOf(room).bankMs : 0));
    room.clock.introUntil = now + TIMING.introMs; // nobody's clock runs during the deal animation
    room.requests = {}; // tile ids are reused every hand
    room.noRiichi = {}; // "no riichi" is for one hand
  }
  // a dramatic riichi just declared (shared/drama.js: by the player in last
  // place, or by anybody in all last): nobody's clock runs (bots included)
  // while its cinematic plays
  const riichi = s.events.findLast((e) => e.type === 'riichi');
  if (riichi && riichi.id > (room.clock.cinemaSeq || 0)) {
    room.clock.cinemaSeq = riichi.id;
    const drama = riichiDrama({
      seat: riichi.seat,
      scores: s.players.map((p) => p.score),
      paid: !!s.k.riichi[riichi.seat],
      round: s.round,
      kyokuNum: s.kyokuNum,
      rounds: s.config.rounds,
      dead: (s.blood && s.blood.dead) || [],
    });
    if (drama) {
      room.clock.cinemaUntil = now + TIMING.cinemaMs;
      room.clock.cinemaTotal = TIMING.cinemaMs;
    }
  }
  // a blood duel: the cc each one had lost before the hand's payment; when
  // it draws a player's blood (not a bot's), the result waits for its
  // cinematic
  if (s.blood) {
    const lost = [0, 1, 2, 3].map((x) => g.bloodLost(x));
    if (s.phase !== 'result') room.clock.bloodLost = lost;
    else if (room.clock.bloodKey !== key) {
      room.clock.bloodKey = key;
      if (bled(room.clock.bloodLost, lost).some((x) => !room.seats[x].bot)) {
        room.clock.cinemaUntil = Math.max(room.clock.cinemaUntil || 0, now + TIMING.bloodCinemaMs);
        room.clock.cinemaTotal = TIMING.bloodCinemaMs;
      }
    }
  }
  if (s.phase === 'end') {
    room.status = 'finished';
    room.clock.decisions = {};
    room.deadline = null;
  }
}

export function partnerOf(room, seat) {
  if (seat < 0 || !room.seats[seat].team) return -1;
  return room.seats.findIndex((x, i) => i !== seat && x.team === room.seats[seat].team);
}

// A teammate's pending discard request, if the tile is still in this seat's hand.
function requestFor(room, seat) {
  const mate = partnerOf(room, seat);
  const r = mate >= 0 && room.requests && room.requests[mate];
  return r && room.game.k.hands[seat].includes(r.tile) ? r.tile : null;
}

// Whether this seat's teammate asked it not to declare riichi this hand.
function noRiichiFor(room, seat) {
  const mate = partnerOf(room, seat);
  return mate >= 0 && !!(room.noRiichi && room.noRiichi[mate]);
}

// Bot n plays at the level the player chose for it: levels[n - 1].
function newBot(n, levels) {
  const level = Array.isArray(levels) && LEVELS.includes(levels[n - 1]) ? levels[n - 1] : 'normal';
  return { token: `bot-${n}`, name: `Bot ${n}`, bot: true, level };
}

// Rooms named "bots-…" are single-player test rooms filled with bots.
export const isBotRoom = (code) => code.startsWith('bots-');

const isOffline = (room, seat, seen, now) =>
  !room.seats[seat].bot
  && (room.seats[seat].abandoned || now - Number(seen[room.seats[seat].token] || 0) > TIMING.offlineAfterMs);

function schedule(room, now, seen) {
  if (room.status !== 'playing') return;
  const g = new Game(room.game);
  const key = `${g.s.phase}:${g.s.seq}`;
  const old = room.clock.decisions;
  const next = {};
  // Decisions taken during the deal animation or a riichi's cinematic
  // start counting when it ends.
  const t0 = Math.max(now, room.clock.introUntil || 0, room.clock.cinemaUntil || 0);
  for (const seat of g.pendingSeats()) {
    if (old[seat] && old[seat].key === key) {
      next[seat] = old[seat];
      continue;
    }
    if (room.seats[seat].bot) {
      const delay = g.s.phase === 'result' ? 0 : TIMING.botMs;
      next[seat] = { key, start: t0, deadline: t0 + delay, auto: true, bot: true };
      continue;
    }
    const offline = isOffline(room, seat, seen, now);
    let deadline;
    let auto = false;
    if (g.s.phase === 'result') deadline = t0 + (offline ? TIMING.offlineMs : TIMING.resultMs);
    else if (g.isForced(seat)) {
      deadline = t0 + TIMING.autoMs;
      auto = true;
    } else if (offline) deadline = t0 + TIMING.offlineMs;
    else if (!clockOf(room)) deadline = null; // no time limit: it waits for the player
    else deadline = t0 + clockOf(room).turnMs + TIMING.graceMs + room.clock.bank[seat];
    next[seat] = { key, start: t0, deadline, auto };
  }
  room.clock.decisions = next;
  const dls = Object.values(next).map((d) => d.deadline).filter((d) => d !== null);
  room.deadline = dls.length ? Math.min(...dls) : null;
}

export async function processTimeouts(room, now, seen) {
  let changed = false;
  for (let guard = 0; guard < 200 && room.status === 'playing'; guard++) {
    schedule(room, now, seen);
    const due = Object.entries(room.clock.decisions).filter(([, d]) => d.deadline !== null && d.deadline <= now);
    if (!due.length) break;
    const g = new Game(room.game);
    const [seatStr, d] = due[0];
    const seat = Number(seatStr);
    // the move is made when its time ran out (the record keeps that)
    g.time = Math.min(now, d.deadline);
    if (d.bot) {
      // modo garito: a bot that noticed a trick accuses when it is its
      // turn to decide (never its teammate); else it may play one of its
      // own before it acts
      const seen = g.dueAccusation(seat);
      const target = seen !== null && seen !== partnerOf(room, seat) ? seen : null;
      const trick = target === null ? botCheat(g, seat) : null;
      if (target !== null) g.act(seat, { type: 'accuse', target });
      else if (trick) g.act(seat, trick);
      else g.act(seat, await botAction(g, seat, requestFor(room, seat), room.seats[seat].level, noRiichiFor(room, seat)));
    } else {
      if (!d.auto && g.s.phase !== 'result') room.clock.bank[seat] = 0;
      g.defaultAction(seat);
    }
    afterChange(room, g, now);
    changed = true;
  }
  return changed;
}

function viewFor(room, token, seen, now) {
  const base = { version: room.version, now, room: room.code, status: room.status, mode: room.mode || 'classic' };
  // a finished game: its record, to watch it again (#67; never while it is played)
  if (room.status === 'finished' && room.recordId) base.record = room.recordId;
  if (room.status === 'lobby') {
    return {
      ...base,
      queue: room.queue.map((q, i) => ({
        name: q.name,
        character: q.bot ? null : characterId(q.character),
        team: q.team,
        ready: !!q.ready,
        host: i === 0,
        you: q.token === token,
        // blood duel by teams: who will bleed for each team
        duelist: room.mode === 'teams' && bloodId(room.blood) !== 'none' && !!q.team && lobbyDuelist(room.queue, q.team) === q,
      })),
      timing: timingId(room.timing),
      wall: wallId(room.wall),
      tiles: tilesId(room.tiles),
      blood: bloodId(room.blood),
      inQueue: room.queue.some((q) => q.token === token),
    };
  }
  const seat = room.seats.findIndex((s) => s.token === token);
  // somebody else's game: they may watch it, late (#67, op 'watch')
  if (seat < 0) return { ...base, spectator: true, names: room.seats.map((s) => s.name), watchDelay: room.recordId ? SPECTATOR_DELAY : null };
  if (room.seats[seat].abandoned) return { ...base, abandoned: true };
  const g = new Game(room.game);
  const view = g.view(seat);
  view.players.forEach((p, i) => {
    p.online = !isOffline(room, i, seen, now) || room.seats[i].token === token;
    p.bot = !!room.seats[i].bot;
    if (p.bot) p.level = room.seats[i].level || 'normal';
    p.abandoned = !!room.seats[i].abandoned;
    p.team = room.seats[i].team || null;
    p.character = characterId(room.seats[i].character);
  });
  const mate = partnerOf(room, seat);
  if (mate >= 0) {
    const mine = room.requests && room.requests[seat];
    view.partner = {
      seat: mate,
      ...g.handOf(mate),
      // what I asked my teammate to discard / what my teammate asks of me
      myRequest: mine && room.game.k.hands[mate].includes(mine.tile) ? mine.tile : null,
      // I told my teammate not to riichi this hand
      myNoRiichi: !!(room.noRiichi && room.noRiichi[seat]),
    };
    view.partnerRequest = requestFor(room, seat);
    // my teammate tells me not to riichi
    view.partnerNoRiichi = noRiichiFor(room, seat);
  }
  const dec = room.clock && room.clock.decisions[seat];
  const clk = clockOf(room);
  view.timing = timingId(room.timing);
  view.wallMode = wallId(room.wall);
  view.tiles = tilesId(room.tiles);
  view.bloodMode = bloodId(room.blood);
  view.cheatsMode = cheatsId(room.cheats);
  view.clock = dec
    ? {
      // The grace period is hidden from the displayed countdown; no limit: null
      deadline: dec.deadline === null ? null : dec.auto || room.game.phase === 'result' ? dec.deadline : dec.deadline - TIMING.graceMs,
      start: dec.start,
      turnMs: clk ? clk.turnMs : null,
      bank: room.clock.bank[seat],
      auto: dec.auto,
    }
    : null;
  const introLeft = (room.clock && room.clock.introUntil || 0) - now;
  view.intro = introLeft > 0 ? { left: introLeft, total: TIMING.introMs } : null;
  const cinemaLeft = (room.clock && room.clock.cinemaUntil || 0) - now;
  view.cinema = cinemaLeft > 0 ? { left: cinemaLeft, total: room.clock.cinemaTotal || TIMING.cinemaMs } : null;
  return { ...base, game: view };
}
