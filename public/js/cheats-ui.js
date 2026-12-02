// Modo garito on screen (shared/cheats.js, engine/game.js): the option in
// the practice menu, the tray with my tricks, the picker of the
// caterpillar (my part of the wall and my hand) and what the table says
// about my own tricks. The gestures on the 3D table are in
// three3d/gestures.js.
import { CHEATS, CHEAT_KINDS } from './shared/cheats.js';
import { tile } from './render.js';

// the options (server/handler.js CHEAT_MODES): name and what it means
export const CHEAT_OPTIONS = {
  none: ['Sin mañas', ''],
  garito: ['Garito', 'con trampas'],
};
export const cheatButtons = (current) => Object.entries(CHEAT_OPTIONS).map(([id, [name, note]]) =>
  `<button type="button" class="chalk-opt" data-cheats="${id}" aria-pressed="${id === current}">${name}${note ? ` <small>${note}</small>` : ''}</button>`).join('');

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// The tray on the right edge: each trick with the uses left (and whether
// it can be played now).
export function trayHTML(v) {
  const c = v.cheats;
  if (!c || v.phase === 'end') return '';
  const tricks = CHEAT_KINDS.map((kind) => {
    const t = CHEATS[kind];
    const left = c.uses[kind];
    const armed = kind === 'tsumikomi' && c.armed;
    const dots = Array.from({ length: t.uses }, (_, i) => `<i class="${i < left ? 'on' : ''}"></i>`).join('');
    const state = armed ? '<small class="armed">para la próxima mano</small>'
      : c.noWall && c.noWall[kind] ? `<small>${kind === 'tsubame' ? 'no hay una fila de tu muro delante' : 'no queda muro delante tuyo'}</small>` : '';
    return `<button class="paper trick${armed ? ' is-armed' : ''}" type="button" data-cheat="${kind}" ${c.can[kind] ? '' : 'disabled'} title="${esc(t.about)}">
        <span class="es">${t.name}</span><span class="jp">${t.jp}</span><span class="dots" aria-label="Quedan ${left}">${dots}</span>${state}</button>`;
  }).join('');
  return `<div class="tray-head">Mañas <span class="jp">手口</span></div>${tricks}`;
}

// The caterpillar's picker: my part of the wall as it stands on the table
// (the stacks in the order they are drawn, top tile over bottom tile) and
// my hand; one tile of each. ui.oruga: { take, give } chosen so far.
export function orugaHTML(v, ui) {
  const c = v.cheats;
  if (!ui.oruga || !c || !c.wall) return '';
  const { take, give } = ui.oruga;
  const stacks = new Map();
  for (const w of c.wall) {
    const s = stacks.get(w.slot >> 1) || [null, null];
    s[w.slot & 1] = w.id;
    stacks.set(w.slot >> 1, s);
  }
  const cell = (id, kind, picked) => (id === null ? '<span class="tile gap"></span>'
    : tile(id, { cls: `pick${picked === id ? ' picked' : ''}`, attrs: `data-oruga-${kind}="${id}" role="button" tabindex="0"` }));
  const order = [...stacks.keys()].sort((a, b) => a - b);
  const row = (n) => order.map((k) => cell(stacks.get(k)[n], 'take', take)).join('');
  const hand = [...v.hand, ...(v.drawn !== null ? [v.drawn] : [])];
  return `<div class="oruga sheet crumpled" role="dialog" aria-label="La oruga">
      <h2>La oruga <span class="jp">キャタピラ</span></h2>
      <p>Tu tramo del muro: lo armaste tú, sabes qué hay. Elige la ficha que sale…</p>
      <div class="oruga-wall"><div class="row">${row(0)}</div><div class="row">${row(1)}</div></div>
      <p>…y la ficha de tu mano que entra por el otro extremo.</p>
      <div class="oruga-hand">${hand.map((id) => cell(id, 'give', give)).join('')}</div>
      <div class="oruga-foot">
        <button class="paper plain" type="button" data-oruga="off">Cancelar</button>
        <button class="paper seal" type="button" data-oruga="go" ${take !== null && give !== null ? '' : 'disabled'}><span class="es">Empujar la fila</span><span class="jp">送る</span></button>
      </div>
    </div>`;
}

// What the table says about one of my own tricks (a toast), or null: the
// tricks of the others show only as their gestures on the table.
export function cheatNews(v, e) {
  if (e.type !== 'cheat' || e.seat !== v.seat) return null;
  return { oruga: 'La oruga: la fila avanzó y la ficha salió', tsubame: 'Tsubame-gaeshi: la mano cambió entera', tsumikomi: 'Muro armado y dados cargados' }[e.kind];
}
