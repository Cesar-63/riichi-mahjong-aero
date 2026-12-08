// Watching a room's game while it is played (#67): op 'watch'. The table
// is shown with the four hands open and the commentary, so it is always
// late: the spectator sees the game as it was SPECTATOR_DELAY_SECONDS ago
// (two minutes by default), played again from its record. A player seated
// at that table is refused, so the commentary never reaches them from
// their own browser.
import { replayHand } from './engine/replay.js';
import { analyzeMove } from './engine/analysis.js';
import { recordKeys } from './records.js';
import { tableView } from './replay.js';
import { characterId } from '../public/js/shared/characters.js';

const env = (typeof process !== 'undefined' && process.env) || {};
export const SPECTATOR_DELAY = Number(env.SPECTATOR_DELAY_SECONDS ?? 120) * 1000;
// how long the last result stays on screen before the spectator is sent to
// the replay of the finished game
const END_MS = 15000;

// (Tōzai: a seat is a pair, named as in the results; who played each move
// is not in the record)
const playersOf = (room) => room.seats.map((p) => ({
  name: p.pairName || p.name,
  bot: !!p.bot,
  level: p.level || 'normal',
  team: p.team || null,
  character: characterId(p.character),
}));

const rulesOf = (room) => ({ timing: room.timing, wall: room.wall, tiles: room.tiles, venue: room.venue, blood: room.blood, cheats: room.cheats });

// The hand being played at `cutoff`: the room's own, or one already saved.
async function handAt(room, store, cutoff) {
  const current = room.game && room.game.rec;
  if (current && current.t0 <= cutoff) return current;
  let n = current ? current.n - 1 : (room.recordList || []).length - 1;
  // a hand lasts minutes: going back two or three is plenty
  for (let tries = 0; n >= 0 && tries < 4; n--, tries++) {
    const raw = await store.get(recordKeys.hand(room.recordId, n));
    if (!raw) return null;
    const rec = JSON.parse(raw);
    if (rec.t0 <= cutoff) return rec;
  }
  return null;
}

export async function watchView(room, store, token, body, now, delay = SPECTATOR_DELAY) {
  const base = { now, room: room.code, status: room.status, mode: room.mode || 'classic' };
  if (room.status === 'lobby' || !room.seats) return { ...base, watch: { idle: true } };
  // (Tōzai: whoever waits on a bench plays at this table too)
  const mine = room.seats.find((p) => p.token === token) || room.seats.map((p) => p.relief).find((r) => r && r.token === token);
  if (mine && !mine.abandoned && room.status === 'playing') {
    return { ...base, error: 'Estás jugando en esta mesa: mientras juegas no puedes verla con las manos abiertas ni con comentarios.', watch: { refused: true } };
  }
  if (!room.recordId) return { ...base, watch: { unavailable: true } };
  const players = playersOf(room);
  const names = players.map((p) => p.name);
  const cutoff = now - delay;
  const rec = await handAt(room, store, cutoff);
  if (!rec) return { ...base, watch: { delay, names, startsIn: Math.max(0, (room.recordStarted || now) + delay - now) } };
  const seat = Number.isInteger(body.seat) && body.seat >= 0 && body.seat <= 3 ? body.seat : 0;
  let comment = null;
  let last = null;
  const { game, applied } = replayHand(rec, {
    until: cutoff,
    onMove(g, act, i, before) {
      comment = analyzeMove(before, act, g.s);
      last = act;
    },
  });
  // the game is over and the spectator has seen its end: off to the replay
  const lastT = rec.acts.length ? rec.acts[rec.acts.length - 1].t : rec.t0;
  const isLast = room.status === 'finished' && rec.n === (room.recordList || []).length - 1;
  if (isLast && game.s.phase === 'result' && cutoff > lastT + END_MS) {
    return { ...base, watch: { ended: true, record: room.recordId, names } };
  }
  const cursor = `${room.recordId}:${rec.n}:${applied}:${seat}`;
  if (body.since === cursor) return { ...base, same: true, watch: { cursor } };
  const view = tableView(game, seat, players, rulesOf(room));
  // the deal's animation, at the start of a hand
  const intoHand = cutoff - rec.t0;
  if (applied === 0 && intoHand < 8000) view.intro = { left: 8000 - intoHand, total: 8000 };
  view.handMs = intoHand;
  return {
    ...base,
    watch: {
      delay,
      cursor,
      seat,
      names,
      hand: rec.n,
      view,
      act: last ? { seat: last.seat, type: last.a.type } : null,
      comment,
    },
  };
}
