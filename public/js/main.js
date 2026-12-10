import {
  renderPartner, showCallouts, clearCallouts, resultHTML, finalHTML, detectTileset, actionsHTML, tile,
} from './render.js';
import { sortTiles, YAKU_NAMES } from './shared/tiles.js';
import { climateOf } from './shared/streak.js';
import { CHARACTERS, characterId } from './shared/characters.js';
import { newModelsOn, setNewModels } from './models.js';
import { bloodStage } from './shared/blood.js';
import {
  BLOOD_OPTIONS, bloodButtons, bloodLabel, bloodTag, roundBloodHTML, coinHTML, showCoinTosses, applyBloodScreen, machineHTML,
} from './blood-ui.js';
import { CHEAT_OPTIONS, cheatButtons, trayHTML, orugaHTML, cheatNews } from './cheats-ui.js';
import { initReports, noteView } from './report.js';
import {
  CARD_OPTIONS, cardsButtons, cardsLabel, pickHTML, pickClick, sakiTrayHTML, sakiViewHTML, trayClick, sakiTag, roundSakiHTML,
  sakiNews, showSakiFlash, openReference,
} from './saki-ui.js';
import {
  RELAY_OPTIONS, PAIR_NAME, SIDE_JP, relayButtons, relayTag, relayInfoHTML, benchNoteHTML, showRelayFlash,
} from './relay-ui.js';

const $ = (s) => document.querySelector(s);
const store = {
  get(k) {
    try { return localStorage.getItem(k); } catch { return null; }
  },
  set(k, v) {
    try { localStorage.setItem(k, v); } catch { /* storage unavailable */ }
  },
};

function newToken() {
  const a = new Uint8Array(16);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Time per action presets (server/handler.js TIME_PRESETS)
const TIMINGS = {
  fast: ['Rápido', '3 s + 5 s'],
  normal: ['Normal', '5 s + 10 s'],
  slow: ['Lento', '10 s + 20 s'],
  free: ['Sin límite', ''],
};
// The wall (server/handler.js WALLS): the usual one, or the fluid wall experiment
const WALLS = {
  normal: ['Normal', ''],
  yakuman: ['Muro fluido', 'siempre un yakuman'],
};
const wallLabel = (w) => `${WALLS[w][0]}${WALLS[w][1] ? ` · ${WALLS[w][1]}` : ''}`;
const wallButtons = (current) => Object.entries(WALLS).map(([id, [name, note]]) =>
  `<button type="button" class="chalk-opt" data-wall="${id}" aria-pressed="${id === current}">${name}${note ? ` <small>${note}</small>` : ''}</button>`).join('');
// The tiles (server/handler.js TILE_SETS): the usual ones, or Washizu
const TILE_SETS = {
  normal: ['Normales', ''],
  washizu: ['Washizu', 'tres de cada cuatro, de vidrio'],
};
const tilesLabel = (t) => `${TILE_SETS[t][0]}${TILE_SETS[t][1] ? ` · ${TILE_SETS[t][1]}` : ''}`;
const tilesButtons = (current) => Object.entries(TILE_SETS).map(([id, [name, note]]) =>
  `<button type="button" class="chalk-opt" data-tiles="${id}" aria-pressed="${id === current}">${name}${note ? ` <small>${note}</small>` : ''}</button>`).join('');
const timingLabel = (t) => `${TIMINGS[t][0]}${TIMINGS[t][1] ? ` · ${TIMINGS[t][1]}` : ''}`;
const timingButtons = (current) => Object.entries(TIMINGS).map(([id, [name, secs]]) =>
  `<button type="button" class="chalk-opt" data-timing="${id}" aria-pressed="${id === current}">${name}${secs ? ` <small>${secs}</small>` : ''}</button>`).join('');

const characterButtons = (current) => CHARACTERS.map((c) =>
  `<button type="button" class="char-opt" data-character="${c.id}" aria-pressed="${c.id === current}" title="${c.about}"><img src="img/personajes/${c.id}.png" alt=""><span>${c.name}</span></button>`).join('');

const token = store.get('mj.token') || newToken();
store.set('mj.token', token);

const state = {
  room: store.get('mj.room') || 'publica',
  // lobby choice: 'classic', 'teams', 'tozai', 'practice' (against bots) or
  // 'city' (the town, where a game against bots starts at a table)
  mode: ['teams', 'tozai', 'practice', 'city'].includes(store.get('mj.mode')) ? store.get('mj.mode') : 'classic',
  // Bot 1 in practice: a rival ('none'), the teammate ('teams') or the
  // relief of my pair in Tōzai ('tozai'); '1' was the old "teams" checkbox
  practiceMate: { 1: 'teams', teams: 'teams', tozai: 'tozai' }[store.get('mj.practiceMate')] || 'none',
  // Tōzai: discards per turn at the seat, when opening a room or in practice
  relay: RELAY_OPTIONS.includes(Number(store.get('mj.relay'))) ? Number(store.get('mj.relay')) : 6,
  // level of Bot 1-3, for practice and for filling a room: "n" normal, "h" hard
  botLevels: /^[nh]{3}$/.test(store.get('mj.botLevels') || '') ? store.get('mj.botLevels') : 'nnn',
  timing: TIMINGS[store.get('mj.timing')] ? store.get('mj.timing') : 'normal',
  wall: WALLS[store.get('mj.wall')] ? store.get('mj.wall') : 'normal',
  tiles: TILE_SETS[store.get('mj.tiles')] ? store.get('mj.tiles') : 'normal',
  blood: BLOOD_OPTIONS[store.get('mj.blood')] ? store.get('mj.blood') : 'none',
  // Saki cards (saki-ui.js): not in Tōzai
  cards: CARD_OPTIONS[store.get('mj.cards')] ? store.get('mj.cards') : 'none',
  // modo garito (cheats-ui.js): only for practice games
  cheats: CHEAT_OPTIONS[store.get('mj.cheats')] ? store.get('mj.cheats') : 'none',
  // who I sit at the table as (shared/characters.js)
  character: characterId(store.get('mj.character')),
  name: store.get('mj.name') || '',
  version: -1,
  view: null,
  clockOffset: 0,
  polling: false,
  lastHb: 0,
  busy: false,
  leftFinished: false,
  ui: { partnerOpen: store.get('mj.partnerOpen') !== '0', riichiMode: false, kanSelect: false, chiSelect: false, ponSelect: false, lastEvent: null, autoSort: store.get('mj.autoSort') !== '0', autoWin: false, noCalls: false, autoTsumogiri: false, oneClick: store.get('mj.oneClick') === '1', viewByKey: store.get('mj.viewByKey') === '1', viewKey: store.get('mj.viewKey') || 'KeyV', dblTsumo: store.get('mj.dblTsumo') === '1', rightTsumo: store.get('mj.rightTsumo') === '1', characters: store.get('mj.characters') === '1', bloodFx: store.get('mj.bloodFx') !== '0', cinema: store.get('mj.cinema') !== '0', optKey: '' },
};

async function api(op, extra = {}) {
  const hb = Date.now() - state.lastHb > 4000;
  if (hb) state.lastHb = Date.now();
  const room = state.room;
  const res = await fetch('/api/game', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op, room, token, hb, ...extra }),
  });
  const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  // an answer about a room left meanwhile (sitting down in town, a practice
  // game): it must not put that room's screen back
  if (room !== state.room) return data;
  if (data.error) toast(data.error);
  if (data.now) state.clockOffset = data.now - Date.now();
  // while a discard is on its way, an older poll answer would put the tile back
  const stale = op === 'poll' && state.pending && data.version <= state.pending.version;
  if (!data.same && data.status && !stale) {
    if (op === 'act') state.pending = null;
    apply(data);
  }
  return data;
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 3000);
}

// ------------------------------------------------------------------ flow

function apply(data) {
  if (state.inCity) return; // walking in town: no room to follow
  state.version = data.version;
  state.lastData = data; // for a report (#121)
  if (data.game) noteView(data.game);
  if (data.status === 'finished' && state.leftFinished) {
    showLobby({ queue: [], inQueue: false, room: data.room });
    return;
  }
  if (data.status !== 'finished') state.leftFinished = false;
  if (data.abandoned) {
    showLobby({ queue: [], inQueue: false, room: data.room });
    $('#queue').innerHTML = `Abandonaste la partida en la sala <b>${escapeHTML(data.room)}</b>; sigue en automático. Pulsa <b>Entrar a la sala</b> con esa sala para volver a tu asiento.`;
    return;
  }
  if (data.status === 'lobby' || data.spectator) {
    if (state.view && state.view.final) return; // keep the final screen until dismissed
    showLobby(data);
    return;
  }
  const v = data.game;
  state.view = v;
  showGame(v);
  if (data.status === 'finished') state.polling = false;
}

const TEAM_NAME = { N: 'Norte', S: 'Sur' };
const MODE_LABEL = {
  classic: ['Clásico', '個人戦', 'En la sala', '待合室', 'Los asientos se sortean al empezar'],
  teams: ['Por equipos', '団体戦', 'Elige tu equipo', '組分け', 'Los compañeros se sientan uno al lado del otro'],
  tozai: ['Tōzai', '東西戦', 'Elige tu pareja', '組分け', 'Cada bando se sienta junto; cada asiento lo comparte una pareja'],
};

