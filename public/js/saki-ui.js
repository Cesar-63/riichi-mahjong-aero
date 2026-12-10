// Saki cards on screen (#137; the cards are in shared/saki.js, the
// abilities in server/engine/saki.js): the option in the menu and the
// waiting room, the sheet to pick the hand's card, the cards of the table
// on the right edge, the tags on the portraits, what the table says when an
// ability fires, and the reference with every card of the deck.
import { SAKI_CARDS, SAKI_IDS, SUIT_NAMES, LEFT_OUT, HAND_SIZE } from './shared/saki.js';

// the options (server/handler.js CARD_MODES): name and what it means
export const CARD_OPTIONS = {
  none: ['Sin cartas', ''],
  saki: ['Cartas Saki', `${HAND_SIZE.saki} por partida, juegas una por mano`],
  race: ['Carrera de 2', `${HAND_SIZE.race} nuevas cada mano`],
};
export const cardsLabel = (c) => `${CARD_OPTIONS[c][0]}${CARD_OPTIONS[c][1] ? ` · ${CARD_OPTIONS[c][1]}` : ''}`;
export const cardsButtons = (current) => Object.entries(CARD_OPTIONS).map(([id, [name, note]]) =>
  `<button type="button" class="chalk-opt" data-cards="${id}" aria-pressed="${id === current}">${name}${note ? ` <small>${note}</small>` : ''}</button>`).join('');

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const WIND_ES = ['Este', 'Sur', 'Oeste', 'Norte'];

// The name the table calls each character by (the cards print the family
// name first; Hao and the foreign players are called otherwise)
const CALLED = { huiyu: 'Hao', choe: 'Choe', megan: 'Megan', aislinn: 'Aislinn', nelly: 'Nelly' };
export const cardShort = (id) => CALLED[id] || SAKI_CARDS[id].name.split(' ').at(-1);
const nameOf = (v, x) => (x === v.seat ? 'Tú' : esc(v.players[x].name));

// What a card asked for at the pick, in words
function paramText(v, id, param) {
  if (!param) return '';
  if (param.suit) return `pinta: ${SUIT_NAMES[param.suit]}`;
  if (param.target !== undefined) return `reta a ${param.target === v.seat ? 'ti' : esc(v.players[param.target].name)}`;
  if (param.option) return `opción ${param.option}`;
  return '';
}

// The cards' own art (img/saki/, cut from the printed sheets): the whole
// card, its top (frame, portrait and name) and the round portrait
export const cardArt = (id) => `img/saki/${id}.webp`;
const headArt = (id) => `img/saki/${id}-head.webp`;
export const faceArt = (id) => `img/saki/${id}-face.webp`;
export const faceHTML = (id, cls = '') => `<img class="saki-face ${cls}" src="${faceArt(id)}" alt="" loading="lazy">`;

// One card as it is printed: the art on top, then the ability on the
// card's own parchment panel (as live text, so it reads at any size and
// carries the parlour's note)
export function cardHTML(id, { cls = '', attrs = '', extra = '' } = {}) {
  const c = SAKI_CARDS[id];
  return `<div class="saki-card ${cls}" ${attrs} title="${esc(c.name)} · ${esc(c.school)}">
      <img class="sc-art" src="${headArt(id)}" alt="${esc(c.name)}" loading="lazy">
      <div class="sc-panel">
        <p class="sc-text">${esc(c.text)}</p>
        ${c.note ? `<p class="sc-note">${esc(c.note)}</p>` : ''}${extra}
      </div>
    </div>`;
}

// ------------------------------------------------------------ the pick

