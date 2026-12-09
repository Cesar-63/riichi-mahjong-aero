// Which riichi get the cinematic (#108, #110): only the dramatic ones. The
// player in last place declares it, or anybody does in all last (the last
// hand of the game: the last of its last round, its repeats too, and every
// hand of an extension, where any of them can end it). Plain data, shared
// by the server (it stops the clocks) and the 3D table (it plays it), so
// both always agree.

// the last hand of the game? rounds: 1 East only, 2 East and South
export function isAllLast({ round, kyokuNum, rounds = 1 }) {
  return round >= rounds || (round === rounds - 1 && kyokuNum === 3);
}

// the seat in last place, as the game ranks: points, then the seat order
// (the first seats rank higher on a tie); the dead of a blood duel go last
export function lastPlace(scores, dead = []) {
  const out = (x) => (dead.includes(x) ? 1 : 0);
  return [0, 1, 2, 3].sort((a, b) => out(a) - out(b) || scores[b] - scores[a] || a - b)[3];
}

// Why this riichi gets the cinematic: 'all-last', 'last' (its player was
// last when declaring it) or null (it does not). scores: everybody's points
// now; paid: the declarer's 1000 points are already on the table (the
// riichi went through), so they count back.
export function riichiDrama({ seat, scores, paid = false, round, kyokuNum, rounds = 1, dead = [] }) {
  if (isAllLast({ round, kyokuNum, rounds })) return 'all-last';
  const before = scores.slice();
  if (paid) before[seat] += 1000;
  return lastPlace(before, dead) === seat ? 'last' : null;
}

// The same from a view of the table (the client's, or the lab's)
export function riichiDramaInView(v, seat) {
  return riichiDrama({
    seat,
    scores: v.players.map((p) => p.score),
    paid: !!v.players[seat].riichi,
    round: v.round,
    kyokuNum: v.kyokuNum,
    rounds: (v.config && v.config.rounds) || 1,
    dead: (v.blood && v.blood.dead) || [],
  });
}

// The grapple (#136, cinema.js): a win by ron of a wrestler, who throws
// whoever dealt in on the floor before the hand is shown. result: the
// hand's result; characterOf(seat): who sits there; grapplers: the
// characters that do it. The winning seat, or null.
export function grappleRon(result, characterOf, grapplers) {
  if (!result || result.type !== 'agari') return null;
  const w = result.wins.find((x) => !x.tsumo && x.from !== undefined && x.from !== x.seat && grapplers.includes(characterOf(x.seat)));
  return w ? w.seat : null;
}
