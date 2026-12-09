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
// Each one opens to its text.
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
        <button type="button" class="st-head" data-saki-open="${x}" aria-expanded="${open}">
          ${faceHTML(id)}
          <span class="st-name"><span class="who">${nameOf(v, x)} <small>${WIND_ES[v.players[x].wind]}</small></span>
          <b>${esc(SAKI_CARDS[id].name)}</b></span>
        </button>
        ${notes.length ? `<span class="st-notes">${notes.join(' · ')}</span>` : ''}
        ${open ? `<p class="st-text">${esc(SAKI_CARDS[id].text)}${SAKI_CARDS[id].note ? `<small>${esc(SAKI_CARDS[id].note)}</small>` : ''}</p>` : ''}
      </div>`;
  }).join('');
  const left = sk.mode === 'saki' ? sk.hand.filter((c) => c !== sk.picks[v.seat].card) : [];
  const rest = sk.mode === 'saki' && left.length
    ? `<p class="st-left">Tus otras cartas: ${left.map((c) => `<span title="${esc(SAKI_CARDS[c].text)}">${esc(cardShort(c))}</span>`).join(', ')}</p>` : '';
  return `<div class="tray-head">Cartas <span class="jp">札</span></div>${rows}${rest}
    <button type="button" class="st-all" data-saki-ref>Ver todas las cartas</button>`;
}

// A click on the tray: a card opens or closes; the reference opens.
export function trayClick(e, v, ui, redraw) {
  const open = e.target.closest('[data-saki-open]');
  if (open) {
    const x = Number(open.dataset.sakiOpen);
    ui.sakiOpen = ui.sakiOpen === x ? null : x;
    redraw();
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
  return `<i class="tag saki${sk.picks[abs].off ? ' off' : ''}" title="${esc(SAKI_CARDS[id].name)}: ${esc(SAKI_CARDS[id].text)}">${esc(cardShort(id))}</i>`;
}

// On the paper chit: my card
export function roundSakiHTML(v) {
  const sk = v.saki;
  if (!sk) return '';
  const id = sk.picks[v.seat].card;
  if (!id || v.phase === 'pick') return `<span class="saki-line">${CARD_OPTIONS[sk.mode][0]}</span>`;
  return `<span class="saki-line">Tu carta: <b>${esc(SAKI_CARDS[id].name)}</b>${sk.honba ? ` · +${sk.honba} honba (Teru)` : ''}</span>`;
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
  el.innerHTML = `<h3>Las cartas de esta mano <span class="jp">開札</span></h3><ul>${rows}</ul><p>Toca una carta a la derecha para leerla.</p>`;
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
      const zoom = box.querySelector('.sr-zoom');
      if (zoom && !zoom.classList.contains('hidden')) {
        zoom.classList.add('hidden');
        return;
      }
      const card = e.target.closest('[data-saki-zoom]');
      if (card) {
        showPrinted(box, card.dataset.sakiZoom);
        return;
      }
      if (e.target === box || e.target.closest('[data-saki-close]')) box.classList.add('hidden');
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') box.classList.add('hidden');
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
        Se empieza con 30.000 puntos. Si una habilidad choca con una regla normal, gana la habilidad.</p>
      <div class="sr-cards">${order.map((id) => cardHTML(id, { cls: `${inPlay.includes(id) ? 'in-play' : ''} zoomable`, attrs: `data-saki-zoom="${id}" role="button" tabindex="0"` })).join('')}</div>
      <p class="sr-tip">Toca una carta para verla como está impresa.</p>
      <p class="sr-out">No están en el mazo de este salón: ${LEFT_OUT.map(([...rest]) => `${rest.slice(0, -1).join(', ')} (${rest.at(-1)})`).join('; ')}.</p>
      <p class="sr-credits">«Cartas Saki para Mahjong», de Anton00, KlorofinMaster y DramaTheurgist; ilustraciones de PilaYamato; traducción al español de Acertrox y Caballo. Basado en <i>Saki</i>, de Ritz Kobayashi.</p>
    </div>`;
  box.classList.remove('hidden');
  box.querySelector('[data-saki-close]').focus();
}

// The card as it was printed (art and text of the Spanish edition), big
function showPrinted(box, id) {
  let zoom = box.querySelector('.sr-zoom');
  if (!zoom) {
    zoom = document.createElement('div');
    zoom.className = 'sr-zoom';
    box.appendChild(zoom);
  }
  const c = SAKI_CARDS[id];
  zoom.innerHTML = `<img src="${cardArt(id)}" alt="${esc(c.name)}: ${esc(c.text)}"><p>Carta impresa${c.note ? ` · en este salón: ${esc(c.note)}` : ''} · toca para cerrar</p>`;
  zoom.classList.remove('hidden');
}

// the cards that act as buttons answer the keyboard too
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-saki-card], [data-saki-zoom]')) {
    e.preventDefault();
    e.target.click();
  }
});