// The choices a card asks for at the pick (Kasumi, Megan, Nelly).
// sel: { card, suit, target, option } chosen so far
function chooserHTML(v, id, sel) {
  const kind = SAKI_CARDS[id].choose;
  if (kind === 'suit') {
    return `<div class="sc-choose" role="group" aria-label="Pinta"><span>Nombra una pinta:</span>${Object.entries(SUIT_NAMES).map(([s, name]) =>
      `<button type="button" class="chip" data-saki-suit="${s}" aria-pressed="${sel.suit === s}">${name}</button>`).join('')}</div>`;
  }
  if (kind === 'target') {
    const rivals = [1, 2, 3].map((r) => (v.seat + r) % 4);
    return `<div class="sc-choose" role="group" aria-label="Rival"><span>Reta a duelo a:</span>${rivals.map((x) =>
      `<button type="button" class="chip" data-saki-target="${x}" aria-pressed="${sel.target === x}">${esc(v.players[x].name)}</button>`).join('')}</div>`;
  }
  if (kind === 'option') {
    const lost = v.saki.ronLost[v.seat];
    return `<div class="sc-choose" role="group" aria-label="Opción"><span>Elige:</span>
      <button type="button" class="chip" data-saki-option="1" aria-pressed="${sel.option === 1}">1 · Seguro contra ron y empate</button>
      <button type="button" class="chip" data-saki-option="2" aria-pressed="${sel.option === 2}" title="${lost ? 'En la mano anterior perdiste por ron' : 'En la mano anterior no perdiste por ron: esta opción no hará nada'}">2 · Riichi temprano ×2${lost ? '' : ' <small>(no aplica)</small>'}</button></div>`;
  }
  return '';
}

const ready = (id, sel) => {
  const kind = SAKI_CARDS[id].choose;
  return !kind || (kind === 'suit' && sel.suit) || (kind === 'target' && sel.target !== undefined) || (kind === 'option' && sel.option);
};

// The sheet over the top of the table (the hand stays in view under it):
// my cards to pick from, then who is still choosing.
export function pickHTML(v, ui) {
  const sk = v.saki;
  // (it waits for the deal to end: the hand is what the choice is about)
  if (!sk || v.phase !== 'pick' || ui.introActive || Date.now() < (ui.introUntil || 0)) return '';
  const mine = sk.picks[v.seat];
  const done = sk.picks.filter((p) => p.picked).length;
  const status = `<p class="sp-status">${done < 4 ? `Eligiendo… ${done}/4 listos` : 'Todos eligieron'} <span class="timer"></span></p>`;
  if (mine.picked) {
    const p = paramText(v, mine.card, mine.param);
    return `<div class="saki-pick sheet crumpled picked">
        <h2>Tu carta para esta mano <span class="jp">札</span></h2>
        ${cardHTML(mine.card, { cls: 'chosen', extra: p ? `<p class="sc-param">${p}</p>` : '' })}
        <p class="sp-wait">Las cartas se dan vuelta cuando los cuatro hayan elegido.</p>${status}
      </div>`;
  }
  const sel = ui.sakiSel && sk.hand.includes(ui.sakiSel.card) ? ui.sakiSel : { card: sk.hand.length === 1 ? sk.hand[0] : null };
  ui.sakiSel = sel;
  const cards = sk.hand.map((id) => cardHTML(id, {
    cls: `pickable${sel.card === id ? ' sel' : ''}`,
    attrs: `role="button" tabindex="0" data-saki-card="${id}" aria-pressed="${sel.card === id}"`,
    extra: sel.card === id ? chooserHTML(v, id, sel) : '',
  })).join('');
  const go = sel.card && ready(sel.card, sel);
  const hint = sk.mode === 'race'
    ? 'Carrera de 2: juegas una; la próxima mano te tocan dos nuevas.'
    : 'Juegas una por mano; puedes repetirla en la siguiente.';
  return `<div class="saki-pick sheet crumpled">
      <h2>Elige tu carta <span class="jp">札選び</span></h2>
      <p class="sp-hint">${hint} Nadie ve tu carta hasta que los cuatro eligieron. Mira tu mano abajo antes de decidir.</p>
      <div class="sp-cards n${sk.hand.length}">${cards}</div>
      <div class="sp-foot">${status}
        <button class="paper seal" type="button" data-saki-go ${go ? '' : 'disabled'}><span class="es">Jugar esta carta</span><span class="jp">決定</span></button>
      </div>
    </div>`;
}

// A click on the pick sheet: true if it was one of its own (redraw()
// redraws the screen, send() sends the pick).
export function pickClick(e, v, ui, redraw, send) {
  if (!v || !v.saki || v.phase !== 'pick') return false;
  const sel = ui.sakiSel || {};
  const card = e.target.closest('[data-saki-card]');
  const suit = e.target.closest('[data-saki-suit]');
  const target = e.target.closest('[data-saki-target]');
  const option = e.target.closest('[data-saki-option]');
  if (suit) sel.suit = suit.dataset.sakiSuit;
  else if (target) sel.target = Number(target.dataset.sakiTarget);
  else if (option) sel.option = Number(option.dataset.sakiOption);
  else if (card) {
    if (sel.card !== card.dataset.sakiCard) ui.sakiSel = { card: card.dataset.sakiCard };
  } else if (e.target.closest('[data-saki-go]')) {
    if (!sel.card || !ready(sel.card, sel)) return true;
    send({ type: 'pick', card: sel.card, suit: sel.suit, target: sel.target, option: sel.option });
    return true;
  } else return false;
  if (!card) ui.sakiSel = sel;
  redraw();
  return true;
}