// Waiting room: the host picks the time per action, the others see it.
function showRoomTiming(data, host) {
  const t = TIMINGS[data.timing] ? data.timing : 'normal';
  setIfChanged($('#w-timing'), host
    ? `<span>Tiempo:</span>${timingButtons(t)}`
    : `<span>Tiempo: <b>${timingLabel(t)}</b></span>`);
  const w = WALLS[data.wall] ? data.wall : 'normal';
  setIfChanged($('#w-wall'), host
    ? `<span>Muro:</span>${wallButtons(w)}`
    : `<span>Muro: <b>${wallLabel(w)}</b></span>`);
  const ts = TILE_SETS[data.tiles] ? data.tiles : 'normal';
  setIfChanged($('#w-tiles'), host
    ? `<span>Fichas:</span>${tilesButtons(ts)}`
    : `<span>Fichas: <b>${tilesLabel(ts)}</b></span>`);
  const bl = BLOOD_OPTIONS[data.blood] ? data.blood : 'none';
  setIfChanged($('#w-blood'), host
    ? `<span>Sangre:</span>${bloodButtons(bl)}`
    : `<span>Sangre: <b>${bloodLabel(bl)}</b></span>`);
  const cd = CARD_OPTIONS[data.cards] ? data.cards : 'none';
  setIfChanged($('#w-cards'), host
    ? `<span>Cartas:</span>${cardsButtons(cd)}`
    : `<span>Cartas: <b>${cardsLabel(cd)}</b></span>`);
  // Tōzai plays without blood or cards, and its host picks the relief
  const tozai = data.mode === 'tozai';
  $('#w-blood').classList.toggle('hidden', tozai);
  $('#w-cards').classList.toggle('hidden', tozai);
  $('#w-relay').classList.toggle('hidden', !tozai);
  const every = data.relayEvery || 6;
  setIfChanged($('#w-relay'), host
    ? `<span>Relevo:</span>${relayButtons(every)}`
    : `<span>Relevo: <b>cada ${every} descartes</b></span>`);
}

// What the table's interface keeps per game, cleared before the next one:
// from the lobby or sitting down at a table in town (#118).
function resetGameUi() {
  // a new game shows its own coins and its own death
  Object.assign(state.ui, { coinSeen: null, deathShown: false });
  applyBloodScreen(null, state.ui);
  if (table3d) table3d.then((t) => t.setBlood(0));
  // automatic play is per hand (sorting is a preference and stays); the
  // event ids start again, so the calls already made are caught up with
  Object.assign(state.ui, { autoWin: false, noCalls: false, autoTsumogiri: false, autoHand: null, lastEvent: null, relayN: null });
  Object.assign(state.ui, { sakiSel: null, sakiOpen: null, facedownMode: false, swapSelect: false });
  showAutoButtons();
  clearCallouts($('#hud3d'));
}

function showLobby(data) {
  state.view = null;
  resetGameUi();
  $('#game').classList.add('hidden');
  $('#lobby').classList.remove('hidden');
  hideModal();
  const q = $('#queue');
  const inRoom = !!data.inQueue;
  $('#lobby').classList.toggle('waiting', inRoom);
  $('#entry').classList.toggle('hidden', inRoom);
  $('#waiting').classList.toggle('hidden', !inRoom);
  $('#queue-hint').classList.add('hidden');
  if (data.spectator) {
    // it can be watched, late and with every hand open (#67)
    const watch = data.watchDelay ? ` O <a href="repeticion.html?sala=${encodeURIComponent(data.room)}" target="_blank" rel="noopener">mírala</a> con ${Math.round(data.watchDelay / 60000) || 1} min de retraso.` : '';
    q.innerHTML = `Hay una partida en curso en la sala «${escapeHTML(data.room)}» (${data.names.map(escapeHTML).join(', ')}). Prueba otro nombre de sala.${watch}`;
    return;
  }
  if (!inRoom) {
    const n = data.queue ? data.queue.length : 0;
    q.textContent = n ? `${n}/${data.size || 4} en la sala «${data.room}»` : '';
    $('#queue-hint').classList.toggle('hidden', !n);
    return;
  }
  q.textContent = '';
  const players = data.queue;
  const me = players.find((p) => p.you);
  const tozai = data.mode === 'tozai';
  const teams = data.mode === 'teams' || tozai;
  const size = data.size || 4;
  const [modeName, modeJp, title, titleJp, felt] = MODE_LABEL[data.mode] || MODE_LABEL.classic;
  $('#w-room').textContent = data.room;
  $('#waiting .w-mode').textContent = modeName;
  $('#waiting .w-jp').textContent = modeJp;
  $('#w-title').textContent = title;
  $('#w-title-jp').textContent = titleJp;
  $('#w-felt-note').textContent = felt;
  $('#waiting .teams').classList.toggle('hidden', !teams || tozai);
  $('#waiting .pairs').classList.toggle('hidden', !tozai);
  $('#ready').classList.toggle('hidden', !teams);
  // seats around the drawing of the table: Norte at the bottom and right,
  // Sur at the top and left (teammates sit side by side)
  const seats = [...document.querySelectorAll('#waiting .w-seat')];
  const plate = (p, team) => {
    if (!p) return `<span class="free">Asiento libre${team ? ` · ${TEAM_NAME[team]}` : ''}</span>`;
    const status = teams ? (p.ready ? '<i class="ok">listo</i>' : '<i>esperando</i>') : '';
    const duel = p.duelist ? '<small class="duel">血 duelista</small>' : '';
    const face = p.character && state.ui.characters ? `<img src="img/personajes/${characterId(p.character)}.png" alt="">` : '';
    return `${face}<span class="who">${team ? `<em class="tags"><b>${TEAM_NAME[team]}</b>${duel}</em>` : ''}<span>${escapeHTML(p.name)}${p.you ? ' <small>(tú)</small>' : ''}</span></span>${status}`;
  };
  if (tozai) {
    // a pair in each seat: Este at the bottom and right, Oeste at the top
    // and left; the one who plays first, then the relief
    ['E1', 'E2', 'W1', 'W2'].forEach((pair, i) => {
      const members = pairMembers(players, pair);
      seats[i].className = `w-seat pair ${members.length ? `t${pair[0]}` : 'empty'}`;
      const names = members.map((p) => `<span>${escapeHTML(p.name)}${p.you ? ' <small>(tú)</small>' : ''}${p.relief ? ' <small>relevo</small>' : ''}</span>`).join('');
      const ready = members.length === 2 && members.every((p) => p.ready);
      setIfChanged(seats[i], members.length
        ? `<span class="who"><em class="tags"><b>${PAIR_NAME[pair].join(' · ')}</b></em>${names}</span>${ready ? '<i class="ok">listos</i>' : `<i>${members.length}/2</i>`}`
        : `<span class="free">Pareja libre · ${PAIR_NAME[pair].join(' · ')}</span>`);
    });
  } else if (teams) {
    const n = players.filter((p) => p.team === 'N');
    const so = players.filter((p) => p.team === 'S');
    [[n[0], 'N'], [n[1], 'N'], [so[0], 'S'], [so[1], 'S']].forEach(([p, t], i) => {
      seats[i].className = `w-seat ${p ? `t${t}` : 'empty'}`;
      setIfChanged(seats[i], plate(p, t));
    });
  } else {
    seats.forEach((el, i) => {
      const p = players[i];
      el.className = `w-seat${p ? '' : ' empty'}`;
      setIfChanged(el, plate(p));
    });
  }
  // the room knows my character (an old tab may have joined with another)
  if (me && me.character) state.character = me.character;
  setIfChanged($('#w-char'), characterButtons(state.character));
  $('#w-char').classList.toggle('off', !state.ui.characters);
  showRoomTiming(data, !!(me && me.host));
  // the host can start right away, with bots in the empty seats
  $('#fill').classList.toggle('hidden', !(me && me.host && players.length < size));
  if (!teams) {
    $('#start').classList.add('hidden');
    $('#unassigned').innerHTML = `En la sala (${players.length}/${size}): ${players.map((p) => escapeHTML(p.name) + (p.you ? ' (tú)' : '')).join(', ')}`;
    $('#w-hint').textContent = me && me.host
      ? 'La partida empieza sola al llegar el cuarto jugador (los asientos se sortean), o puedes empezar ya con bots en los asientos libres.'
      : 'La partida empieza sola al llegar el cuarto jugador; los asientos se sortean.';
    return;
  }
  if (tozai) {
    showPairs(players, me);
    const all = players.length === 8 && ['E1', 'E2', 'W1', 'W2'].every((x) => pairMembers(players, x).length === 2) && players.every((p) => p.ready);
    $('#start').classList.toggle('hidden', !me.host);
    $('#start').disabled = !all;
    let hint;
    if (!me.team) hint = 'Elige una pareja. El primero que entra a una pareja empieza jugando; el otro es su relevo.';
    else if (players.length < 8) hint = `Esperando jugadores (${players.length}/8), o empieza ya con bots en los lugares libres.`;
    else if (!all) hint = 'Esperando a que los ocho estén listos, dos por pareja.';
    else hint = me.host ? '¡Todo listo! Pulsa Comenzar.' : 'Cuando los ocho estén listos, el anfitrión empieza la partida.';
    $('#w-hint').textContent = hint;
    return;
  }
  const row = (p) => `<li class="${p.ready ? 'ready' : ''}">${escapeHTML(p.name)}${p.you ? ' <small>(tú)</small>' : ''}${p.host ? ' <span class="badge">anfitrión</span>' : ''}${p.duelist ? ' <span class="duel-tag" title="Sangra por el equipo">duelista</span>' : ''}</li>`;
  // blood duel: each team says who bleeds for it (the other one supports)
  const bloodOn = (BLOOD_OPTIONS[data.blood] ? data.blood : 'none') !== 'none';
  for (const team of ['N', 'S']) {
    const box = document.querySelector(`.team[data-team="${team}"]`);
    const members = players.filter((p) => p.team === team);
    box.querySelector('ul').innerHTML = members.map(row).join('') + '<li class="empty">— libre —</li>'.repeat(2 - members.length);
    const btn = box.querySelector('button');
    btn.classList.toggle('hidden', me.team === team || members.length >= 2);
    box.classList.toggle('mine', me.team === team);
    box.querySelector('[data-duelist]').classList.toggle('hidden', !(bloodOn && me.team === team && !me.duelist));
  }
  const loose = players.filter((p) => !p.team);
  $('#unassigned').innerHTML = loose.length ? `Sin equipo: ${loose.map((p) => escapeHTML(p.name) + (p.you ? ' (tú)' : '')).join(', ')}` : '';
  const ready = $('#ready');
  ready.textContent = me.ready ? 'No estoy listo' : 'Estoy listo';
  ready.disabled = !me.team;
  const all = players.length === 4 && players.filter((p) => p.team === 'N').length === 2 && players.every((p) => p.ready);
  $('#start').classList.toggle('hidden', !me.host);
  $('#start').disabled = !all;
  let hint;
  if (!me.team) hint = 'Elige un equipo.';
  else if (players.length < 4) hint = `Esperando jugadores (${players.length}/4).`;
  else if (!all) hint = 'Esperando a que los cuatro estén listos, dos por equipo.';
  else hint = me.host ? '¡Todo listo! Pulsa Comenzar.' : 'Cuando los cuatro estén listos, el anfitrión empieza la partida.';
  $('#w-hint').textContent = hint;
}

