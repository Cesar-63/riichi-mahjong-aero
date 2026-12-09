// Saki cards (#137): the fan-made "Cartas Saki para Mahjong" by Anton00,
// KlorofinMaster and DramaTheurgist (Spanish by Acertrox and Caballo).
// Every player holds a few character cards, picks one face down at the
// start of each hand and plays the hand with that character's ability.
// Shared by the server (engine/saki.js applies the abilities) and the
// client (saki-ui.js shows the cards).
//
// The texts are the cards' own, from the Spanish version 1.0, lightly
// edited; `note` says how this parlour plays a point the card leaves open.
// The characters left out of the deck need things the engine does not have
// (they move the wall around, or are taken out for East-only games): see
// LEFT_OUT.

export const SAKI_CARDS = {
  aislinn: {
    name: 'Aislinn Wishart', school: 'Inglaterra',
    text: 'Cuando haces un descarte tedashi mientras todos los demás tienen la mano cerrada, tomas un turno extra. Cuando otro jugador abre su mano, debe apostar 2.000.',
    note: 'No hay turno extra después de que ella misma llama. El primer descarte del dealer cuenta como tedashi.',
  },
  koromo: {
    name: 'Amae Koromo', school: 'Ryuumonbuchi',
    text: 'La ficha haitei (la última del muro) siempre es tu ficha ganadora. Cuando otro jugador descarta tsumogiri fuera de riichi, se mueven 2 fichas del final del muro vivo al muro muerto.',
    note: 'En este salón el castigo por tsumogiri siempre mueve las 2 fichas (no se apuestan 500).',
  },
  hiroe: {
    name: 'Atago Hiroe', school: 'Himematsu',
    text: 'Mientras estás en damaten (tenpai cerrado sin riichi), no pagas cuando un rival gana por tsumo. Mientras estás en riichi, ignoras el furiten.',
  },
  choe: {
    name: 'Choe Myeonghwa', school: 'Rinkai',
    text: 'Los demás no pueden ganar si tienen tu viento de asiento o el viento de ronda en la mano. Cuando otro jugador descarta uno de esos vientos, puedes cambiarlo por cualquier terminal u honor de tu mano.',
    note: 'El cambio se hace si nadie llama ni hace ron sobre ese viento.',
  },
  mihoko: {
    name: 'Fukuji Mihoko', school: 'Kazekoshi',
    text: 'Cuando vas último, los demás juegan con la mano revelada. Cuando tu último descarte es igual al último del shimocha (quien juega después de ti), puedes descartar boca abajo.',
  },
  kirame: {
    name: 'Hanada Kirame', school: 'Kiyosumi',
    text: 'Cuando tienes menos de 2.000 / 5.000 / 8.000 puntos y ganas con riichi, se revelan 3 / 2 / 1 indicadores de dora extra. La primera vez en la partida que bajas de 0, te quedas en 0.',
    note: 'Como mucho hay 5 indicadores de dora a la vista.',
  },
  huiyu: {
    name: 'Hao Huiyu', school: 'Rinkai',
    text: 'No puedes declarar riichi. Ignoras el dora, el furiten y los pagos por noten. Cuando ganas por tsumo, cada jugador paga el valor completo como si fuera ron, más 1.000.',
  },
  nodoka: {
    name: 'Haramura Nodoka', school: 'Kiyosumi',
    text: 'Tanyao con la mano cerrada te da 2 han. Pinfu te da 2 han. Una vez por mano puedes descartar una ficha boca abajo.',
  },
  sumire: {
    name: 'Hirose Sumire', school: 'Shiraitodai',
    text: 'Cuando un jugador descarta y nadie llama esa ficha, puedes hacer ron sobre el descarte anterior de ese jugador (el ippatsu cuenta normal).',
  },
  kana: {
    name: 'Ikeda Kana', school: 'Kazekoshi',
    text: 'Cuando vas último, todos los yaku de 1 han te dan 2 han. (El dora no es yaku.)',
  },
  jun: {
    name: 'Inoue Jun', school: 'Ryuumonbuchi',
    text: 'Después de hacer una llamada, cobras 300 puntos a quien descartó y recibes un turno extra.',
  },
  kasumi: {
    name: 'Iwato Kasumi', school: 'Eisui',
    text: 'Antes de tu primer descarte, nombras una pinta. Tener 6 o más fichas de esa pinta te da 1 han. Un rival que gana con 4 o más fichas de esa pinta pierde 1 han.',
    choose: 'suit',
    note: 'Un rival nunca baja de 1 han por esto. Los honores cuentan como una sola pinta.',
  },
  komaki: {
    name: 'Jindai Komaki', school: 'Eisui',
    text: 'Antes de tu primer descarte, revelas tu mano: queda a la vista toda la mano, pero el valor de tu mano ganadora se duplica.',
  },
  shiromi: {
    name: 'Kosegawa Shiromi', school: 'Miyamori',
    text: 'Con la mano cerrada, los indicadores de dora apuntan hacia ambos lados para ti. Cuando descartas una ficha suji o genbutsu contra un jugador en riichi, recibes un turno extra y su descarte va boca abajo.',
  },
  seiko: {
    name: 'Matano Seiko', school: 'Tsuruga',
    text: 'Tener 2 / 3 / 4 pon abiertos te da 1 / 2 / 3 han.',
    note: 'Los kan abiertos cuentan como pon.',
  },
  kuro: {
    name: 'Matsumi Kuro', school: 'Achiga',
    text: 'Cada dora te da 2 han. Si descartas un dora fuera de riichi, tus dora valen 0 han hasta el final de la partida.',
  },
  yuu: {
    name: 'Matsumi Yuu', school: 'Achiga',
    text: 'Tener 9 / 11 / 13 / 14 fichas tibias (con rojo) te da 1 / 2 / 3 / 4 han. Puedes llamar pon a un dragón rojo ya descartado, con prioridad sobre otras llamadas, incluido el ron.',
    note: 'Fichas tibias: todas las manzu, 1-3-5-6-7-9 pinzu, 1-5-7-9 souzu, los cincos rojos y el dragón rojo. El pon se llama cuando alguien descarta, como un pon normal.',
  },
  yukiko: {
    name: 'Maya Yukiko', school: 'Sakaigawa',
    text: 'Puedes llamar chii a cualquier jugador, con prioridad sobre otras llamadas, incluido el ron. Cuando ganas por tsumo, los jugadores a quienes llamaste chii pagan el doble.',
  },
  megan: {
    name: 'Megan Davin', school: 'Rinkai',
    text: 'Antes de tu primer descarte, retas a duelo a un rival. Entre los duelistas los pagos se duplican y tu rival no puede usar su habilidad. Si otro jugador declara riichi, el duelo termina.',
    choose: 'target',
  },
  saki: {
    name: 'Miyanaga Saki', school: 'Kiyosumi',
    text: 'La ficha rinshan (la que se roba tras un kan) siempre es tu ficha ganadora. Puedes tratar todas las fichas de viento como fichas Oeste.',
    note: 'Puedes hacer pon a un viento con dos vientos cualesquiera.',
  },
  teru: {
    name: 'Miyanaga Teru', school: 'Shiraitodai',
    text: 'El valor de cada honba se multiplica por los han de tu mano. Cuando un jugador hace una llamada, declara riichi, cambia fichas o toma un turno extra, se agrega 1 honba.',
  },
  nelly: {
    name: 'Nelly Virsaladze', school: 'Rinkai',
    text: 'Antes de tu primer descarte eliges: 1) si pierdes por ron o la mano termina en empate, te llevas los palitos de la mesa y los demás te pagan 1.000 cada uno; 2) si en la mano anterior perdiste por ron y ahora declaras riichi en tu primera fila de descartes, el valor de tu mano ganadora se duplica.',
    choose: 'option',
  },
  touka: {
    name: 'Ryuumonbuchi Touka', school: 'Ryuumonbuchi',
    text: 'Cuando ganas con riichi, cobras como dealer. Si eres dealer y tu mano es al menos mangan, sube un rango (mangan > haneman > baiman…).',
  },
  arata: {
    name: 'Sagimori Arata', school: 'Himematsu',
    text: 'Tener 8 / 10 / 12 fichas pinzu en tu mano te da 1 / 2 / 3 han. Ganar con una espera de 3 o más fichas distintas te da 1 han.',
  },
  tomoki: {
    name: 'Sawamura Tomoki', school: 'Tsuruga',
    text: 'Ganar por tsumo te da 40 fu. Iipeikou te da 2 han (ryanpeikou, 4). Cuando un rival en riichi todavía tiene su ippatsu, puedes descartar boca abajo.',
  },
  kaori: {
    name: 'Senoo Kaori', school: 'Tsuruga',
    text: 'Puedes ganar sin yaku. Si tu mano tiene exactamente 0 han, cuenta como 1 han. Puedes formar escaleras de dragones (blanco, verde y rojo) o de tres vientos distintos.',
  },
  tomoe: {
    name: 'Karijuku Tomoe', school: 'Miyamori',
    text: 'En riichi, el dragón blanco siempre es tu ficha ganadora. Cuando descartas el dragón blanco, recibes un turno extra. Ganar robando el dragón blanco te da 1 han.',
  },
};