// ------------------------------------------------------- during the hand

// What each card is doing right now, said beside it
function stateNotes(v, x, id) {
  const sk = v.saki;
  const out = [];
  const pick = sk.picks[x];
  const p = paramText(v, id, pick.param);
  if (p) out.push(p);
  if (pick.off) out.push('<em class="off">anulada por el duelo</em>');
  if (id === 'megan' && sk.duel && sk.duel.a === x) out.push(`<em>en duelo con ${nameOf(v, sk.duel.b)}</em>`);
  if (id === 'megan' && !sk.duel && pick.param) out.push('duelo terminado');
  if (id === 'kuro' && sk.kuroOff[x]) out.push('<em class="off">sus dora valen 0</em>');
  if (id === 'kirame' && sk.kirameUsed[x]) out.push('ya usó su suelo de 0');
  if (id === 'nodoka' && sk.facedownUsed[x]) out.push('ya descartó boca abajo');
  if (id === 'nelly' && sk.nellyDouble[x]) out.push('<em>mano ×2</em>');
  if (id === 'teru' && sk.honba) out.push(`+${sk.honba} honba en esta mano`);
  if (sk.extra === x) out.push('<em>turno extra</em>');
  return out;
}

// The cards of the table on the right edge, mine first, then in turn order.
// Each one opens the card beside the tray (sakiViewHTML).
export function sakiTrayHTML(v, ui) {
  const sk = v.saki;
  if (!sk || ['pick', 'end'].includes(v.phase)) return '';
  const rows = [0, 1, 2, 3].map((r) => {
    const x = (v.seat + r) % 4;
    const id = sk.picks[x].card;
    if (!id) return '';
    const open = ui.sakiOpen === x;
    const notes = stateNotes(v, x, id);
    return `<div class="st-row${x === v.seat ? ' me' : ''}${open ? ' open' : ''}${sk.picks[x].off ? ' off' : ''}">
        <button type="button" class="st-head" data-saki-open="${x}" aria-expanded="${open}" title="Ver la carta">
          ${faceHTML(id)}
          <span class="st-name"><span class="who">${nameOf(v, x)} <small>${WIND_ES[v.players[x].wind]}</small></span>
          <b>${esc(SAKI_CARDS[id].name)}</b></span>
        </button>
        ${notes.length ? `<span class="st-notes">${notes.join(' · ')}</span>` : ''}
      </div>`;
  }).join('');
  const left = sk.mode === 'saki' ? sk.hand.filter((c) => c !== sk.picks[v.seat].card) : [];
  const rest = sk.mode === 'saki' && left.length
    ? `<p class="st-left">Tus otras cartas: ${left.map((c) => `<button type="button" data-saki-print="${c}" title="${esc(SAKI_CARDS[c].text)}">${esc(cardShort(c))}</button>`).join(', ')}</p>` : '';
  return `<div class="tray-head">Cartas <span class="jp">札</span><small>toca una para leerla</small></div>${rows}${rest}
    <button type="button" class="st-all" data-saki-ref>Ver todas las cartas</button>`;
}

// The card of one seat, open beside the tray: the card as printed (art,
// ability, the parlour's note), whose it is and what it is doing now. It
// stays open while the hand is played (it does not cover the hand) and
// steps through the four cards. ui.sakiOpen: the seat shown, or null.
export function sakiViewHTML(v, ui) {
  const sk = v.saki;
  if (!sk || ['pick', 'end'].includes(v.phase) || ui.sakiOpen === null || ui.sakiOpen === undefined) return '';
  const x = ui.sakiOpen;
  const id = sk.picks[x].card;
  if (!id) return '';
  const c = SAKI_CARDS[id];
  const notes = stateNotes(v, x, id);
  return `<div class="saki-view sheet${x === v.seat ? ' me' : ''}" role="dialog" aria-label="Carta de ${x === v.seat ? 'tu mano' : esc(v.players[x].name)}">
      <div class="sv-head">
        <button type="button" class="sv-step" data-saki-step="3" aria-label="Carta anterior">‹</button>
        <span class="sv-who">${x === v.seat ? 'Tu carta' : `Carta de ${esc(v.players[x].name)}`} <small>${WIND_ES[v.players[x].wind]} · ${esc(c.school)}</small></span>
        <button type="button" class="sv-step" data-saki-step="1" aria-label="Carta siguiente">›</button>
        <button type="button" class="sv-close" data-saki-shut aria-label="Cerrar">✕</button>
      </div>
      ${cardHTML(id)}
      ${notes.length ? `<p class="sv-notes">${notes.join(' · ')}</p>` : ''}
      <div class="sv-foot">
        <button type="button" data-saki-print="${id}">Ver impresa</button>
        <button type="button" data-saki-ref>Todas las cartas</button>
      </div>
    </div>`;
}