// Tōzai: the members of a pair, the one who plays first ahead
const pairMembers = (players, pair) => players.filter((p) => p.team === pair).sort((a, b) => Number(a.relief) - Number(b.relief));

// Tōzai: the four pairs of the waiting room, two by side.
function showPairs(players, me) {
  const box = ['E1', 'E2', 'W1', 'W2'].map((pair) => {
    const members = pairMembers(players, pair);
    const rows = members.map((p) => `<li class="${p.ready ? 'ready' : ''}">${escapeHTML(p.name)}${p.you ? ' <small>(tú)</small>' : ''}${p.host ? ' <span class="badge">anfitrión</span>' : ''} <small>${p.relief ? 'relevo' : 'titular'}</small></li>`).join('');
    const mine = me.team === pair;
    return `<section class="team pair side-${pair[0]}${mine ? ' mine' : ''}" data-pair="${pair}">
      <h3>${PAIR_NAME[pair].join(' · ')} <span class="jp">${SIDE_JP[pair[0]]}</span></h3>
      <ul>${rows}${'<li class="empty">— libre —</li>'.repeat(2 - members.length)}</ul>
      <button class="paper${mine || members.length >= 2 ? ' hidden' : ''}" type="button" data-join-pair="${pair}">Unirse</button>
      <span class="here">Estás aquí</span>
    </section>`;
  }).join('');
  setIfChanged($('#waiting .pairs'), box);
  const loose = players.filter((p) => !p.team);
  $('#unassigned').innerHTML = loose.length ? `Sin pareja: ${loose.map((p) => escapeHTML(p.name) + (p.you ? ' (tú)' : '')).join(', ')}` : '';
  const ready = $('#ready');
  ready.textContent = me.ready ? 'No estoy listo' : 'Estoy listo';
  ready.disabled = !me.team;
}

