// DOM pieces around the 3D table: tile images, call buttons, callouts,
// the result and final screens and the teammate's hand.
import {
  tileType, isAka, suitOf, numOf, imageName, HONOR_KANJI, SUIT_KANJI,
  YAKU_NAMES, DRAW_NAMES,
} from './shared/tiles.js';
import { resultBloodHTML, finalBloodCell } from './blood-ui.js';
import { climateOf } from './shared/streak.js';
import { CHEATS } from './shared/cheats.js';
import { SAKI_YAKU } from './shared/saki.js';
import { resultSakiHTML, cardShort } from './saki-ui.js';

// Tile art: FluffyStuff/riichi-mahjong-tiles layout in /tiles if present
// (Front + face layered), a flat set via tiles/tileset.json, else CSS tiles.
export const tileset = { mode: 'text', ext: 'svg', layered: true, dir: 'tiles/' };

export async function detectTileset() {
  const probe = (src) => new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = src;
  });
  if (await probe('tiles/Front.svg')) {
    Object.assign(tileset, { mode: 'img', ext: 'svg', layered: true });
  } else {
    try {
      const res = await fetch('tiles/tileset.json', { cache: 'no-cache' });
      if (res.ok) {
        const cfg = await res.json();
        Object.assign(tileset, { mode: 'img', ext: cfg.ext || 'svg', layered: cfg.layered !== false });
      }
    } catch { /* no manifest: CSS tiles */ }
  }
  if (tileset.mode === 'img') await preloadTiles();
}

