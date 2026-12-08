// The instruments of the automatic table (venue 'auto'), as modern
// Japanese automatic tables have them; automatic.js draws them and
// table3d.js moves the tiles and the dice. Nothing here needs three.js, so
// it can be tested in Node.
//
//  - the centre console: a compass with the seat winds (東南西北, each
//    facing the player who has it), the dealer's lamp (親), the first
//    dealer's mark (起家), every player's score facing them, the round,
//    the honba counters and the riichi deposits (供託);
//  - the dice, under a clear dome in the middle of the console: the dealer
//    presses the dice button at their seat and they hop and spin in there,
//    then stay showing the roll for the whole hand;
//  - the opening round the console: when the next hand starts, the
//    console rises and the tiles of the hand that ended are pushed into
//    the opening, down into the machine.

export const WINDS = ['東', '南', '西', '北'];

// World units: the console is a square (half its side) standing this
// high on the table's top, with the dome in its middle; it rises this much
// to open the round opening (radius) the tiles go down through.
export const PANEL = { half: 2.15, height: 0.14, dome: 0.72, opening: 2.4, lift: 0.9 };

// What the console shows. Sides in my frame: 0 is mine, 1 the player at
// my right, and so on. The first dealer (起家) is seat 0: the deal goes
// round from there (engine/game.js dealer()).
export function panelState(v) {
  const sides = [0, 1, 2, 3].map((rel) => {
    const abs = (v.seat + rel) % 4;
    const p = v.players[abs];
    return {
      rel,
      wind: WINDS[(abs - v.dealer + 4) % 4],
      score: p.score,
      dealer: abs === v.dealer,
      first: abs === 0,
    };
  });
  const state = {
    sides,
    round: `${WINDS[v.round % 4]}${v.kyokuNum + 1}局`,
    honba: v.honba || 0,
    deposits: v.kyoutaku || 0,
  };
  state.key = JSON.stringify(state);
  return state;
}

// The dice in the dome while they roll: u from 0 (the button pressed) to 1
// (still, showing the roll). Each die hops ever lower and drifts round the
// dome, back to where it lies at the end. seed (0..1) makes every roll a
// little different. dx, dz, dy: offsets from where it ends (world units);
// spin: turns still to go about its tumbling axis.
export function domeHop(u, seed = 0.5, { reach = 0.2, hop = 0.3, turns = 5 } = {}) {
  const k = Math.min(1, Math.max(0, u));
  const left = 1 - k;
  const a = seed * Math.PI * 2 + k * 9;
  return {
    dx: Math.cos(a) * reach * left,
    dz: Math.sin(a) * reach * left,
    dy: Math.abs(Math.sin(k * Math.PI * 6)) * hop * left ** 1.5,
    spin: left ** 2 * turns,
  };
}

// A tile of the hand that ended on its way into the opening, u from 0
// (where it lay) to 1 (gone down into the machine). It lies down flat
// (flat: 0 to 1), slides to the opening, over anything in its way if it
// starts far out (hop: how high), and drops through. Returns where it is
// (x, y, z; y is the height of its centre over the top, thick: the
// tile's thickness), how far it has lain down, and gone once it is out of
// sight.
export function sweepPose(x0, y0, z0, u, { thick = 0.74, hop = 1.7 } = {}) {
  const k = Math.min(1, Math.max(0, u));
  const r0 = Math.hypot(x0, z0) || 1;
  const toward = PANEL.opening - 0.55; // where it tips over the edge
  const slide = Math.min(1, k / 0.8);
  const r = r0 + (Math.min(r0, toward) - r0) * slide * slide;
  const y = thick / 2 + (y0 - thick / 2) * Math.max(0, 1 - k / 0.25)
    + (r0 > 6 ? hop * Math.sin(Math.PI * slide) : 0);
  const drop = Math.max(0, (k - 0.8) / 0.2);
  return {
    x: (x0 / r0) * r,
    z: (z0 / r0) * r,
    y: y - drop * drop * 2.4,
    flat: Math.min(1, k / 0.25),
    gone: k >= 1,
  };
}