function escapeHTML(s) {
  return String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function showGame(v) {
  $('#lobby').classList.add('hidden');
  $('#game').classList.remove('hidden');
  const ui = state.ui;
  // R, C and D last one hand: left on, D would throw away the first tile of
  // the next hand before the player even looks at it
  const handKey = `${v.round}-${v.kyokuNum}-${v.honba}`;
  if (ui.autoHand !== handKey) {
    if (ui.autoHand) Object.assign(ui, { autoWin: false, noCalls: false, autoTsumogiri: false });
    ui.autoHand = handKey;
    showAutoButtons();
  }
  const optKey = v.options ? `${v.phase}:${v.events.length ? v.events[v.events.length - 1].id : 0}:${v.options.kind}` : '';
  if (optKey !== ui.optKey) {
    ui.optKey = optKey;
    ui.riichiMode = ui.kanSelect = ui.chiSelect = ui.ponSelect = ui.facedownMode = ui.swapSelect = false;
  }
  // the deal's end (server clock): the teammate's hand and the Saki pick
  // sheet wait for it
  if (v.intro) {
    ui.introUntil = Date.now() + v.intro.left;
    clearTimeout(ui.introTimer);
    ui.introTimer = setTimeout(() => {
      if (!state.view) return;
      if (state.view.phase === 'pick') showGame(state.view);
      else renderPartner(state.view, state.ui);
    }, v.intro.left + 50);
  }
  renderHud(v, ui);
  ensure3d().then((t) => {
    if (state.view !== v) return;
    t.update(v, ui);
  });
  const hallucinate = !!(ui.bloodFx && !reducedMotion() && v.blood);
  if (table3d) table3d.then((t) => t.setBlood(hallucinate ? stageOf(v) : 0));
  // entering a game (a reload, joining or coming back to a room) catches up
  // with its recent events without shouting the calls made before
  if (ui.lastEvent === null) ui.lastEvent = Math.max(0, ...v.events.map((e) => e.id));
  // modo garito: my tricks and every accusation, told as they happen;
  // Saki cards: each ability as it fires
  if (v.cheats || v.saki) {
    const news = [];
    for (const e of v.events) {
      if (e.id <= ui.lastEvent) continue;
      const n = v.cheats ? cheatNews(v, e) : sakiNews(v, e);
      if (n) news.push(n);
    }
    if (news.length) toast(news.join(' · '));
  }
  showSakiFlash($('#hud3d'), v, ui);
  $('#m-saki').classList.toggle('hidden', !v.saki);
  showCallouts($('#hud3d'), v, ui);
  showRelayFlash($('#hud3d'), v, ui);
  showCoinTosses(v, ui);
  applyBloodScreen(v, ui, { effects: ui.bloodFx });
  renderPartner(v, ui);
  // A win first plays its reveal before the score screen opens, and an
  // exhaustive draw first lays the hands down (tenpai face up, noten face
  // down).
  const res = v.phase === 'result' ? v.result : null;
  const revealed = res && (res.type === 'agari' || (res.type === 'draw' && !res.abortive));
  const winKey = revealed ? `${v.round}-${v.kyokuNum}-${v.honba}` : null;
  if (winKey && ui.winStarted !== winKey) {
    ui.winStarted = winKey;
    const finish = () => {
      if (ui.winDone === winKey) return;
      ui.winDone = winKey;
      hideDoraBanner();
      if (state.view) showGame(state.view);
    };
    // safety net in case the reveal never reports back (in a blood duel
    // it may end with the blood drawing cinematic, #112)
    setTimeout(finish, v.blood ? 25000 : 17000);
    ui.winFinish = finish;
  }
  const holdModal = winKey && ui.winDone !== winKey;
  if (holdModal) hideModal();
  else if (v.phase === 'result' && v.result) showModal(resultHTML(v), 'result');
  else if (v.phase === 'coin') showModal(coinHTML(v), 'coin');
  else if (v.phase === 'end' && v.final) showModal(finalHTML(v, state.room, citySeat() ? ['Volver al pueblo', '街へ'] : undefined, state.lastData && state.lastData.record), 'final');
  else hideModal();

  autoPlay(v, ui);
  tick();
}

// Automatic play, toggled from the sidebar on the left edge as in Mahjong
// Soul: R wins as soon as possible, C passes chi/pon/kan on the others'
// discards (my own kan, riichi or tsumo are untouched), D discards every
// drawn tile. All three together play like a riichi. Each decision is acted
// on once; the three switch off when a new hand starts. A (auto sort) is on
// top of them and stays.
function autoPlay(v, ui) {
  const o = v.options;
  // the coin is always the player's own call
  if (!o || o.kind === 'coin' || o.kind === 'pick' || state.busy || ui.autoKey === ui.optKey) return;
  const act = (action) => {
    ui.autoKey = ui.optKey;
    send(action);
  };
  if (o.kind === 'response') {
    // (Saki cards: an extra turn is my own decision, like my kan or riichi;
    // only with automatic discards on is it taken by itself)
    if (o.extra) {
      if (ui.autoTsumogiri) act({ type: 'extra' });
      return;
    }
    // (Saki cards: Sumire's ron on the previous discard is a win too)
    if (o.ron || o.ronPrev !== undefined) {
      if (ui.autoWin) act({ type: o.ron ? 'ron' : 'ronPrev' });
    } else if (ui.noCalls) act({ type: 'pass' });
    return;
  }
  if (o.tsumo) {
    // without automatic wins the choice stays with the player
    if (ui.autoWin) act({ type: 'tsumo' });
    return;
  }
  if (ui.autoTsumogiri && v.drawn !== null && o.discard.includes(v.drawn)) {
    const key = ui.optKey;
    ui.autoKey = key;
    // let the drawn tile land in the hand first
    setTimeout(() => {
      if (ui.optKey !== key || !state.view) return;
      if (state.busy) ui.autoKey = null;
      else discard(v.drawn);
    }, 350);
  }
}

// the sidebar shows only the letters until its arrow opens it
$('#hud3d .auto-toggle').addEventListener('click', (e) => {
  const open = $('#hud3d .autobar').classList.toggle('open');
  e.currentTarget.setAttribute('aria-expanded', String(open));
  e.currentTarget.setAttribute('aria-label', open ? 'Ocultar los nombres' : 'Mostrar los nombres');
});

function showAutoButtons() {
  for (const b of document.querySelectorAll('#hud3d [data-auto]')) b.setAttribute('aria-pressed', String(!!state.ui[b.dataset.auto]));
}
for (const b of document.querySelectorAll('#hud3d [data-auto]')) {
  b.addEventListener('click', () => {
    const key = b.dataset.auto;
    state.ui[key] = !state.ui[key];
    showAutoButtons();
    if (key === 'autoSort') {
      store.set('mj.autoSort', state.ui.autoSort ? '1' : '0');
      if (table3d) table3d.then((t) => t.setAutoSort(state.ui.autoSort));
      return;
    }
    // a pending decision is taken right away
    state.ui.autoKey = null;
    if (state.view) autoPlay(state.view, state.ui);
  });
}
showAutoButtons();

// ------------------------------------------------------------------ 3D view

// The 3D renderer (three.js) is downloaded when the first game starts.
let table3d = null;
// The table draws only while the game screen is on screen: in the menu and
// in town it would pile frames up in the GPU's queue and freeze the next
// game (#72).
const gameOnScreen = (t) => t.setActive(!$('#game').classList.contains('hidden'));
new MutationObserver(() => {
  if (table3d) table3d.then(gameOnScreen);
}).observe($('#game'), { attributes: true, attributeFilter: ['class'] });
function ensure3d() {
  if (!table3d) {
    table3d = import('./three3d/table3d.js').then((m) => {
      const t = m.createTable3D($('#stage3d'), {
        // a click on one of my 3D hand tiles
        onPick: (id) => discard(id),
        // a click on a Saki card lying on the felt: it opens beside the tray
        onSakiCard: (abs) => {
          state.ui.sakiOpen = state.ui.sakiOpen === abs ? null : abs;
          if (state.view) showGame(state.view);
        },
      });
      t.setCallouts([...document.querySelectorAll('#hud3d .callout')]);
      t.setOneClick(state.ui.oneClick);
      t.setViewByKey(state.ui.viewByKey);
      t.setAutoSort(state.ui.autoSort);
      t.setCinema(state.ui.cinema && !reducedMotion());
      // during a cinematic the HUD keeps only what is needed to act
      t.onCinema((on) => {
        $('#hud3d').classList.toggle('cinema', on);
        // (the blood drawing plays after the win's dora count, #112)
        if (on) hideDoraBanner();
      });
      t.onIntro(({ active }) => {
        // a new hand: nothing of the last one's reveal stays on screen
        if (active) hideDoraBanner();
        $('#hud3d').classList.toggle('intro', active);
        state.ui.introActive = active;
        if (!active) catMayVisit(t);
        if (state.view) renderPartner(state.view, state.ui);
        // (the Saki pick sheet waits for the deal to end)
        if (!active && state.view && state.view.phase === 'pick') showGame(state.view);
      });
      // the top band folds away while the camera shows the whole table
      t.onView((name) => {
        $('#game').classList.toggle('v-overview', name === 'overview' || name === 'free');
      });
      t.setCharacters(state.ui.characters);
      gameOnScreen(t);
      t.onPoints(({ open }) => {
        if (open) return;
        $('#scores3d').classList.add('hidden');
        $('#hud3d').classList.remove('points');
      });
      t.onWin(({ phase, result }) => {
        if (phase === 'dora') showDoraBanner(result);
        if (phase !== 'done') return;
        // the banner belongs to the reveal only, even one that was replayed
        hideDoraBanner();
        if (state.ui.winFinish) state.ui.winFinish();
      });
      return t;
    });
  }
  return table3d;
}

// ------------------------------------------------------- the menu's parlour
// The menu's background (#138): the parlour in 3D with the table empty
// (three3d/lobby3d.js). It loads once the page is up (three.js is the same
// file the table uses later) and draws only while the menu is on screen;
// the waiting room keeps its own floor. Until it is drawn, and without
// WebGL, the wall in style.css stays.
let lobby3d = null;
const menuOnScreen = () => {
  const l = $('#lobby').classList;
  return !l.contains('hidden') && !l.contains('waiting');
};
// where the empty table goes when the menu and the house rules stand side
// by side: in the gap between them, or under the rules if it is too narrow
function tableSpot() {
  const e = $('#entry').getBoundingClientRect();
  const r = $('#lobby .house-rules').getBoundingClientRect();
  if (!e.width || !r.width || r.left < e.right) return null;
  if (r.left - e.right >= 200) return { x: (e.right + r.left) / 2, width: r.left - e.right };
  return { x: (r.left + r.right) / 2, y: (r.bottom + window.innerHeight) / 2, width: r.width };
}
function lobbyBackdrop() {
  if (!lobby3d) {
    if (!menuOnScreen()) return;
    lobby3d = import('./three3d/lobby3d.js')
      .then((m) => m.createLobby3D($('#lobby3d'), {
        anchor: tableSpot,
        // (on a narrow screen the menu covers the table: no need to move)
        still: reducedMotion() || window.matchMedia('(max-width: 900px)').matches,
        onReady: () => $('#lobby').classList.add('lit3d'),
        // the lamp stutters: the menu's papers dip with the room
        onDip: (d) => $('#lobby').style.setProperty('--dip', d),
      }))
      .catch(() => null); // no WebGL: the wall stays
  }
  lobby3d.then((b) => b && b.show(menuOnScreen()));
}
new MutationObserver(lobbyBackdrop).observe($('#lobby'), { attributes: true, attributeFilter: ['class'] });
setTimeout(lobbyBackdrop, 300);

const setIfChanged = (el, html) => {
  if (el._h !== html) {
    el._h = html;
    el.innerHTML = html;
  }
};

// Dora count shown during the 3D win reveal: indicators, ura and the han
// each kind adds for the (first) winner.
function showDoraBanner(result) {
  const w = result.wins[0];
  const han = (k) => (w.yaku.find(([y]) => y === k) || [k, 0])[1];
  const group = (label, ids, n) => `<div class="dgroup"><span class="dl">${label}</span>${ids.map((id) => tile(id)).join('')}<b>${n}</b></div>`;
  let html = group('Dora <i class="jp">ドラ</i>', result.dora, han('dora'));
  if (w.ura && w.ura.length) html += group('Ura <i class="jp">裏ドラ</i>', w.ura, han('ura'));
  if (han('aka')) html += `<div class="dgroup"><span class="dl">Rojas <i class="jp">赤ドラ</i></span><b>${han('aka')}</b></div>`;
  const el = $('#dora3d');
  el.innerHTML = html;
  el.classList.remove('hidden');
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
}
function hideDoraBanner() {
  $('#dora3d').classList.add('hidden');
}

// The three opponents along the top band: a framed portrait (it hides the
// chair) over a wooden plaque with wind, name, tags and score; left =
// kamicha, centre = toimen, right = shimocha. The frame shows a silhouette
// on the player's own colour. Playing with characters (state.ui.characters)
// the rivals sit at the 3D table and the styles drop the frames
// (#game.chars): only the plaques stay.
const WIND_ES = ['Este', 'Sur', 'Oeste', 'Norte'];
// "Racha 3" in the colour of its climate, once a streak shows
function streakTag(p) {
  const kind = climateOf(p.streak);
  return kind ? `<i class="tag streak ${kind}">Racha ${p.streak}</i>` : '';
}

// Fluid wall: on the plaque of the player it feeds, the yakuman it is
// bringing and how many tiles are still to come
function fluidTag(v, abs) {
  const f = v.fluid;
  if (!f || f.seat !== abs) return '';
  const name = (YAKU_NAMES[f.yakuman] || [])[1] || f.yakuman;
  return `<i class="tag fluid">Muro: ${name}${f.left ? ` · faltan ${f.left}` : ''}</i>`;
}

const BACKDROP = [['#7d7842', '#5f5b31'], ['#8a7a52', '#64583a'], ['#6f7a5a', '#4f573e'], ['#7a5a52', '#57403a']];
const SILHOUETTE = '<svg viewBox="0 0 200 140" aria-hidden="true"><ellipse cx="100" cy="52" rx="30" ry="36"/><path d="M14 140 C 22 96, 60 84, 100 84 C 140 84, 178 96, 186 140 Z"/></svg>';
function portraitsHTML(v) {
  return [3, 2, 1].map((r) => {
    const abs = (v.seat + r) % 4;
    const p = v.players[abs];
    const [a, b] = BACKDROP[abs];
    const turn = v.turn === abs && v.phase === 'turn';
    const tags = [
      // (shown in the plaque only when playing with characters: no frame then)
      p.bot ? `<i class="tag bot">${p.level === 'hard' ? 'bot difícil' : 'bot'}</i>` : '',
      p.riichi ? '<i class="tag riichi">Riichi</i>' : '',
      streakTag(p),
      fluidTag(v, abs),
      bloodTag(v, abs),
      sakiTag(v, abs),
      v.partner && v.partner.seat === abs ? '<i class="tag mate">compañero</i>' : '',
      // Tōzai: my side, and who comes in at each seat
      v.relay && p.team === v.players[v.seat].team ? '<i class="tag mate" title="Tu bando">bando</i>' : '',
      relayTag(v, abs),
      p.abandoned ? '<i class="tag off">abandonó</i>' : !p.online ? '<i class="tag off">sin conexión</i>' : '',
      turn ? '<i class="tag turn">su turno</i>' : '',
    ].join('');
    const pos = ['', 'right', 'top', 'left'][r];
    return `<div class="seatcard ${pos}${turn ? ' turn' : ''}">
      <div class="frame" style="--a:${a};--b:${b}">${SILHOUETTE}${p.bot ? `<span class="bot">${p.level === 'hard' ? 'bot difícil' : 'bot'}</span>` : ''}</div>
      <div class="plaque"><span class="wind${abs === v.dealer ? ' oya' : ''}">${WIND_ES[p.wind]}</span><b>${escapeHTML(p.name)}</b>${tags}<span class="score">${p.score}</span></div>
      ${machineHTML(v, abs)}
    </div>`;
  }).join('');
}

// Paper chit with the round, sticks on the table, wall and my own score.
function roundInfoHTML(v) {
  const me = v.players[v.seat];
  return `<span class="round">${WIND_ES[v.round] || '?'} ${v.kyokuNum + 1}${v.honba ? ` <small>· Honba ${v.honba}</small>` : ''}</span>
    <span>Depósitos ${v.kyoutaku} · Quedan ${v.wallLeft}</span>
    <span>Tú: <b class="${v.seat === v.dealer ? 'oya' : ''}">${WIND_ES[me.wind]}</b> · ${me.score}${streakTag(me) ? ` ${streakTag(me)}` : ''}</span>${v.wallMode === 'yakuman' ? `
    <span>Muro fluido${fluidTag(v, v.seat) ? ` ${fluidTag(v, v.seat)}` : ''}</span>` : ''}${v.tiles === 'washizu' ? `
    <span>Washizu · se ven tus fichas de vidrio</span>` : ''}${roundBloodHTML(v)}${relayInfoHTML(v)}${roundSakiHTML(v)}`;
}

// The table's scores as seen from my seat: me at the bottom, the others in
// their places (left = kamicha, top = toimen, right = shimocha), with the
// gap to my score.
function scoresHTML(v) {
  const me = v.players[v.seat];
  const POS = ['bottom', 'right', 'top', 'left'];
  const cards = [0, 1, 2, 3].map((r) => {
    const abs = (v.seat + r) % 4;
    const p = v.players[abs];
    const diff = p.score - me.score;
    const gap = r === 0 ? '' : `<small class="${diff > 0 ? 'up' : diff < 0 ? 'down' : ''}">${diff > 0 ? '+' : diff < 0 ? '−' : '±'}${Math.abs(diff)}</small>`;
    return `<div class="sc ${POS[r]}${r === 0 ? ' me' : ''}">
      <em class="${abs === v.dealer ? 'oya' : ''}">${WIND_ES[p.wind]}</em>
      <b>${escapeHTML(p.name)}</b><span>${p.score}</span>${gap}</div>`;
  }).join('');
  return `${cards}<div class="sc mid">${WIND_ES[v.round] || '?'} ${v.kyokuNum + 1}<small>Honba ${v.honba} · Depósitos ${v.kyoutaku} · arrastra un palito para moverlo; mantenlo presionado para mover su grupo · toca fuera para cerrar</small></div>`;
}

function togglePoints() {
  if (!table3d) return;
  table3d.then((t) => {
    if (t.pointsOpen()) {
      t.closePoints();
      return;
    }
    const v = state.view;
    if (!v) return;
    if (t.openPoints(v, () => {
      $('#scores3d').innerHTML = scoresHTML(state.view || v);
      $('#scores3d').classList.remove('hidden');
    })) $('#hud3d').classList.add('points');
  });
}
$('#hud3d .points-btn').addEventListener('click', togglePoints);
$('#scores3d').addEventListener('click', togglePoints);

// Buttons, timer and notices over the 3D canvas (the hand itself is 3D, see
// three3d/hand3d.js).
function renderHud(v, ui) {
  const hud = $('#hud3d');
  setIfChanged(hud.querySelector('.portraits'), portraitsHTML(v));
  setIfChanged(hud.querySelector('.roundinfo'), roundInfoHTML(v));
  setIfChanged(hud.querySelector('.actions'), actionsHTML(v, ui));
  // modo garito: the tray of tricks, and the caterpillar's picker while it can be played
  if (ui.oruga && !(v.cheats && v.cheats.can.oruga)) ui.oruga = null;
  if (ui.accusing && !['turn', 'response'].includes(v.phase)) ui.accusing = false;
  setIfChanged(hud.querySelector('.tricks'), trayHTML(v, ui));
  setIfChanged(hud.querySelector('.oruga-slot'), orugaHTML(v, ui));
  // Saki cards: the pick sheet, then the cards of the table
  setIfChanged(hud.querySelector('.saki-slot'), pickHTML(v, ui));
  setIfChanged(hud.querySelector('.saki-tray'), sakiTrayHTML(v, ui));
  setIfChanged(hud.querySelector('.saki-view-slot'), sakiViewHTML(v, ui));
  setIfChanged(hud.querySelector('.furiten-slot'), v.furiten ? '<span class="furiten">Furiten <i class="jp">振聴</i></span>' : '');
  const asks = [];
  if (v.relay) {
    // Tōzai: on the bench I am told so; playing, my relief may ask
    if (v.bench) asks.push(benchNoteHTML(v));
    else {
      const mate = escapeHTML(v.relay.seats[v.seat].bench);
      if (v.partnerRequest !== null) asks.push(`<span>${mate} te pide</span>${tile(v.partnerRequest)}`);
      if (v.partnerNoRiichi && !v.players[v.seat].riichi) asks.push(`<span class="no-riichi">${mate}: no riichi <i class="jp">立直禁止</i></span>`);
    }
  } else if (v.partner) {
    const mate = escapeHTML(v.players[v.partner.seat].name);
    if (v.partnerRequest !== null) asks.push(`<span>${mate} te pide</span>${tile(v.partnerRequest)}`);
    if (v.partnerNoRiichi && !v.players[v.seat].riichi) asks.push(`<span class="no-riichi">Compañero: no riichi <i class="jp">立直禁止</i></span>`);
  }
  setIfChanged(hud.querySelector('.ask'), asks.join(''));
}

// kind: 'result' (sheet over the 3D table) or 'final' (the score sheet)
function showModal(html, kind) {
  const m = $('#modal');
  m.className = kind;
  setIfChanged(m, html);
}

function hideModal() {
  $('#modal').className = 'hidden';
}

// A discard shows at once: the predicted table (the tile out of the hand and
// in the pond) is drawn right away and the server's answer replaces it; if
// the server refuses, its answer puts the tile back.
function predictDiscard(v, tile, riichi, facedown) {
  const p = structuredClone(v);
  const me = p.players[p.seat];
  p.hand = sortTiles([...p.hand, ...(p.drawn !== null ? [p.drawn] : [])].filter((t) => t !== tile));
  me.discards = [...me.discards, { tile, tsumogiri: p.drawn === tile, riichi, called: false, ...(facedown ? { facedown: true } : {}) }];
  me.handCount = p.hand.length;
  me.hasDrawn = false;
  p.drawn = null;
  p.options = null;
  return p;
}

function discard(tile) {
  const v = state.view;
  const riichi = !!state.ui.riichiMode;
  const o = v && v.options;
  if (state.busy || !o || o.kind !== 'turn' || !(riichi ? o.riichi : o.discard).includes(tile)) return;
  // Saki cards: a face-down discard, chosen or forced
  const facedown = !riichi && !!((state.ui.facedownMode && o.facedown) || o.facedownOnly);
  state.pending = { version: state.version };
  // the prediction becomes the view on screen (the 3D table only draws the
  // current view), until the server's answer replaces it
  state.view = predictDiscard(v, tile, riichi, facedown);
  showGame(state.view);
  send(riichi ? { type: 'riichi', tile } : facedown ? { type: 'discard', tile, facedown: true } : { type: 'discard', tile }).catch(() => {
    toast('Sin conexión, la ficha vuelve a tu mano');
  }).finally(() => {
    // no usable answer (network error): back to the last real table
    if (state.pending) {
      state.pending = null;
      state.view = v;
      showGame(v);
    }
  });
}

async function send(action) {
  if (state.busy) return;
  state.busy = true;
  try {
    await api('act', { action });
  } finally {
    state.busy = false;
  }
}

let pollRun = 0; // a loop stopped and started again must not leave two running
async function pollLoop() {
  if (state.polling) return;
  state.polling = true;
  const run = ++pollRun;
  while (state.polling && run === pollRun) {
    try {
      if (!state.busy) await api('poll', { since: state.version });
    } catch {
      toast('Sin conexión, reintentando…');
    }
    const wait = state.view && state.view.phase !== 'end' ? 700 : 1500;
    await new Promise((r) => setTimeout(r, wait));
  }
}

// ----------------------------------------------------------------- timer

function tick() {
  const v = state.view;
  const els = document.querySelectorAll('.timer');
  if (!v || !v.clock || v.clock.auto) {
    els.forEach((e) => { e.textContent = ''; });
    return;
  }
  const c = v.clock;
  if (c.deadline === null) {
    // no time limit in this room
    els.forEach((e) => { e.textContent = '∞'; e.classList.remove('low'); });
    return;
  }
  // (a clock that has not started yet, during the deal or a riichi's
  // cinematic, shows its whole time)
  const now = Math.max(Date.now() + state.clockOffset, c.start);
  const left = Math.max(0, c.deadline - now);
  let text;
  if (v.phase === 'result' || v.phase === 'pick') text = `${Math.ceil(left / 1000)}s`;
  else {
    const base = c.start + c.turnMs - now;
    text = base > 0 ? `${Math.ceil(base / 1000)} + ${Math.ceil(c.bank / 1000)}` : `${Math.ceil(left / 1000)}`;
    els.forEach((e) => e.classList.toggle('low', base <= 0));
  }
  els.forEach((e) => { e.textContent = text; });
}
setInterval(tick, 250);

// ---------------------------------------------------------------- layout

function layout() {
  const size = Math.min(window.innerWidth, window.innerHeight - 4);
  document.documentElement.style.setProperty('--u', `${size / 100}px`);
}
window.addEventListener('resize', () => {
  layout();
  if (state.view) renderPartner(state.view, state.ui);
});
layout();

// ---------------------------------------------------------------- events

document.addEventListener('click', (e) => {
  const v = state.view;
  const ui = state.ui;
  const b = e.target.closest('[data-action]');
  if (b) {
    const a = JSON.parse(b.dataset.action);
    if (a.ui) {
      const map = { riichiOn: ['riichiMode', true], riichiOff: ['riichiMode', false], kanOn: ['kanSelect', true], kanOff: ['kanSelect', false], chiOn: ['chiSelect', true], chiOff: ['chiSelect', false], ponOn: ['ponSelect', true], ponOff: ['ponSelect', false], facedownOn: ['facedownMode', true], facedownOff: ['facedownMode', false], swapOn: ['swapSelect', true], swapOff: ['swapSelect', false] };
      const [key, val] = map[a.ui];
      ui[key] = val;
      showGame(v);
    } else send(a);
    return;
  }
  if (v && trickClick(e, v, ui)) return;
  if (v && pickClick(e, v, ui, () => showGame(state.view), send)) return;
  if (v && trayClick(e, v, ui, () => showGame(state.view))) return;
  const u = e.target.closest('[data-ui="lobby"]');
  if (u) {
    if (backToTown()) return;
    state.view = null;
    state.version = -1;
    state.leftFinished = true;
    hideModal();
    showLobby({ queue: [], inQueue: false, room: state.room });
    pollLoop();
  }
});

// Modo garito: a click in the tray of tricks or in the caterpillar's picker.
function trickClick(e, v, ui) {
  const redraw = () => showGame(state.view);
  const cheat = e.target.closest('[data-cheat]');
  if (cheat) {
    if (cheat.dataset.cheat === 'oruga') {
      ui.oruga = ui.oruga ? null : { take: null, give: null };
      ui.accusing = false;
      redraw();
    } else {
      if (cheat.dataset.cheat === 'tsumikomi') toast('Dados cargados: tu muro se arma en la próxima mano');
      send({ type: 'cheat', kind: cheat.dataset.cheat });
    }
    return true;
  }
  const acc = e.target.closest('[data-accuse]');
  if (acc) {
    const what = acc.dataset.accuse;
    if (what === 'on' || what === 'off') {
      ui.accusing = what === 'on';
      ui.oruga = null;
      redraw();
    } else {
      ui.accusing = false;
      send({ type: 'accuse', target: Number(what) });
    }
    return true;
  }
  const take = e.target.closest('[data-oruga-take]');
  const give = e.target.closest('[data-oruga-give]');
  if ((take || give) && ui.oruga) {
    if (take) ui.oruga.take = Number(take.dataset.orugaTake);
    if (give) ui.oruga.give = Number(give.dataset.orugaGive);
    redraw();
    return true;
  }
  const go = e.target.closest('[data-oruga]');
  if (go) {
    const pick = ui.oruga;
    ui.oruga = null;
    if (go.dataset.oruga === 'go' && pick) send({ type: 'cheat', kind: 'oruga', take: pick.take, give: pick.give });
    else redraw();
    return true;
  }
  return false;
}

// Joining a room, or a practice room of my own against the bots.
$('#join').addEventListener('click', async () => {
  const name = $('#name').value.trim();
  if (!name) {
    toast('Escribe tu nombre');
    $('#name').focus();
    return;
  }
  if (state.mode === 'city') {
    state.name = name;
    store.set('mj.name', name);
    openCity();
    return;
  }
  const practice = state.mode === 'practice';
  const mode = practice ? ({ teams: 'teams', tozai: 'tozai' }[state.practiceMate] || 'classic') : state.mode;
  const room = practice
    ? `bots-${{ teams: 't', tozai: 'z' }[mode] || 'c'}-${token.slice(0, 10)}`
    : $('#room').value.trim().toLowerCase() || 'publica';
  state.name = name;
  state.room = room;
  store.set('mj.name', name);
  store.set('mj.room', room);
  if (!practice) $('#room').value = room;
  state.lastHb = 0;
  await api('join', { name, mode, levels: botLevels(), timing: state.timing, wall: state.wall, tiles: state.tiles, blood: state.blood, cheats: practice ? state.cheats : 'none', cards: mode === 'tozai' ? 'none' : state.cards, relay: state.relay, character: state.character });
  pollLoop();
});

$('#leave').addEventListener('click', () => api('leave'));

document.querySelectorAll('[data-join-team]').forEach((b) => b.addEventListener('click', () => api('team', { team: b.dataset.joinTeam })));
$('#waiting .pairs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-join-pair]');
  if (b) api('team', { team: b.dataset.joinPair });
});
$('#w-relay').addEventListener('click', (e) => {
  const b = e.target.closest('[data-relay]');
  if (b && b.getAttribute('aria-pressed') !== 'true') api('relay', { relay: Number(b.dataset.relay) });
});
$('#ready').addEventListener('click', () => api('ready', { ready: $('#ready').textContent === 'Estoy listo' }));
document.querySelectorAll('[data-duelist]').forEach((b) => b.addEventListener('click', () => api('duelist')));
$('#start').addEventListener('click', () => api('start'));
$('#fill').addEventListener('click', () => api('fill', { levels: botLevels() }));