// Download and decode every tile image up front and keep them referenced, so
// tiles never appear blank while their face image loads.
const preloaded = [];
async function preloadTiles() {
  const names = new Set(tileset.layered ? [] : ['Back']);
  for (let t = 0; t < 34; t++) names.add(imageName(t * 4 + 1));
  for (const id of [16, 52, 88]) names.add(imageName(id));
  await Promise.all([...names].map((n) => {
    const img = new Image();
    img.src = `${tileset.dir}${n}.${tileset.ext}`;
    preloaded.push(img);
    return img.decode().catch(() => {});
  }));
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function face(id) {
  if (id === null || id === undefined || id < 0) {
    // Layered sets (FluffyStuff) ship a flat-colour Back; the themed CSS back looks better.
    if (tileset.mode === 'img' && !tileset.layered) return `<span class="tf back"><img src="${tileset.dir}Back.${tileset.ext}" alt="" decoding="sync"></span>`;
    return '<span class="tf back"></span>';
  }
  const t = tileType(id);
  if (tileset.mode === 'img') {
    const src = `${tileset.dir}${imageName(id)}.${tileset.ext}`;
    // Layered sets draw the tile body in CSS; flat sets are full tile images.
    return `<span class="tf img${tileset.layered ? ' layered' : ''}"><img src="${src}" alt="${imageName(id)}" decoding="sync"></span>`;
  }
  const aka = isAka(id) ? ' aka' : '';
  if (t >= 27) return `<span class="tf txt h${t - 27}${aka}"><b>${HONOR_KANJI[t - 27]}</b></span>`;
  return `<span class="tf txt s${suitOf(t)}${aka}"><b>${numOf(t)}</b><i>${SUIT_KANJI[suitOf(t)]}</i></span>`;
}

export function tile(id, { cls = '', attrs = '' } = {}) {
  return `<span class="tile ${cls}" ${attrs}>${face(id)}</span>`;
}

export function tileOfType(t) {
  return tile(t * 4 + 1);
}

// Keyed update of a container's children: nodes whose key and markup are
// unchanged are kept, so their tile images are never recreated (recreating
// an SVG <img> shows a blank tile until the browser rasterizes it again).
function reconcile(container, items) {
  const old = new Map();
  for (const el of container.children) old.set(el.dataset.k, el);
  let prev = null;
  for (const { key, html } of items) {
    let el = old.get(key);
    if (el && el._h === html) old.delete(key);
    else {
      const t = document.createElement('template');
      t.innerHTML = html.trim();
      el = t.content.firstElementChild;
      el.dataset.k = key;
      el._h = html;
    }
    const ref = prev ? prev.nextSibling : container.firstChild;
    if (el !== ref) container.insertBefore(el, ref);
    prev = el;
  }
  for (const el of old.values()) el.remove();
}

function setHTML(el, html) {
  if (el._h !== html) {
    el._h = html;
    el.innerHTML = html;
  }
}

// Calls as they are shouted across the table: Spanish first, the Japanese
// call under it.
const CALL_TEXT = {
  chi: ['¡Chi!', 'チー'], pon: ['¡Pon!', 'ポン'], kan: ['¡Kan!', 'カン'],
  riichi: ['¡Riichi!', 'リーチ'], ron: ['¡Ron!', 'ロン'], tsumo: ['¡Tsumo!', 'ツモ'],
  // modo garito: somebody accuses (right or wrong)
  accuse: ['¡Te pillé!', '見破った'],
};

// Paper button: the label, with the Japanese term small underneath.
function btn(label, jp, action, cls = '') {
  const seal = cls.includes('win') ? '<span class="stamp" aria-hidden="true">和</span>' : '';
  return `<button class="paper act ${cls}" type="button" data-action='${esc(JSON.stringify(action))}'><span class="es">${label}</span><span class="jp">${jp}</span>${seal}</button>`;
}
const choice = (action, tiles) => `<button class="paper act choice" type="button" data-action='${esc(JSON.stringify(action))}'>${tiles}</button>`;

export function actionsHTML(v, ui) {
  const o = v.options;
  // the coin (blood duel) and the Saki pick have their own sheets
  if (!o || o.kind === 'coin' || o.kind === 'pick') return '';
  if (o.kind === 'turn') {
    // Saki cards: the player chose to throw a tile face down (a discard
    // that must go face down, Shiromi's extra turn, is said below)
    if (ui.facedownMode) return `<span class="hint facedown">Elige la ficha que descartas boca abajo</span>${btn('Cancelar', '取消', { ui: 'facedownOff' }, 'pass')}`;
    if (ui.riichiMode) return `<span class="hint">Elige el descarte de riichi</span>${btn('Cancelar', '取消', { ui: 'riichiOff' }, 'pass')}`;
    if (ui.kanSelect) {
      const kans = [...o.ankan.map((t) => ({ type: 'ankan', t })), ...o.kakan.map((t) => ({ type: 'kakan', t }))];
      return kans.map((a) => choice(a, tileOfType(a.t))).join('') + btn('Cancelar', '取消', { ui: 'kanOff' }, 'pass');
    }
    let h = o.facedownOnly ? '<span class="hint facedown">Turno extra: este descarte va boca abajo</span>' : '';
    if (o.tsumo) h += btn('Tsumo', 'ツモ', { type: 'tsumo' }, 'win');
    if (o.riichi.length) h += btn('Riichi', 'リーチ', { ui: 'riichiOn' }, 'riichi');
    const kanCount = o.ankan.length + o.kakan.length;
    if (kanCount === 1) h += btn('Kan', 'カン', o.ankan.length ? { type: 'ankan', t: o.ankan[0] } : { type: 'kakan', t: o.kakan[0] });
    else if (kanCount > 1) h += btn('Kan', 'カン', { ui: 'kanOn' });
    if (o.kyuushu) h += btn('Nueve terminales', '九種九牌', { type: 'kyuushu' });
    if (o.facedown) h += btn('Boca abajo', '伏せ打ち', { ui: 'facedownOn' }, 'facedown');
    return h;
  }
  // response
  if (ui.chiSelect) {
    return o.chi.map((c) => choice({ type: 'chi', tiles: c.tiles }, c.tiles.map((x) => tile(x)).join(''))).join('') + btn('Cancelar', '取消', { ui: 'chiOff' }, 'pass');
  }
  if (ui.ponSelect) {
    return o.pon.map((p) => choice({ type: 'pon', tiles: p }, p.map((x) => tile(x)).join(''))).join('') + btn('Cancelar', '取消', { ui: 'ponOff' }, 'pass');
  }
  if (ui.swapSelect && o.swap) {
    return `<span class="hint">Choe: ¿qué ficha das a cambio del viento?</span>${o.swap.map((x) => choice({ type: 'swap', give: x }, tile(x))).join('')}${btn('Cancelar', '取消', { ui: 'swapOff' }, 'pass')}`;
  }
  let h = '';
  // Saki cards: the extra turn just earned (optional: take it or pass)
  if (o.extra) {
    h += `<span class="hint extra">${esc(cardShort(o.extra.by))}: ¿tomas un turno extra?${o.extra.facedown ? ' (descartarás boca abajo)' : ''}</span>${btn('Turno extra', '追加', { type: 'extra' }, 'extra')}`;
  }
  // Saki cards: Sumire's ron on the previous discard, Yuu's pon of a red
  // dragon from a pond, Choe's swap of a wind
  if (o.ronPrev !== undefined) h += `<span class="hint">Ron al descarte anterior</span>${tile(o.ronPrev)}${btn('Ron', 'ロン', { type: 'ronPrev' }, 'win')}`;
  if (o.ponRed) h += `${tile(o.ponRed.tile)}${btn('Pon al rojo', 'ポン', { type: 'ponRed' })}`;
  if (o.swap) h += o.swap.length === 1 ? btn('Cambiar', '交換', { type: 'swap', give: o.swap[0] }) : btn('Cambiar', '交換', { ui: 'swapOn' });
  if (o.pon) h += o.pon.length === 1 ? btn('Pon', 'ポン', { type: 'pon', tiles: o.pon[0] }) : btn('Pon', 'ポン', { ui: 'ponOn' });
  if (o.chi && o.chiPriority) h += '<span class="hint">Yukiko: chi a cualquiera, antes que el ron</span>';
  if (o.chi) h += o.chi.length === 1 ? btn('Chi', 'チー', { type: 'chi', tiles: o.chi[0].tiles }) : btn('Chi', 'チー', { ui: 'chiOn' });
  if (o.minkan) h += btn('Kan', 'カン', { type: 'minkan' });
  if (o.ron) h += btn('Ron', 'ロン', { type: 'ron' }, 'win');
  h += btn('Pasar', '見送り', { type: 'pass' }, 'pass');
  return h;
}

export function showCallouts(root, v, ui) {
  for (const e of v.events) {
    if (e.id <= ui.lastEvent) continue;
    const text = CALL_TEXT[e.type];
    if (!text) continue;
    for (const seat of e.seats || [e.seat]) {
      const el = root.querySelector(`.callout[data-seat="${seat}"]`);
      if (!el) continue;
      el.innerHTML = `<span class="t-${e.type}"><b>${text[0]}</b><i>${text[1]}</i></span>`;
      el.classList.remove('show');
      void el.offsetWidth;
      el.classList.add('show');
    }
  }
  ui.lastEvent = Math.max(ui.lastEvent, ...v.events.map((e) => e.id));
}

// A finished callout keeps its class (the animation ends invisible): hidden
// with the table and shown again, the browser would replay every seat's last
// call at once (#118). A new game starts with them cleared.
export function clearCallouts(root) {
  for (const el of root.querySelectorAll('.callout')) {
    el.classList.remove('show');
    el.innerHTML = '';
  }
}

// ---------------------------------------------------------------- result

const WIND_ES = ['Este', 'Sur', 'Oeste', 'Norte'];
// modo garito: who cheated, with which trick, and who saw it
function chomboWhy(v, r) {
  const t = CHEATS[r.kind];
  const trick = !t ? '' : r.kind === 'oruga' ? ' con la oruga' : ` con el ${t.name}`;
  return `${esc(v.players[r.by].name)} pilló a ${esc(v.players[r.seat].name)}${trick}`;
}
// limit hands get a big stamp with their kanji faint behind it
const LIMITS = {
  Mangan: '満貫', Haneman: '跳満', Baiman: '倍満', Sanbaiman: '三倍満',
  'Kazoe Yakuman': '数え役満', Yakuman: '役満', '2x Yakuman': '二倍役満',
};
const limitName = (label) => (label === '2x Yakuman' ? 'Doble Yakuman' : label);

// The four seats in wind order on wooden plaques, with what each one got.
function plaquesHTML(v, r, winners) {
  const order = [0, 1, 2, 3].sort((a, b) => v.players[a].wind - v.players[b].wind);
  return order.map((i) => {
    const p = v.players[i];
    const d = r.deltas[i];
    const delta = d ? ` <b class="${d > 0 ? 'pos' : 'neg'}">${d > 0 ? '+' : '−'}${Math.abs(d)}</b>` : '';
    const kind = climateOf(p.streak);
    const card = v.saki && v.saki.picks[i].card;
    return `<div class="plaque${winners.includes(i) ? ' won' : ''}${i === v.seat ? ' me' : ''}"><span class="name">${WIND_ES[p.wind]} · ${esc(p.name)}${kind ? ` <i class="tag streak ${kind}">Racha ${p.streak}</i>` : ''}${card ? ` <i class="tag saki">${esc(cardShort(card))}</i>` : ''}</span><span class="score">${r.scores[i]}${delta}</span></div>`;
  }).join('');
}

function acceptHTML(v, r) {
  // Tōzai: from the bench, the one playing the seat accepts
  if (v.bench) return `<div class="accept waiting">Acepta ${esc(v.players[v.seat].name)}…</div>`;
  if (r.ready[v.seat]) return '<div class="accept waiting">Esperando a los demás…<span class="timer"></span></div>';
  return '<button class="paper act accept" type="button" data-action=\'{"type":"ok"}\'><span class="es">Aceptar</span><span class="jp"><span class="timer"></span> · 確認</span></button>';
}

function stampHTML(name, kanji, cls = '') {
  return `<div class="stamp-big ${cls}"><span class="bgk" aria-hidden="true">${kanji}</span><span class="name">${name}</span></div>`;
}

// What a win is worth, honba apart. Ron (and pao): the hand's value. Self
// draw: what each one pays, "non-dealers/dealer" ("each" for a dealer).
// Results saved before handPoints existed show the old total.
function handValue(w) {
  const s = w.tsumoSplit;
  if (!s) return { big: `${w.handPoints ?? w.points}`, plain: `${w.handPoints ?? w.points}` };
  if (!s.dealer) return { big: `${s.other} <small>cada uno</small>`, plain: `${s.other} cada uno` };
  return { big: `${s.other}/${s.dealer}`, plain: `${s.other}/${s.dealer}` };
}
function honbaText(w) {
  if (!w.honbaPoints) return '';
  return w.tsumoSplit ? `+ ${w.honbaPoints / 3} honba cada uno` : `+ ${w.honbaPoints} honba`;
}

// Score sheet over the top of the screen; the 3D camera frames the winning
// hand and its dora underneath (see table3d.js).
export function resultHTML(v) {
  const r = v.result;
  const round = `${WIND_ES[v.round]} ${v.kyokuNum + 1}${v.honba ? ` · Honba ${v.honba}` : ''}`;
  let body = '';
  let winners = [];
  if (r.type === 'agari') {
    const [w, ...more] = r.wins;
    winners = r.wins.map((x) => x.seat);
    const p = v.players[w.seat];
    const how = w.tsumo ? 'Tsumo' : 'Ron';
    const extra = [w.tsumo ? 'pagan todos' : `Ron a ${esc(v.players[w.from].name)}`];
    if (w.pao !== null) extra.push(`pao: paga ${esc(v.players[w.pao].name)}`);
    // (ura dora is listed even when it adds nothing)
    const shown = w.yaku.filter(([, han]) => han || w.yakuman);
    const yaku = shown.map(([k, han]) => {
      const n = YAKU_NAMES[k] || SAKI_YAKU[k] || [k, k];
      const count = w.yakuman ? '' : ` <em>${han}</em>`;
      return `<li>${n[1]}${count} <small class="jp">${n[0]}</small></li>`;
    }).join('');
    const label = LIMITS[w.label] ? stampHTML(limitName(w.label), LIMITS[w.label], w.yakuman || w.label === 'Kazoe Yakuman' ? 'yakuman' : '') : '';
    body = `<div class="r-head">
        <div class="r-round">${round} · gana ${esc(p.name)} (${WIND_ES[p.wind]})</div>
        <div class="r-hanfu">${w.yakuman ? '' : `<span>${w.han} han</span><span>${w.fu} fu</span>`}<span>${how}</span></div>
        <div class="r-points">${handValue(w).big}${honbaText(w) ? `<span class="r-honba">${honbaText(w)}</span>` : ''}</div>
        <div class="r-sub">${extra.join(' · ')}</div>${resultSakiHTML(v, w)}
        ${more.map((m) => `<div class="r-sub also">También gana ${esc(v.players[m.seat].name)}: ${handValue(m).plain}${honbaText(m) ? ` ${honbaText(m)}` : ''}${m.label ? ` · ${limitName(m.label)}` : ''}</div>`).join('')}
      </div>
      ${label ? `<div class="r-streak" aria-hidden="true"></div>${label}` : ''}
      <ul class="r-yaku${shown.length > 4 ? ' many' : ''}">${yaku}</ul>`;
  } else {
    const n = DRAW_NAMES[r.reason] || [r.reason, r.reason];
    const name = { exhaustive: 'Empate', nagashi: 'Nagashi Mangan', kyuushu: 'Nueve terminales', suufon: 'Cuatro vientos', suucha: 'Cuatro riichi', suukaikan: 'Cuatro kanes', sanchahou: 'Triple ron', chombo: 'Chombo' }[r.reason] || n[1];
    const why = {
      exhaustive: 'Se acabó la pared', nagashi: 'Descartes solo de terminales y honores',
      kyuushu: `${r.seat !== undefined ? esc(v.players[r.seat].name) : 'Un jugador'} anuló la mano`,
      suufon: 'Los cuatro descartaron el mismo viento', suucha: 'Los cuatro declararon riichi',
      suukaikan: 'Cuatro kanes de jugadores distintos', sanchahou: 'Tres jugadores hicieron ron',
      chombo: r.reason === 'chombo' ? chomboWhy(v, r) : '',
    }[r.reason] || '';
    winners = r.nagashi || [];
    let list = '';
    if (r.reason === 'exhaustive' || r.reason === 'nagashi') {
      list = `<ul class="r-yaku">${v.players.map((pl, i) => {
        const t = r.tenpai.includes(i);
        return `<li>${esc(pl.name)} <em>${t ? 'Tenpai' : 'Noten'}</em> <small class="jp">${t ? '聴牌' : '不聴'}</small>${r.nagashi && r.nagashi.includes(i) ? ' <small class="note">nagashi mangan</small>' : ''}</li>`;
      }).join('')}</ul>`;
    }
    if (r.reason === 'chombo') list = `<p class="r-chombo">Paga un mangan y la mano se vuelve a jugar.</p>`;
    if (r.reason === 'kyuushu' && r.hand) list = `<div class="r-hand">${r.hand.map((x) => tile(x)).join('')}</div>`;
    body = `<div class="r-head">
        <div class="r-round">${round} · sin ganador</div>
        <div class="r-hanfu"><span>${why}</span></div>
      </div>
      <div class="r-streak" aria-hidden="true"></div>${stampHTML(name, n[0], 'draw')}
      ${list}`;
  }
  return `<div class="r-sheet">
      <div class="r-glow" aria-hidden="true"></div>
      ${body}
    </div>
    <div class="r-bottom">${resultBloodHTML(v)}${plaquesHTML(v, r, winners)}${acceptHTML(v, r)}</div>`;
}

// Teammate's hand: docked at the side of the screen next to the teammate's
// seat on wide screens, else a collapsible strip on top.
export function renderPartner(v, ui) {
  const panel = document.getElementById('partner');
  const p = v.partner;
  // shown once the deal is over and the dealer can make the first discard,
  // and only while the hand is being played
  const dealing = ui.introActive || Date.now() < (ui.introUntil || 0);
  const shown = !!p && !['end', 'result', 'coin'].includes(v.phase) && !dealing;
  panel.classList.toggle('hidden', !shown);
  document.getElementById('game').classList.toggle('with-partner', shown);
  if (!shown) return;
  const open = ui.partnerOpen;
  panel.classList.toggle('open', open);
  const name = v.players[p.seat].name;
  // (Tōzai: from the bench, the hand of my pair, the one I will play)
  setHTML(document.getElementById('partner-toggle'), `<span class="es">${p.bench ? 'Mano de tu pareja · juega' : 'Mano de tu compañero'}</span><span class="jp">相方手牌</span><b>${esc(name)}</b>`);
  document.getElementById('partner-toggle').setAttribute('aria-expanded', String(open));
  const items = p.hand.map((id) => ({ key: String(id), html: tile(id, { attrs: `data-id="${id}"` }) }));
  // the slot for the drawn tile is always kept, so the row (centred on the
  // screen) does not shift each time the teammate draws
  items.push({ key: 'gap', html: '<span class="gap"></span>' });
  items.push(p.drawn !== null
    ? { key: String(p.drawn), html: tile(p.drawn, { attrs: `data-id="${p.drawn}"` }) }
    : { key: 'slot', html: '<span class="tile slot" aria-hidden="true"></span>' });
  const hand = document.getElementById('partner-hand');
  reconcile(hand, items);
  for (const el of hand.querySelectorAll('.tile')) el.classList.toggle('asked', Number(el.dataset.id) === p.myRequest);
  // "no riichi" for my teammate, this hand (a bot obeys, a person is told)
  const nr = document.getElementById('partner-noriichi');
  nr.setAttribute('aria-pressed', String(!!p.myNoRiichi));
  nr.classList.toggle('on', !!p.myNoRiichi);
}

// Paper score sheet at the end of the game.
// back: what the button that leaves the sheet says (the town has its own)
// record: the game's record id (#67), for the link to its replay
export function finalHTML(v, room, back = ['Volver al lobby', '退出'], record = null) {
  const fmt = (x) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${Math.abs(Math.round(x * 10) / 10).toFixed(1)}`;
  // blood duel: a column with each one's blood
  const blood = v.final.some((f) => f.blood !== undefined) && !!v.blood;
  const rows = v.final.map((f) => `<span class="rank">${f.rank}.º</span>
      <span class="who">${esc(f.name)}${f.seat === v.seat ? ` <small>(${v.relay ? 'tu pareja' : 'tú'})</small>` : ''}</span>
      <span class="num">${f.score}</span>
      <span class="num ${f.points >= 0 ? 'pos' : 'neg'}">${fmt(f.points)}</span>${blood ? finalBloodCell(f) : ''}`).join('');
  const uma = (v.config && v.config.uma) || [20, 10, -10, -20];
  const umaText = uma.map((x) => `${x > 0 ? '+' : '−'}${Math.abs(x)}`).join('/');
  // oka: what the four put in above the return goes to the first (none
  // when they start with the return, as with the Saki cards)
  const ret = (v.config && v.config.targetScore) || 30000;
  const oka = ((ret - ((v.config && v.config.startScore) || 25000)) * 4) / 1000;
  const okaText = `${oka ? `oka +${oka} al primero · ` : ''}retorno ${ret.toLocaleString('es')}`;
  let teams = '';
  if (v.players.every((p) => p.team)) {
    // by teams, or Tōzai by sides: each one's points summed (Tōzai: the
    // rows are the pairs, named in the results)
    const tozai = !!v.relay;
    const ids = tozai ? ['E', 'W'] : ['N', 'S'];
    const sum = Object.fromEntries(ids.map((t) => [t, 0]));
    for (const f of v.final) sum[v.players[f.seat].team] += f.points;
    const myTeam = v.players[v.seat].team;
    const [a, b] = ids;
    const win = sum[a] === sum[b] ? null : sum[a] > sum[b] ? a : b;
    const label = { N: 'Equipo Norte', S: 'Equipo Sur', E: 'Bando Este', W: 'Bando Oeste' };
    const names = (t) => v.final.filter((f) => v.players[f.seat].team === t).sort((x, y) => x.seat - y.seat).map((f) => esc(f.name)).join(' · ');
    teams = `<div class="teamres">${ids.map((t) => `<div class="${t === win ? 'won' : ''} ${t === myTeam ? 'mine' : ''}">
        <b>${label[t]}${t === myTeam ? ` <small>(tu ${tozai ? 'bando' : 'equipo'})</small>` : ''}</b><span class="names">${names(t)}</span>
        <span class="num ${sum[t] >= 0 ? 'pos' : 'neg'}">${fmt(sum[t])}</span></div>`).join('')}</div>
      <p class="team-verdict">${win ? `¡Gana el ${label[win]}!` : `Empate entre ${tozai ? 'bandos' : 'equipos'}`}</p>`;
  }
  const where = room && !room.startsWith('bots-') ? ` · sala «${esc(room)}»` : ' · práctica';
  const last = v.final[v.final.length - 1];
  return `<div class="room-fx" aria-hidden="true"><span class="smoke"></span></div>
    <div class="f-sheet crumpled">
      <i class="tack" aria-hidden="true"></i>
      <span class="stamp-win" aria-hidden="true">Gana<i>勝</i></span>
      <span class="f-iou" aria-hidden="true"><b>Vale</b> · ${esc(last.name)} paga<i class="thumb"></i></span>
      <div class="f-head"><span class="f-title">Resultados <span class="jp">成績表</span></span><span class="f-where">Fin de la partida · al Este${where}</span></div>
      ${teams}
      <div class="f-grid${blood ? ' with-blood' : ''}">
        <span class="th">Puesto</span><span class="th">Jugador</span><span class="th num">Puntos</span><span class="th num">Resultado</span>${blood ? '<span class="th num">Sangre</span>' : ''}
        ${rows}
      </div>
      <p class="f-note">Uma ${umaText} · ${okaText} · resultado en miles${blood ? ` · sangre: ${v.blood.rate} cc por cada 1000 (los resultados negativos se pagan en sangre)` : ''}</p>
    </div>
    <div class="f-actions">${record ? `<a class="paper" href="repeticion.html?partida=${esc(record)}" target="_blank" rel="noopener"><span class="es">Ver la repetición</span><span class="jp">牌譜</span></a>` : ''}<button class="paper" type="button" data-ui="lobby"><span class="es">${back[0]}</span><span class="jp">${back[1]}</span></button></div>`;
}