export const SAKI_IDS = Object.keys(SAKI_CARDS);

// the characters of the cards that this parlour does not play (yet), and why
export const LEFT_OUT = [
  ['Kataoka Yuuki', 'Nanpo Kazue', 'el reglamento los saca en partidas al Este'],
  ['Kanbara Satomi', 'Oohoshi Awai', 'Kajiki Yumi', 'Shibuya Takami', 'Onjouji Toki', 'Atarashi Ako', 'Kunihiro Hajime', 'mueven el muro o los grupos de formas que la mesa todavía no tiene'],
];

// The ways to play (server/handler.js CARD_MODES): the default one (four
// cards for the whole game, pick one each hand) and the "2-card race" (two
// new cards each hand, pick one; all of them go back to the deck).
export const CARD_MODES = ['none', 'saki', 'race'];
export const HAND_SIZE = { saki: 4, race: 2 };
// the starting score the rules recommend (abilities bring bigger swings)
export const SAKI_START = 30000;

// what a pick's choice can be (Kasumi's suit, Nelly's option); Megan's
// target is a seat
export const SUITS = ['m', 'p', 's', 'z'];
export const SUIT_NAMES = { m: 'Manzu', p: 'Pinzu', s: 'Souzu', z: 'Honores' };
export const NELLY_OPTIONS = [1, 2];

// "Warm" tiles (Matsumi Yuu): any tile with red on it. All manzu,
// 1-3-5-6-7-9 pin, 1-5-7-9 sou, the red dragon, and the red fives.
const WARM_TYPES = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 13, 14, 15, 17, 18, 22, 24, 26, 33]);
export const isWarm = (id) => WARM_TYPES.has(id >> 2) || id === 88;

// The extra lines of a win's yaku list (score.js), by key: [kanji, name]
export const SAKI_YAKU = {
  sakiSeiko: ['ポン', 'Pon abiertos (Seiko)'],
  sakiYuu: ['暖色', 'Fichas tibias (Yuu)'],
  sakiArata: ['筒子', 'Pinzu (Arata)'],
  sakiTriple: ['多面', 'Espera triple (Arata)'],
  sakiKasumi: ['染', 'Pinta nombrada (Kasumi)'],
  sakiHaku: ['白', 'Robo del dragón blanco (Tomoe)'],
  sakiKasumiMinus: ['減', 'Pinta de Kasumi'],
  sakiNoYaku: ['無役', 'Sin yaku (Kaori)'],
};