// Teammate's hand: click a tile to ask for it (click again to cancel).
$('#partner-hand').addEventListener('click', (e) => {
  const t = e.target.closest('.tile[data-id]');
  const v = state.view;
  if (!t || !v || !v.partner) return;
  const id = Number(t.dataset.id);
  api('request', { tile: v.partner.myRequest === id ? null : id });
});
$('#partner-noriichi').addEventListener('click', () => {
  const v = state.view;
  if (!v || !v.partner) return;
  api('request', { noRiichi: !v.partner.myNoRiichi });
});
$('#partner-toggle').addEventListener('click', () => {
  state.ui.partnerOpen = !state.ui.partnerOpen;
  store.set('mj.partnerOpen', state.ui.partnerOpen ? '1' : '0');
  if (state.view) renderPartner(state.view, state.ui);
});

// Discard style: click to pick a tile up and again to discard it (the
// default), or a single click.
// Shortcuts (off by default; kept in the browser): a double click off my
// hand tiles, or a right click anywhere, discards the drawn tile on my turn
// and passes on a chi, pon or kan offer (never on a ron: that one stays a
// button press, a pass there would also make me furiten).
for (const [id, key, name] of [['#dbltsumo', 'dblTsumo', 'mj.dblTsumo'], ['#righttsumo', 'rightTsumo', 'mj.rightTsumo']]) {
  $(id).checked = state.ui[key];
  $(id).addEventListener('change', (e) => {
    state.ui[key] = e.target.checked;
    store.set(name, state.ui[key] ? '1' : '0');
  });
}
function tsumogiri() {
  const v = state.view;
  const o = v && v.options;
  if (!o) return;
  if (o.kind === 'turn' && v.drawn !== null) discard(v.drawn);
  // (the quick pass never turns down a Saki extra turn by accident)
  else if (o.kind === 'response' && !o.ron && o.ronPrev === undefined && !o.extra) send({ type: 'pass' });
}
$('#stage3d').addEventListener('dblclick', (e) => {
  if (!state.ui.dblTsumo || !table3d) return;
  table3d.then((t) => {
    if (!t.overHandTile(e)) tsumogiri();
  });
});
$('#stage3d').addEventListener('contextmenu', (e) => {
  if (!state.ui.rightTsumo) return;
  e.preventDefault();
  tsumogiri();
});

