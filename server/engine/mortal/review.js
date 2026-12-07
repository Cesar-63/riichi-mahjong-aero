// Mortal's opinion of a recorded hand (#67), for the replay's commentary:
// at every decision one seat had, the move Mortal prefers and how much
// each legal move loses against it (the difference of Mortal's values for
// them). Mortal is AGPL (see mortal/README.md), so this stays in this
// folder; the rest of the commentary (analysis.js) works without it.
import { mjaiView, mjaiType } from '../mjai.js';
import { encode } from './encoder.js';
import { qValues } from './mortal-bot.js';

const RED_INDEX = { '5mr': 34, '5pr': 35, '5sr': 36 };
const discardIndex = (pai) => RED_INDEX[pai] ?? mjaiType(pai);

// Mortal's action index -> a plain description the commentary can word:
// { kind: 'discard', pai } | { kind: 'riichi' | 'chi' | 'pon' | 'kan' |
// 'hora' | 'ryukyoku' | 'pass', side? }
export function describeAction(a) {
  if (a < 34) return { kind: 'discard', pai: mjaiName(a) };
  if (a <= 36) return { kind: 'discard', pai: ['5mr', '5pr', '5sr'][a - 34] };
  if (a === 37) return { kind: 'riichi' };
  if (a <= 40) return { kind: 'chi', side: ['low', 'mid', 'high'][a - 38] };
  return { kind: ['pon', 'kan', 'hora', 'ryukyoku', 'pass'][a - 41] };
}

function mjaiName(t) {
  if (t >= 27) return ['E', 'S', 'W', 'N', 'P', 'F', 'C'][t - 27];
  return `${(t % 9) + 1}${'mps'[Math.floor(t / 9)]}`;
}

// What the seat did at the decision taken after event i - 1: the index
// of Mortal's action, or null when it cannot be told.
export function actualAction(log, i, seat) {
  const last = log[i - 1];
  const own = last.actor === seat && ['tsumo', 'reach', 'chi', 'pon'].includes(last.type);
  for (let j = i; j < log.length; j++) {
    const e = log[j];
    if (e.type === 'end_kyoku') return own ? null : 45;
    if (e.actor !== seat) {
      // somebody else moved on: the window closed without this seat
      if (!own && ['tsumo', 'dahai', 'chi', 'pon', 'daiminkan'].includes(e.type)) return 45;
      continue;
    }
    switch (e.type) {
      case 'tsumo': return own ? null : 45; // its next draw: it let the tile go
      case 'dahai': return discardIndex(e.pai);
      case 'reach': return 37;
      case 'ankan': case 'kakan': case 'daiminkan': return 42;
      case 'pon': return 41;
      case 'hora': return 43;
      case 'ryukyoku': return 44;
      case 'chi': {
        const t = mjaiType(e.pai);
        const low = Math.min(...e.consumed.map(mjaiType));
        return low > t ? 38 : low < t - 1 ? 40 : 39;
      }
      default: return null;
    }
  }
  return own ? null : 45;
}

// The decisions of one seat in a hand's mjai log, each with Mortal's view:
// [{ at, actual, best, loss, options: [{ action, loss }] }]
//   at      - how many events had happened when the seat decided
//   actual  - what it did; best - what Mortal prefers (action indices)
//   loss    - how much the move made loses against the best (0: the same)
//   options - the legal moves, best first (at most `top`)
export async function reviewHand(log, seat, { top = 5 } = {}) {
  const out = [];
  for (let i = 1; i < log.length; i++) {
    const last = log[i - 1];
    if (!['tsumo', 'dahai', 'kakan', 'reach', 'chi', 'pon'].includes(last.type)) continue;
    if (['dahai', 'kakan'].includes(last.type) ? last.actor === seat : last.actor !== seat) continue;
    const enc = encode(mjaiView(log.slice(0, i), seat), seat);
    if (!enc) continue;
    const actual = actualAction(log, i, seat);
    if (actual === null || !enc.mask[actual]) continue;
    const q = await qValues(enc);
    const legal = [];
    for (let a = 0; a < 46; a++) if (enc.mask[a]) legal.push(a);
    if (legal.length < 2) continue;
    legal.sort((x, y) => q[y] - q[x]);
    const best = legal[0];
    const lossOf = (a) => Math.max(0, q[best] - q[a]);
    out.push({
      at: i,
      actual,
      best,
      loss: lossOf(actual),
      options: legal.slice(0, top).map((a) => ({ action: a, loss: lossOf(a) })),
    });
  }
  return out;
}