// A click on the cards of the table (tray, viewer, plaques, the chit): a
// card opens or closes, the viewer steps or closes, a card shows as printed,
// the reference opens.
export function trayClick(e, v, ui, redraw) {
  const open = e.target.closest('[data-saki-open]');
  if (open) {
    const x = Number(open.dataset.sakiOpen);
    ui.sakiOpen = ui.sakiOpen === x ? null : x;
    redraw();
    return true;
  }
  const step = e.target.closest('[data-saki-step]');
  if (step && ui.sakiOpen !== null) {
    ui.sakiOpen = (ui.sakiOpen + Number(step.dataset.sakiStep)) % 4;
    redraw();
    return true;
  }
  if (e.target.closest('[data-saki-shut]')) {
    ui.sakiOpen = null;
    redraw();
    return true;
  }
  const print = e.target.closest('[data-saki-print]');
  if (print) {
    openPrinted(print.dataset.sakiPrint);
    return true;
  }
  if (e.target.closest('[data-saki-ref]')) {
    openReference(v);
    return true;
  }
  return false;
}

// On a rival's plaque: the card they play this hand
export function sakiTag(v, abs) {
  const sk = v.saki;
  if (!sk || v.phase === 'pick') return sk && v.phase === 'pick' ? `<i class="tag saki wait">${sk.picks[abs].picked ? 'carta elegida' : 'eligiendo carta'}</i>` : '';
  const id = sk.picks[abs].card;
  if (!id) return '';
  return `<i class="tag saki${sk.picks[abs].off ? ' off' : ''}" data-saki-open="${abs}" role="button" tabindex="0" title="${esc(SAKI_CARDS[id].name)}: ${esc(SAKI_CARDS[id].text)} (toca para ver la carta)">${esc(cardShort(id))}</i>`;
}

// On the paper chit: my card
export function roundSakiHTML(v) {
  const sk = v.saki;
  if (!sk) return '';
  const id = sk.picks[v.seat].card;
  if (!id || v.phase === 'pick') return `<span class="saki-line">${CARD_OPTIONS[sk.mode][0]}</span>`;
  return `<span class="saki-line">Tu carta: <button type="button" class="sl-card" data-saki-open="${v.seat}" title="Ver tu carta">${esc(SAKI_CARDS[id].name)}</button>${sk.honba ? ` · +${sk.honba} honba (Teru)` : ''}</span>`;
}