// Camera by key (off by default; kept in the browser): the mouse no longer
// switches between the player view and the whole table, the chosen key does.
const keyLabel = (code) => code.replace(/^Key|^Digit/, '').replace(/^Arrow/, 'Flecha ').replace('Space', 'Espacio');
$('#viewkey').checked = state.ui.viewByKey;
$('#viewkey-name').textContent = keyLabel(state.ui.viewKey);
$('#viewkey').addEventListener('change', (e) => {
  state.ui.viewByKey = e.target.checked;
  store.set('mj.viewByKey', state.ui.viewByKey ? '1' : '0');
  if (table3d) table3d.then((t) => t.setViewByKey(state.ui.viewByKey));
});
let choosingKey = false;
$('#viewkey-set').addEventListener('click', () => {
  choosingKey = true;
  $('#viewkey-name').textContent = '…';
});
document.addEventListener('keydown', (e) => {
  if (choosingKey) {
    e.preventDefault();
    choosingKey = false;
    if (e.code !== 'Escape') {
      state.ui.viewKey = e.code;
      store.set('mj.viewKey', e.code);
    }
    $('#viewkey-name').textContent = keyLabel(state.ui.viewKey);
    return;
  }
  if (!state.ui.viewByKey || e.code !== state.ui.viewKey || e.repeat || !table3d) return;
  if (e.target.closest('input, textarea, select') || $('#game').classList.contains('hidden')) return;
  e.preventDefault();
  table3d.then((t) => t.toggleView());
});

// the blood duel's effects (paleness, hallucinations, heartbeat): on by
// default, never with reduced motion
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// how far gone I am (shared/blood.js bloodStage), for the 3D table
function stageOf(v) {
  if (!v.blood || !v.blood.duelists.includes(v.seat)) return 0;
  return v.blood.dead.includes(v.seat) ? 3 : bloodStage(v.blood.lost[v.seat]);
}
$('#s-bloodfx').checked = state.ui.bloodFx;
$('#s-bloodfx').addEventListener('change', (e) => {
  state.ui.bloodFx = e.target.checked;
  store.set('mj.bloodFx', state.ui.bloodFx ? '1' : '0');
  if (state.view) showGame(state.view);
});

// the riichi cinematic (#108): on by default, never with reduced motion
$('#s-cinema').checked = state.ui.cinema;
$('#s-cinema').addEventListener('change', (e) => {
  state.ui.cinema = e.target.checked;
  store.set('mj.cinema', state.ui.cinema ? '1' : '0');
  if (table3d) table3d.then((t) => t.setCinema(state.ui.cinema && !reducedMotion()));
});

$('#oneclick').checked = state.ui.oneClick;
$('#oneclick').addEventListener('change', (e) => {
  state.ui.oneClick = e.target.checked;
  store.set('mj.oneClick', state.ui.oneClick ? '1' : '0');
  if (table3d) table3d.then((t) => t.setOneClick(state.ui.oneClick));
});

// ------------------------------------------------------------------ menu

function setMenu(open) {
  $('#menu-panel').classList.toggle('hidden', !open);
  $('#menu-btn').setAttribute('aria-expanded', String(open));
}
$('#menu-btn').addEventListener('click', () => setMenu($('#menu-panel').classList.contains('hidden')));
document.addEventListener('click', (e) => {
  if (!e.target.closest('#menu')) setMenu(false);
});

// Settings: one sheet, opened from the main menu and from ☰ in a game.
// Every control saves itself in the browser as it changes (see above).
function openSettings() {
  // A and the teammate's row can also change from the game itself
  $('#s-autosort').checked = state.ui.autoSort;
  $('#s-partner').checked = state.ui.partnerOpen;
  $('#settings-dialog').showModal();
}
$('#settings-link').addEventListener('click', (e) => {
  e.preventDefault();
  openSettings();
});
$('#m-settings').addEventListener('click', () => {
  setMenu(false);
  openSettings();
});
$('#s-autosort').addEventListener('change', (e) => {
  state.ui.autoSort = e.target.checked;
  store.set('mj.autoSort', state.ui.autoSort ? '1' : '0');
  showAutoButtons();
  if (table3d) table3d.then((t) => t.setAutoSort(state.ui.autoSort));
});
$('#s-partner').addEventListener('change', (e) => {
  state.ui.partnerOpen = e.target.checked;
  store.set('mj.partnerOpen', state.ui.partnerOpen ? '1' : '0');
  if (state.view) renderPartner(state.view, state.ui);
});

