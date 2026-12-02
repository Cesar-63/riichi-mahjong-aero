// The back room's tricks (modo garito, #66): what each trick is, how many
// times a player may use it in a game and how hard its gesture is to miss.
// Shared by the server (engine/game.js applies them) and the client (the
// buttons and the gestures on the 3D table).
//
// - tsumikomi (積み込み) + loaded dice: while the tiles are shuffled you
//   stack your part of the wall and load the dice, so the deal of the next
//   hand brings you a dragon triplet that is dora as well (ドラ爆).
// - oruga (キャタピラ, the caterpillar): you push a tile of your hand into
//   one end of your part of the wall and the row moves along, like a
//   tank's track, until the tile you want comes out at the other end.
// - tsubame (燕返し, Tetsuya's swallow return): your whole hand changes
//   places with a row of your wall that you had made ready: tenpai.
//
// Every trick leaves a gesture on the table. Anybody may call "¡Te pillé!"
// on a player while the window of a trick of theirs is open (a number of
// discards after it): right, it is chombo for the cheat; wrong, the one who
// accused pays ACCUSE_FINE to the accused.

export const CHEATS = {
  tsumikomi: {
    name: 'Tsumikomi', jp: '積み込み', uses: 2,
    about: 'Armas tu tramo del muro y cargas los dados: en la próxima mano te repartes un trío de dragones que además es dora.',
    // discards the window stays open; how likely each rival is to notice
    // (with three rivals: about 45 %, 49 % and 73 % of the tricks caught)
    window: 4, spot: 0.18,
  },
  oruga: {
    name: 'La oruga', jp: 'キャタピラ', uses: 3,
    about: 'Metes una ficha de tu mano por un extremo de tu tramo del muro, la fila avanza y sacas la que quieres por el otro.',
    window: 4, spot: 0.2,
  },
  tsubame: {
    name: 'Tsubame-gaeshi', jp: '燕返し', uses: 1,
    about: 'Cambias la mano entera por una fila preparada de tu muro: quedas en tenpai.',
    window: 6, spot: 0.35,
  },
};
export const CHEAT_KINDS = Object.keys(CHEATS);

// what a wrong accusation costs (paid to the one accused)
export const ACCUSE_FINE = 2000;

// The seat whose part of the wall holds a physical wall slot (shared/tiles.js:
// slot s sits in stack s >> 1 counted clockwise from the break; stack c
// counts from seat 0's right end, 17 stacks per seat).
export const STACKS = 17;
export function slotSeat(breakStack, slot) {
  const c = (breakStack + (slot >> 1)) % (4 * STACKS);
  return (4 - Math.floor(c / STACKS)) % 4;
}