// What the table says when an ability fires (a toast each), or null
export function sakiNews(v, e) {
  if (!v.saki) return null;
  const who = (x) => nameOf(v, x);
  const card = (x) => {
    const id = v.saki.picks[x] && v.saki.picks[x].card;
    return id ? cardShort(id) : '';
  };
  // (said to me in the second person)
  const me = (x) => x === v.seat;
  switch (e.type === 'saki' ? e.kind : e.type) {
    case 'teru': return `Teru: +1 honba (${who(e.seat)})`;
    case 'kuro': return me(e.seat) ? 'Kuro: descartaste un dora; tus dora valen 0 hasta el final' : `${who(e.seat)} (Kuro) descartó un dora: sus dora valen 0 hasta el final`;
    case 'koromo': return `Koromo: ${me(e.target) ? 'tu tsumogiri' : `el tsumogiri de ${who(e.target)}`} manda 2 fichas al muro muerto`;
    case 'extra': return `${me(e.seat) ? 'Tomas' : `${who(e.seat)} toma`} un turno extra (${cardShort(e.by)})${e.by === 'shiromi' ? ': el descarte va boca abajo' : ''}`;
    case 'extra-pass': return `${me(e.seat) ? 'Pasas tu' : `${who(e.seat)} pasa su`} turno extra (${cardShort(e.by)})`;
    case 'duel-end': return `Un riichi termina el duelo de ${who(e.seat)} con ${me(e.target) ? 'ti' : who(e.target)}`;
    case 'nelly': return `Nelly: ${me(e.seat) ? 'tu mano vale' : `la mano de ${who(e.seat)} vale`} el doble si gana`;
    case 'aislinn': return `Aislinn: ${me(e.target) ? 'abriste tu mano y apuestas' : `${who(e.target)} abrió su mano y apuesta`} ${e.n.toLocaleString('es')}`;
    case 'jun': return `Jun: ${me(e.seat) ? 'cobras' : `${who(e.seat)} cobra`} 300 a ${me(e.target) ? 'ti' : who(e.target)} y ${me(e.seat) ? 'tendrás' : 'tendrá'} un turno extra`;
    case 'choe': return `Choe: ${me(e.seat) ? 'cambias' : `${who(e.seat)} cambia`} el viento de ${me(e.target) ? 'tu descarte' : who(e.target)} por una ficha ${me(e.seat) ? 'tuya' : 'suya'}`;
    case 'kirame': return `Kirame: ${e.n} indicador${e.n === 1 ? '' : 'es'} de dora más`;
    case 'kirame-floor': return `Kirame: ${me(e.seat) ? 'te quedas' : `${who(e.seat)} se queda`} en 0 puntos`;
    case 'nelly-refund': return `Nelly: ${me(e.seat) ? 'te llevas' : `${who(e.seat)} se lleva`} los palitos y 1.000 de cada uno`;
    case 'discard': return e.facedown ? `${me(e.seat) ? 'Descartas' : `${who(e.seat)} descarta`} boca abajo (${card(e.seat)})` : null;
    default: return null;
  }
}

// When the four cards turn over: a banner over the table for a few
// seconds, each player and the card they play.
let flashTimer = null;
export function showSakiFlash(root, v, ui) {
  const sk = v.saki;
  const el = root.querySelector('.saki-flash');
  if (!el) return;
  if (!sk) {
    el.classList.remove('show');
    return;
  }
  const reveal = v.events.filter((e) => e.type === 'saki-reveal' && e.id > ui.lastEvent).at(-1);
  if (!reveal) return;
  const rows = [0, 1, 2, 3].map((r) => {
    const x = (v.seat + r) % 4;
    const id = reveal.picks[x];
    return `<li class="${x === v.seat ? 'me' : ''}">${faceHTML(id)}<span>${nameOf(v, x)}</span><b>${esc(SAKI_CARDS[id].name)}</b></li>`;
  }).join('');
  el.innerHTML = `<h3>Las cartas de esta mano <span class="jp">開札</span></h3><ul>${rows}</ul><p>Toca una carta, sobre la mesa o a la derecha, para leerla.</p>`;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => el.classList.remove('show'), 5200);
}

// ------------------------------------------------------------- results

// Under the yaku: what the cards did to this win
export function resultSakiHTML(v, w) {
  if (!v.saki) return '';
  const notes = [];
  const id = v.saki.picks[w.seat].card;
  if (w.wild) notes.push(`${cardShort(id)}: la ficha ganadora cuenta como la que hacía falta`);
  if (w.prev) notes.push('Sumire: ron sobre el descarte anterior');
  for (const n of w.saki || []) notes.push(esc(n));
  return notes.length ? `<div class="r-sub saki-notes">${notes.join(' · ')}</div>` : '';
}

// ------------------------------------------------------------ reference

