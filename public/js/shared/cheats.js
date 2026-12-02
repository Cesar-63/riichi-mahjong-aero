// The back room's tricks (modo garito, #66): what each trick is, how many
// times a player may use it in a game and how hard its gesture is to miss.
// Shared by the server (engine/game.js applies them) and the client (the
// buttons and the gestures on the 3D table).
//
// - tsumikomi (積み込み) + loaded dice, before the hand and only as the
//   dealer (it throws the dice): the dealer stacks its part of the wall
//   while the tiles are shuffled and loads the dice so they break it; the
//   deal brings it a dragon triplet that is dora as well (ドラ爆).
// - tsubame (燕返し, Tetsuya's swallow return), before the hand: the
//   bottom row of a block of the wall in front of the cheat, made ready
//   while the wall was built, changes places with the whole hand: tenpai.
// - oruga (キャタピラ, the caterpillar), in the cheat's turn: a tile of
//   the hand goes into one end of its part of the wall and the row moves
//   along, like a tank's track, until the tile wanted comes out at the
//   other end.
//
// Every trick leaves a gesture on the table (three3d/gestures.js); secs:
// how long it lasts (the clock waits for the ones at the start of a hand).

export const CHEATS = {
  tsumikomi: {
    name: 'Tsumikomi', jp: '積み込み', uses: 2, when: 'prehand', secs: 1.4,
    about: 'Armas tu tramo del muro durante el revuelto y cargas los dados para que lo rompan: te repartes un trío de dragones que además es dora. Solo siendo oya.',
  },
  tsubame: {
    name: 'Tsubame-gaeshi', jp: '燕返し', uses: 1, when: 'prehand', secs: 3.4,
    about: 'Al armar el muro dejas una mano lista en la fila de abajo del bloque que tienes delante; después del reparto la cambias por tu mano entera: quedas en tenpai.',
  },
  oruga: {
    name: 'La oruga', jp: 'キャタピラ', uses: 3, when: 'turn', secs: 1.6,
    about: 'Metes una ficha de tu mano por un extremo de tu tramo del muro, la fila avanza y sacas la que quieres por el otro.',
  },
};
export const CHEAT_KINDS = Object.keys(CHEATS);

// The seat whose part of the wall holds a physical wall slot (shared/tiles.js:
// slot s sits in stack s >> 1 counted clockwise from the break; stack c
// counts from seat 0's right end, 17 stacks per seat).
export const STACKS = 17;
export function slotSeat(breakStack, slot) {
  const c = (breakStack + (slot >> 1)) % (4 * STACKS);
  return (4 - Math.floor(c / STACKS)) % 4;
}
