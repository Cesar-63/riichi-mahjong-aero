// Saved games, watched again (#67): POST /api/replay. Only games already
// over are served, so nobody sees the commentary of a game still played.
//   { op: 'game', id }             what the game was and its hands
//   { op: 'hand', id, n, seat }    hand n played again, seen from a seat:
//                                  the table at each move, with its comment
//   { op: 'mortal', id, n, seat }  Mortal's opinion of that seat's decisions
//   { op: 'summary', id, n }       the hand's summary by a language model,
//                                  when one is configured (else null)
import { replayHand, handSummary } from './engine/replay.js';
import { analyzeMove } from './engine/analysis.js';
import { recordKeys, isRecordId, RECORD_TTL } from './records.js';
import { handFacts, summaryLines } from '../public/js/shared/commentary.js';

const env = (typeof process !== 'undefined' && process.env) || {};

// How long the replay's table rests after each kind of move (ms), as in
// the exhibition's scenes (scripts/exhibition/scenes.mjs)
export const INTRO_MS = 8500;
export const RESULT_MS = 11000;
const GAP = { discard: 900, riichi: 1800, pon: 1200, chi: 1200, minkan: 1300, ankan: 1300, kakan: 1300, pass: 600, cheat: 1500, accuse: 1500 };

// The table as a spectator sees it, from a seat: that seat's own view of
// the game, the four hands open (the broadcast view of the lab, #87) and
// no decision to make. players: what the room knows of each seat.
export function tableView(g, seat, players, rules = {}) {
  const v = JSON.parse(JSON.stringify(g.view(seat)));
  v.players.forEach((p, i) => {
    const x = players[i] || {};
    Object.assign(p, { online: true, bot: !!x.bot, abandoned: false, team: x.team || null, character: x.character || null });
    if (x.bot) p.level = x.level || 'normal';
  });
  v.options = null;
  v.cheats = null;
  v.clock = null;
  v.intro = null;
  v.cinema = null;
  v.timing = rules.timing || 'normal';
  v.wallMode = rules.wall || 'normal';
  v.tiles = rules.tiles || 'normal';
  v.venue = rules.venue === 'auto' ? 'auto' : 'salon';
  v.bloodMode = rules.blood || 'none';
  v.cheatsMode = rules.cheats || 'none';
  v.broadcast = { hands: [0, 1, 2, 3].map((i) => g.handOf(i)) };
  v.spectator = true;
  return v;
}

// A hand played again, step by step: [{ at, view, act, comment, mjai }]
//   at      - when the step reaches the table (ms from the deal)
//   act     - the move ({ seat, type }); none for the deal
//   comment - analysis.js's comment on the move (null: nothing to say)
//   mjai    - how many mjai events there are after the move
export function handSteps(rec, seat, players, rules) {
  const steps = [];
  let t = 0;
  replayHand(rec, {
    onStart(g) {
      const v = tableView(g, seat, players, rules);
      v.intro = { left: 8000, total: 8000 };
      v.handMs = 0;
      steps.push({ at: 0, view: v, act: null, comment: null, mjai: g.s.k.mjai.length });
      t = INTRO_MS;
    },
    onMove(g, act, i, before) {
      const comment = analyzeMove(before, act, g.s);
      // a pass that leaves the call window open changes nothing on the table
      if (act.a.type === 'pass' && g.s.phase === 'response' && !comment) return;
      // (the replay's own time since the deal: the automatic table's machine)
      const view = tableView(g, seat, players, rules);
      view.handMs = t;
      steps.push({ at: t, view, act: { seat: act.seat, type: act.a.type }, comment, mjai: g.s.k.mjai.length });
      t += g.s.phase === 'result' ? RESULT_MS : GAP[act.a.type] ?? 900;
    },
  });
  return { steps, length: t };
}

const seatOf = (x) => (Number.isInteger(x) && x >= 0 && x <= 3 ? x : 0);

async function finishedGame(store, id) {
  if (!isRecordId(id)) return null;
  const raw = await store.get(recordKeys.game(id));
  const meta = raw ? JSON.parse(raw) : null;
  return meta && meta.ended ? meta : null;
}

async function handRecord(store, meta, n) {
  if (!Number.isInteger(n) || n < 0 || n >= meta.hands.length) return null;
  const raw = await store.get(recordKeys.hand(meta.id, n));
  return raw ? JSON.parse(raw) : null;
}