// Every card of the deck, with the ones in play this hand first. Opens over
// everything, from the tray, the menu or the lobby.
export function openReference(v = null) {
  let box = document.getElementById('saki-ref');
  if (!box) {
    box = document.createElement('div');
    box.id = 'saki-ref';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Cartas Saki');
    box.addEventListener('click', (e) => {
      const card = e.target.closest('[data-saki-zoom]');
      if (card) {
        openPrinted(card.dataset.sakiZoom);
        return;
      }
      if (e.target === box || e.target.closest('[data-saki-close]')) box.classList.add('hidden');
    });
    document.addEventListener('keydown', (e) => {
      const print = document.getElementById('saki-print');
      if (e.key === 'Escape' && !(print && !print.classList.contains('hidden'))) box.classList.add('hidden');
    });
    document.body.appendChild(box);
  }
  const inPlay = v && v.saki ? v.saki.picks.map((p) => p.card).filter(Boolean) : [];
  const order = [...inPlay, ...SAKI_IDS.filter((id) => !inPlay.includes(id))];
  box.innerHTML = `<div class="sr-sheet sheet crumpled">
      <button type="button" class="sr-close paper plain" data-saki-close aria-label="Cerrar">✕</button>
      <h2>Cartas Saki <span class="jp">咲札</span></h2>
      <p class="sr-how">Cada jugador tiene cartas de personaje (4 para toda la partida, o 2 nuevas por mano en la Carrera de 2).
        Al empezar cada mano elige una boca abajo; cuando los cuatro eligieron se dan vuelta y cada uno juega la mano con la habilidad de su personaje.
        Se empieza con 30.000 puntos. Si una habilidad choca con una regla normal, gana la habilidad.
        Los turnos extra son opcionales: al ganar uno eliges <b>Turno extra</b> o <b>Pasar</b> (si se acaba el tiempo, se toma).</p>
      <div class="sr-cards">${order.map((id) => cardHTML(id, { cls: `${inPlay.includes(id) ? 'in-play' : ''} zoomable`, attrs: `data-saki-zoom="${id}" role="button" tabindex="0"` })).join('')}</div>
      <p class="sr-tip">Toca una carta para verla como está impresa.</p>
      <p class="sr-out">No están en el mazo de este salón: ${LEFT_OUT.map(([...rest]) => `${rest.slice(0, -1).join(', ')} (${rest.at(-1)})`).join('; ')}.</p>
      <p class="sr-credits">«Cartas Saki para Mahjong», de Anton00, KlorofinMaster y DramaTheurgist; ilustraciones de PilaYamato; traducción al español de Acertrox y Caballo. Basado en <i>Saki</i>, de Ritz Kobayashi.</p>
    </div>`;
  box.classList.remove('hidden');
  box.querySelector('[data-saki-close]').focus();
}

// The card as it was printed (art and text of the Spanish edition), big,
// over everything (the game, the reference, the replay). A click or Escape
// closes it.
export function openPrinted(id) {
  let zoom = document.getElementById('saki-print');
  if (!zoom) {
    zoom = document.createElement('div');
    zoom.id = 'saki-print';
    zoom.className = 'sr-zoom';
    zoom.setAttribute('role', 'dialog');
    zoom.addEventListener('click', () => zoom.classList.add('hidden'));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') zoom.classList.add('hidden');
    });
    document.body.appendChild(zoom);
  }
  const c = SAKI_CARDS[id];
  zoom.setAttribute('aria-label', c.name);
  zoom.innerHTML = `<img src="${cardArt(id)}" alt="${esc(c.name)}: ${esc(c.text)}"><p>Carta impresa${c.note ? ` · en este salón: ${esc(c.note)}` : ''} · toca para cerrar</p>`;
  zoom.classList.remove('hidden');
}

// The cards of a hand in the replay's panel (repeticion.html): every seat's
// card with its state; each one shows as printed. The replay sees all four.
export function replaySakiHTML(v) {
  const sk = v && v.saki;
  if (!sk) return '';
  if (v.phase === 'pick' || !sk.picks.some((p) => p.card)) return `<p class="rp-saki-wait">${CARD_OPTIONS[sk.mode][0]}: eligiendo cartas…</p>`;
  return `<div class="rp-saki-head">Cartas de la mano <span class="jp">札</span></div>` + [0, 1, 2, 3].map((x) => {
    const id = sk.picks[x].card;
    if (!id) return '';
    const notes = stateNotes({ ...v, seat: -1 }, x, id);
    return `<button type="button" class="rp-saki-row${sk.picks[x].off ? ' off' : ''}" data-saki-print="${id}" title="${esc(SAKI_CARDS[id].text)}">
        ${faceHTML(id)}
        <span><small>${esc(v.players[x].name)} · ${WIND_ES[v.players[x].wind]}</small><b>${esc(SAKI_CARDS[id].name)}</b>
        <em>${esc(SAKI_CARDS[id].text)}</em>${notes.length ? `<i>${notes.join(' · ')}</i>` : ''}</span>
      </button>`;
  }).join('');
}

// the cards that act as buttons answer the keyboard too
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-saki-card], [data-saki-zoom], i[data-saki-open]')) {
    e.preventDefault();
    e.target.click();
  }
});
