// Plays a recorded hand again (#67). A hand's record (Game.openRecord) has
// the game's state before the deal, the random numbers the hand used and
// its moves; the engine, fed the same numbers, deals the same wall and
// plays the same moves to the same end. Nothing here depends on Mortal.
import { Game } from './game.js';

const clone = (x) => JSON.parse(JSON.stringify(x));

// rec: a hand's record. Options:
//   upto  - how many moves to play (all by default)
//   until - only the moves made at or before this time (ms)
//   onStart(game) - once the hand is dealt
//   onMove(game, act, i, before) - after each move; before is the state
//           just before it (a copy), for the comments on the decision
// The hand stops at its result: what follows (the acknowledgements, the
// coin) belongs to the next deal. Returns { game, applied }.
export function replayHand(rec, { upto = Infinity, until = Infinity, onMove = null, onStart = null } = {}) {
  let i = 0;
  const rng = () => {
    if (i >= rec.rng.length) throw new Error(`record of hand ${rec.n}: random numbers run out`);
    return rec.rng[i++];
  };
  const state = { ...clone(rec.start), k: null, result: null, next: null, events: [] };
  const game = new Game(state, rng, { record: false });
  game.startKyoku();
  if (onStart) onStart(game);
  let applied = 0;
  for (const act of rec.acts) {
    if (applied >= upto || (act.t !== undefined && act.t > until)) break;
    if (!['pick', 'turn', 'response'].includes(game.s.phase)) break;
    const before = onMove ? clone(game.s) : null;
    game.act(act.seat, act.a);
    applied++;
    if (onMove) onMove(game, act, applied - 1, before);
  }
  return { game, applied };
}

// what a hand was, for the list of hands
export function handSummary(rec) {
  const st = rec.start;
  const r = rec.result;
  return {
    n: rec.n,
    round: st.round,
    kyokuNum: st.kyokuNum,
    honba: st.honba,
    result: !r ? null : r.type === 'agari'
      ? { type: 'agari', wins: r.wins.map((w) => ({ seat: w.seat, from: w.from, tsumo: w.tsumo, points: w.points, label: w.label || null })) }
      : { type: 'draw', reason: r.reason, abortive: !!r.abortive },
  };
}