// options (for the tests): fetch, mortal (a stand-in for review.js) and
// summary (the language model's settings, summaryConfig() by default)
export async function replayApi(body, store, { fetch: doFetch = globalThis.fetch, mortal = null, summary = summaryConfig() } = {}) {
  const op = body && body.op;
  const meta = await finishedGame(store, body && body.id);
  if (!meta) return { status: 404, body: { error: 'No hay una partida terminada con ese enlace' } };
  if (op === 'game') return { status: 200, body: { game: meta } };
  const n = Number(body.n);
  const rec = await handRecord(store, meta, n);
  if (!rec) return { status: 404, body: { error: 'No hay esa mano en la partida' } };
  const names = meta.players.map((p) => p.name);

  if (op === 'hand') {
    const seat = seatOf(body.seat);
    const { steps, length } = handSteps(rec, seat, meta.players, meta.rules);
    const facts = handFacts(steps, names, rec.result);
    return { status: 200, body: { n, seat, steps, length, mjai: rec.mjai, summary: summaryLines(facts), hand: handSummary(rec) } };
  }

  if (op === 'mortal') {
    const seat = seatOf(body.seat);
    const key = `${recordKeys.hand(meta.id, n)}:mortal:${seat}`;
    const cached = await store.get(key);
    if (cached) return { status: 200, body: { n, seat, decisions: JSON.parse(cached) } };
    // Mortal lives apart (AGPL, server/engine/mortal/): without it, no opinion
    let review = mortal;
    if (!review) {
      try {
        review = await import('./engine/mortal/review.js');
      } catch {
        return { status: 200, body: { n, seat, decisions: null, error: 'Mortal no está disponible' } };
      }
    }
    const raw = await review.reviewHand(rec.mjai, seat);
    const decisions = raw.map((d) => ({
      at: d.at,
      loss: d.loss,
      actual: review.describeAction(d.actual),
      best: review.describeAction(d.best),
      options: d.options.map((o) => ({ move: review.describeAction(o.action), loss: o.loss })),
    }));
    await store.setMany([[key, JSON.stringify(decisions), RECORD_TTL]]);
    return { status: 200, body: { n, seat, decisions } };
  }

  if (op === 'summary') {
    const conf = summary;
    if (!conf) return { status: 200, body: { n, text: null } };
    const key = `${recordKeys.hand(meta.id, n)}:summary`;
    const cached = await store.get(key);
    if (cached) return { status: 200, body: { n, text: cached } };
    const { steps } = handSteps(rec, 0, meta.players, meta.rules);
    const mortalBy = {};
    for (let s = 0; s < 4; s++) {
      const m = await store.get(`${recordKeys.hand(meta.id, n)}:mortal:${s}`);
      if (m) mortalBy[s] = JSON.parse(m);
    }
    const facts = handFacts(steps, names, rec.result, mortalBy);
    let text = null;
    try {
      text = await llmSummary(facts, conf, doFetch);
    } catch (e) {
      console.error('summary failed', e);
    }
    if (text) await store.setMany([[key, text, RECORD_TTL]]);
    return { status: 200, body: { n, text } };
  }
  return { status: 400, body: { error: 'op desconocida' } };
}

// The language model of the summaries (optional): any service that speaks
// the OpenAI chat API, DeepSeek by default. Without SUMMARY_API_KEY there is
// none, and the replay shows the written summary alone.
export function summaryConfig(e = env) {
  if (!e.SUMMARY_API_KEY) return null;
  return {
    key: e.SUMMARY_API_KEY,
    url: e.SUMMARY_API_URL || 'https://api.deepseek.com/chat/completions',
    model: e.SUMMARY_MODEL || 'deepseek-chat',
  };
}

// The model only words the facts already worked out: it is told not to
// work anything out, and it gets no hand, only the numbers.
export async function llmSummary(facts, conf, doFetch = globalThis.fetch) {
  const res = await doFetch(conf.url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${conf.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: conf.model,
      temperature: 0.7,
      max_tokens: 220,
      messages: [
        {
          role: 'system',
          content: 'Eres el gato negro del salón de mahjong y comentas una mano de riichi mahjong ya jugada. '
            + 'Escribe en español, en dos o tres frases cortas, con un poco de humor. '
            + 'Usa solo los datos que te doy: no calcules ni inventes puntos, fichas, yaku ni jugadas.',
        },
        { role: 'user', content: JSON.stringify(facts) },
      ],
    }),
  });
  if (!res.ok) throw new Error(`summary http ${res.status}`);
  const out = await res.json();
  const text = out && out.choices && out.choices[0] && out.choices[0].message && out.choices[0].message.content;
  return typeof text === 'string' && text.trim() ? text.trim().slice(0, 800) : null;
}