$('#rules-link').addEventListener('click', (e) => {
  e.preventDefault();
  $('#rules-dialog').showModal();
});
$('#m-rules').addEventListener('click', () => {
  setMenu(false);
  $('#rules-dialog').showModal();
});
// Saki cards: every card of the deck (from the game's menu or the lobby)
$('#m-saki').addEventListener('click', () => {
  setMenu(false);
  openReference(state.view);
});
$('#cards-ref').addEventListener('click', (e) => {
  e.preventDefault();
  openReference(null);
});

const canFullscreen = !!document.documentElement.requestFullscreen;
if (!canFullscreen) $('#m-full').classList.add('hidden');
$('#m-full').addEventListener('click', () => {
  setMenu(false);
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen().catch(() => {});
});
document.addEventListener('fullscreenchange', () => {
  $('#m-full').textContent = document.fullscreenElement ? 'Salir de pantalla completa' : 'Pantalla completa';
});

$('#m-abandon').addEventListener('click', async () => {
  setMenu(false);
  const v = state.view;
  const botRoom = state.room.startsWith('bots-');
  if (v && v.phase !== 'end') {
    const msg = botRoom
      ? '¿Abandonar la partida contra los bots? La partida se termina.'
      : '¿Abandonar la partida? Tu asiento seguirá jugando en automático (tsumogiri) hasta el final. Puedes volver uniéndote otra vez a la misma sala.';
    if (!confirm(msg)) return;
    await api('abandon');
  }
  if (backToTown()) return;
  state.view = null;
  state.version = -1;
  state.leftFinished = v && v.phase === 'end';
  hideModal();
  if (botRoom) {
    state.room = 'publica';
    store.set('mj.room', state.room);
  }
  if (!$('#lobby').classList.contains('hidden')) return;
  showLobby({ queue: [], inQueue: false, room: state.room });
  pollLoop();
});

// Practice needs no room name; it can be played as a team with Bot 1.
function showMode() {
  const practice = state.mode === 'practice';
  const city = state.mode === 'city';
  // (the town needs no room either: its games are against bots)
  $('#entry').classList.toggle('practice', practice || city);
  $('#entry').classList.toggle('city', city);
  // Tōzai: a room of its own, or practice with Bot 1 as my relief
  $('#entry').classList.toggle('tozai', state.mode === 'tozai' || (practice && state.practiceMate === 'tozai'));
  $('#join .es').textContent = city ? 'Ir a la ciudad' : practice ? 'Empezar práctica' : 'Entrar a la sala';
  $('#join .jp').textContent = city ? '街' : practice ? '稽古' : '入場';
}
document.querySelectorAll('input[name="mode"]').forEach((r) => {
  r.checked = r.value === state.mode;
  r.addEventListener('change', () => {
    state.mode = r.value;
    store.set('mj.mode', state.mode);
    showMode();
  });
});
// Each bot is normal or hard; a click switches it.
const botLevels = () => [...state.botLevels].map((c) => (c === 'h' ? 'hard' : 'normal'));
function showBotLevels() {
  document.querySelectorAll('.bot-level').forEach((b) => {
    const hard = state.botLevels[b.dataset.bot - 1] === 'h';
    b.setAttribute('aria-pressed', String(hard));
    b.querySelector('b').textContent = hard ? 'difícil' : 'normal';
  });
}
document.querySelectorAll('.bot-level').forEach((b) => b.addEventListener('click', () => {
  const i = b.dataset.bot - 1;
  const l = [...state.botLevels];
  l[i] = l[i] === 'h' ? 'n' : 'h';
  state.botLevels = l.join('');
  store.set('mj.botLevels', state.botLevels);
  showBotLevels();
}));
showBotLevels();

// Time per action: sent when opening a room or a practice game; in the
// waiting room the host changes the room's.
function showTiming() {
  setIfChanged($('#timing-opts'), timingButtons(state.timing));
}
$('#timing-opts').addEventListener('click', (e) => {
  const b = e.target.closest('[data-timing]');
  if (!b) return;
  state.timing = b.dataset.timing;
  store.set('mj.timing', state.timing);
  showTiming();
});
$('#w-timing').addEventListener('click', (e) => {
  const b = e.target.closest('[data-timing]');
  if (b && b.getAttribute('aria-pressed') !== 'true') api('timing', { timing: b.dataset.timing });
});
showTiming();

// The wall: sent like the time; in the waiting room the host changes it.
function showWall() {
  setIfChanged($('#wall-opts'), wallButtons(state.wall));
}
$('#wall-opts').addEventListener('click', (e) => {
  const b = e.target.closest('[data-wall]');
  if (!b) return;
  state.wall = b.dataset.wall;
  store.set('mj.wall', state.wall);
  showWall();
});
$('#w-wall').addEventListener('click', (e) => {
  const b = e.target.closest('[data-wall]');
  if (b && b.getAttribute('aria-pressed') !== 'true') api('wall', { wall: b.dataset.wall });
});
showWall();

// The tiles: sent like the wall; in the waiting room the host changes them.
function showTiles() {
  setIfChanged($('#tiles-opts'), tilesButtons(state.tiles));
}
$('#tiles-opts').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tiles]');
  if (!b) return;
  state.tiles = b.dataset.tiles;
  store.set('mj.tiles', state.tiles);
  showTiles();
});
$('#w-tiles').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tiles]');
  if (b && b.getAttribute('aria-pressed') !== 'true') api('tiles', { tiles: b.dataset.tiles });
});
showTiles();

// The blood duel: sent like the tiles; in the waiting room the host changes it.
function showBlood() {
  setIfChanged($('#blood-opts'), bloodButtons(state.blood));
}
$('#blood-opts').addEventListener('click', (e) => {
  const b = e.target.closest('[data-blood]');
  if (!b) return;
  state.blood = b.dataset.blood;
  store.set('mj.blood', state.blood);
  showBlood();
});
$('#w-blood').addEventListener('click', (e) => {
  const b = e.target.closest('[data-blood]');
  if (b && b.getAttribute('aria-pressed') !== 'true') api('blood', { blood: b.dataset.blood });
});
showBlood();

// Saki cards: sent like the blood; in the waiting room the host changes them.
function showCards() {
  setIfChanged($('#cards-opts'), cardsButtons(state.cards));
}
$('#cards-opts').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cards]');
  if (!b) return;
  state.cards = b.dataset.cards;
  store.set('mj.cards', state.cards);
  showCards();
});
$('#w-cards').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cards]');
  if (b && b.getAttribute('aria-pressed') !== 'true') api('cards', { cards: b.dataset.cards });
});
showCards();

// Modo garito: only for a practice game (sent when it starts).
function showCheats() {
  setIfChanged($('#cheats-opts'), cheatButtons(state.cheats));
}
$('#cheats-opts').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cheats]');
  if (!b) return;
  state.cheats = b.dataset.cheats;
  store.set('mj.cheats', state.cheats);
  showCheats();
});
showCheats();

// My character: sent when joining; in the waiting room a click changes it
// for everyone to see.
function showCharacter() {
  setIfChanged($('#char-opts'), characterButtons(state.character));
  $('#char-about').textContent = `· ${CHARACTERS.find((c) => c.id === state.character).about}`;
}
function pickCharacter(e) {
  const b = e.target.closest('[data-character]');
  if (!b || b.getAttribute('aria-pressed') === 'true') return false;
  state.character = b.dataset.character;
  store.set('mj.character', state.character);
  showCharacter();
  return true;
}
$('#char-opts').addEventListener('click', pickCharacter);
$('#w-char').addEventListener('click', (e) => {
  if (!pickCharacter(e)) return;
  setIfChanged($('#w-char'), characterButtons(state.character));
  api('character', { character: state.character });
});
showCharacter();

// Playing with characters is each player's own choice, for any mode: the
// players sit at the 3D table as characters (and the avatar frames go), or
// the table stays as it always was. Marked in the lobby or in Configuración;
// it can change in the middle of a game.
function showCharactersMode() {
  const on = state.ui.characters;
  $('#with-chars').checked = $('#s-chars').checked = on;
  $('.char-field').classList.toggle('off', !on);
  $('#w-char').classList.toggle('off', !on);
  $('#game').classList.toggle('chars', on);
  if (table3d) table3d.then((t) => t.setCharacters(on));
}
for (const id of ['#with-chars', '#s-chars']) {
  $(id).addEventListener('change', (e) => {
    state.ui.characters = e.target.checked;
    store.set('mj.characters', state.ui.characters ? '1' : '0');
    showCharactersMode();
  });
}
showCharactersMode();

// The new models made with Meshy (js/models.js), a pilot: on, the
// characters that have one wear it (the town, the next time it loads)
$('#s-newmodels').checked = newModelsOn();
$('#s-newmodels').addEventListener('change', (e) => {
  setNewModels(e.target.checked);
  if (table3d) table3d.then((t) => t.refreshCharacters());
});

// Bot 1 in practice: a rival, my teammate (by teams) or my relief (Tōzai).
const MATES = { none: ['Rival', ''], teams: ['De compañero', 'por equipos'], tozai: ['De pareja', 'Tōzai, 8 en la mesa'] };
function showMate() {
  setIfChanged($('#mate-opts'), Object.entries(MATES).map(([id, [name, note]]) =>
    `<button type="button" class="chalk-opt" data-mate="${id}" aria-pressed="${id === state.practiceMate}">${name}${note ? ` <small>${note}</small>` : ''}</button>`).join(''));
}
$('#mate-opts').addEventListener('click', (e) => {
  const b = e.target.closest('[data-mate]');
  if (!b) return;
  state.practiceMate = b.dataset.mate;
  store.set('mj.practiceMate', state.practiceMate);
  showMate();
  showMode();
});
showMate();
// Tōzai: discards per turn at the seat (opening a room or in practice)
function showRelay() {
  setIfChanged($('#relay-opts'), relayButtons(state.relay));
}
$('#relay-opts').addEventListener('click', (e) => {
  const b = e.target.closest('[data-relay]');
  if (!b) return;
  state.relay = Number(b.dataset.relay);
  store.set('mj.relay', String(state.relay));
  showRelay();
});
showRelay();
showMode();

// ------------------------------------------------------------------ city
// Ciudad: a small town in 3D (js/city/). The player picks a character,
// walks from their room down the street to the mahjong parlour and sits at
// a table: that starts a game against three bots in a room of their own,
// like Práctica. When it ends they are back in the parlour where they stood.
let city = null; // the town, once loaded (kept while a game is played)
let cityMap = null;
const CITY_ROOM = `bots-ciudad-${token.slice(0, 10)}`;
// where the player stood when they sat down; kept in the browser so a
// reload in the middle of the game still ends back in town
function citySeat() {
  try { return JSON.parse(store.get('mj.citySeat')); } catch { return null; }
}
const cityHeight = () => {
  const h = Number(new URLSearchParams(location.search).get('res') || store.get('mj.cityRes'));
  return h >= 120 && h <= 1080 ? h : cityMap.render.height;
};
function showCityScreen(walking) {
  $('#lobby').classList.add('hidden');
  $('#game').classList.add('hidden');
  $('#city').classList.remove('hidden');
  $('#city-select').classList.toggle('hidden', walking);
  $('#city .city-hud').classList.toggle('hidden', !walking);
  hideModal();
}
// the opening scene when arriving from the menu: on unless turned off
const cityIntro = () => store.get('mj.cityIntro') !== '0';
// the cat's meow (it talks either way): on unless turned off
const catSound = () => store.get('mj.catSound') !== '0';
function showCitySelect() {
  $('#city-intro-on').checked = cityIntro();
  $('#city-meow-on').checked = catSound();
  const mine = cityMap.characters.includes(state.character) ? state.character : cityMap.characters[0];
  const cast = CHARACTERS.filter((c) => cityMap.characters.includes(c.id));
  setIfChanged($('#city-chars'), cast.map((c) =>
    `<button type="button" class="char-opt" data-character="${c.id}" aria-pressed="${c.id === mine}" title="${c.about}"><img src="img/personajes/${c.id}.png" alt=""><span>${c.name}</span></button>`).join(''));
  $('#city-char-about').textContent = cast.find((c) => c.id === mine).about;
  const h = cityHeight();
  setIfChanged($('#city-res'), cityMap.render.options.map((o) =>
    `<button type="button" class="chalk-opt" data-res="${o}" aria-pressed="${o === h}">${o}p</button>`).join(''));
  return mine;
}
// The town's screen: the character sheet first
async function openCity() {
  state.inCity = true;
  state.polling = false;
  try {
    cityMap ||= await (await import('./city/city.js')).loadMap();
  } catch (e) {
    state.inCity = false;
    toast(e.message);
    pollLoop();
    return;
  }
  showCityScreen(false);
  showCitySelect();
}
// Walking: a new visit from the start, or back where a snapshot says
async function walkCity(resume) {
  showCityScreen(true);
  if (city && resume) {
    city.resumeAt(resume);
    return;
  }
  if (city) city.dispose();
  city = null;
  $('#city-loading').classList.remove('hidden');
  try {
    const { createCity, loadMap } = await import('./city/city.js');
    cityMap ||= await loadMap();
    city = await createCity($('#city'), {
      map: cityMap, character: showCitySelect(), resume, height: cityHeight(), intro: !resume && cityIntro(), sound: catSound(), onSit: sitDown, onExit: leaveCity,
    });
    city.start();
    if (new URLSearchParams(location.search).has('debug')) window.__city = city;
  } catch (e) {
    toast(`No se pudo abrir la ciudad: ${e.message}`);
    leaveCity();
  } finally {
    $('#city-loading').classList.add('hidden');
  }
}
// In a game started in town the cat may climb on the table once the deal
// is over: at most once per game, half the time each hand until it does
// (city/cat.js tableVisit). What was rolled stays in the browser, so a
// reload does not roll a hand again.
async function catMayVisit(t) {
  const v = state.view;
  if (!citySeat() || !v || v.phase === 'end') return;
  try {
    const cat = await import('./city/cat.js');
    cityMap ||= await (await import('./city/city.js')).loadMap();
    if (!cityMap.cat) return;
    let memo = {};
    try { memo = JSON.parse(store.get('mj.cityCat')) || {}; } catch { /* a new game */ }
    const go = cat.tableVisit(memo, `${v.round}-${v.kyokuNum}-${v.honba}`);
    store.set('mj.cityCat', JSON.stringify(memo));
    if (!go) return;
    setTimeout(() => {
      if (!citySeat() || state.ui.introActive || t.catVisiting()) return;
      t.visitCat({
        lines: cat.tableLines(cityMap.cat),
        flyLine: '¡Miaaaau! ¡Haz kaaan…!',
        bubble: $('#hud3d .cat-bubble'),
        sound: catSound(),
      });
    }, 1500 + Math.random() * 4000);
  } catch { /* no cat today */ }
}
// Sitting at a table: a game against three bots, on the usual table
async function sitDown(table, where) {
  store.set('mj.citySeat', JSON.stringify(where));
  store.set('mj.cityCat', '');
  state.inCity = false;
  state.room = CITY_ROOM;
  store.set('mj.room', state.room);
  state.version = -1;
  state.view = null;
  state.leftFinished = false;
  state.lastHb = 0;
  resetGameUi();
  let data;
  try {
    data = await api('join', { name: state.name || 'Jugador', mode: 'classic', levels: botLevels(), timing: state.timing, wall: state.wall, tiles: state.tiles, blood: state.blood, character: where.character });
  } catch {
    data = { error: true };
    toast('Sin conexión: no se pudo empezar la partida');
  }
  if (data.error) {
    backToTown();
    return;
  }
  $('#city').classList.add('hidden');
  pollLoop();
}
// After the game (or abandoning it): the parlour again, same spot. False
// if this game did not start in town.
function backToTown() {
  const where = citySeat();
  if (!where) return false;
  store.set('mj.citySeat', '');
  state.inCity = true;
  state.polling = false;
  state.view = null;
  state.version = -1;
  state.room = 'publica';
  store.set('mj.room', state.room);
  hideModal();
  walkCity(where);
  return true;
}
function leaveCity() {
  if (city) city.dispose();
  city = null;
  state.inCity = false;
  $('#city').classList.add('hidden');
  showLobby({ queue: [], inQueue: false, room: state.room });
  pollLoop();
}
$('#city-chars').addEventListener('click', (e) => {
  const b = e.target.closest('[data-character]');
  if (!b) return;
  state.character = b.dataset.character;
  store.set('mj.character', state.character);
  showCharacter();
  showCitySelect();
});
$('#city-res').addEventListener('click', (e) => {
  const b = e.target.closest('[data-res]');
  if (!b) return;
  store.set('mj.cityRes', b.dataset.res);
  showCitySelect();
});
$('#city-meow-on').addEventListener('change', (e) => store.set('mj.catSound', e.target.checked ? '1' : '0'));
$('#city-intro-on').addEventListener('change', (e) => store.set('mj.cityIntro', e.target.checked ? '1' : '0'));
$('#city-go').addEventListener('click', () => walkCity(null));
$('#city-back').addEventListener('click', leaveCity);
$('#city .city-exit').addEventListener('click', leaveCity);

// ------------------------------------------------------------------ reports (#121)

// Which screen the player is looking at, in words
function screenName() {
  if (!$('#city').classList.contains('hidden')) return $('#city .city-hud').classList.contains('hidden') ? 'ciudad (elegir personaje)' : 'ciudad';
  if (!$('#game').classList.contains('hidden')) return state.view && state.view.final ? 'partida terminada' : 'partida';
  if (!$('#waiting').classList.contains('hidden')) return 'sala de espera';
  return 'menú';
}
// The lines under the screenshot: what the HUD around the table said
function reportCaption(screen) {
  const when = new Date().toLocaleString('es');
  if (screen.startsWith('ciudad')) {
    const zone = $('#city .city-zone').textContent.trim();
    return [`Ciudad${zone ? ` · ${zone}` : ''} · ${when}`];
  }
  const v = state.view;
  if (!v || $('#game').classList.contains('hidden')) return [`${screen} · sala ${state.room} · ${when}`];
  const hand = `${WIND_ES[v.round] || '?'} ${v.kyokuNum + 1}${v.honba ? ` · ${v.honba} honba` : ''} · Depósitos ${v.kyoutaku} · Quedan ${v.wallLeft} · fase ${v.phase}`;
  const people = v.players.map((p, abs) => `${abs === v.seat ? 'Tú' : p.name} (${WIND_ES[p.wind]}${abs === v.dealer ? ', oya' : ''}${p.riichi ? ', riichi' : ''}) ${p.score}`).join(' · ');
  return [`Sala ${state.room} · ${hand} · ${when}`, people];
}
initReports({
  toast,
  getContext: () => {
    const screen = screenName();
    return {
      token,
      name: (state.name || $('#name').value || '').trim(),
      room: state.room,
      // the server adds its copy of the room only if this browser is in it
      inRoom: !screen.startsWith('ciudad'),
      screen,
      // the sheet's subtitle: where it happened
      where: screen === 'partida' && state.view ? `Partida · ${WIND_ES[state.view.round] || '?'} ${state.view.kyokuNum + 1} · quedan ${state.view.wallLeft}` : screen[0].toUpperCase() + screen.slice(1),
      caption: reportCaption(screen),
      mode: state.mode,
      version: state.version,
      options: { timing: state.timing, wall: state.wall, tiles: state.tiles, blood: state.blood, cheats: state.cheats, botLevels: state.botLevels, character: state.character },
      ui: state.ui,
      view: state.view,
      lobby: state.lastData && !state.lastData.game ? state.lastData : null,
      city: city ? city.snapshot() : null,
    };
  },
});

$('#name').value = state.name;
$('#room').value = state.room.startsWith('bots-') ? 'publica' : state.room;

detectTileset().finally(() => {
  // Resume a game in progress for this browser, if any.
  pollLoop();
});
