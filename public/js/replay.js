// Watching a game (#67), on the real 3D table:
//   repeticion.html?partida=<id>  a finished game, hand by hand, with the
//                                  table played again move by move
//                                  (/api/replay), forwards and backwards
//   repeticion.html?sala=<room>   the game being played in a room, late
//                                  (/api/game op 'watch', server/spectate.js)
// Both with the four hands open and the town's black cat commenting
// (shared/commentary.js). The table runs on the page's own clock
// (repeticion.html), as in the animation lab.
import { createTable3D } from './three3d/table3d.js';
import { showCallouts } from './render.js';
import { replaySakiHTML, openPrinted } from './saki-ui.js';
import { describeStep } from './shared/playlog.js';
import { moveLines } from './shared/commentary.js';
import { WIND_KANJI, DRAW_NAMES } from './shared/tiles.js';

const $ = (s) => document.querySelector(s);
const clock = window.replayClock;
const stage = $('#rp-stage');
const params = new URLSearchParams(location.search);
const gameId = params.get('partida');
const roomCode = params.get('sala');
const WIND_ES = ['Este', 'Sur', 'Oeste', 'Norte'];
// the corner of the room the broadcast is seen from (lab.js)
const BROADCAST_CAM = { pos: { x: 30, y: 50, z: 30 }, target: { x: 0, y: -1, z: 0 } };

const store = {
  get(k) {
    try { return localStorage.getItem(k); } catch { return null; }
  },
  set(k, v) {
    try { localStorage.setItem(k, v); } catch { /* storage unavailable */ }
  },
};
// the same token as the game's: a player seated at a table is refused
// when they try to watch it live
function token() {
  let t = store.get('mj.token');
  if (!/^[a-f0-9]{32}$/.test(t || '')) {
    const a = new Uint8Array(16);
    crypto.getRandomValues(a);
    t = [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
    store.set('mj.token', t);
  }
  return t;
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
async function post(url, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (!res.ok && !data.error) data.error = `HTTP ${res.status}`;
  return data;
}
function showError(msg) {
  $('#rp-error').textContent = msg || '';
}

// ----------------------------------------------------------------- looks
const look = {
  seat: 0,
  open: store.get('rp.open') !== '0',
  people: store.get('rp.people') !== '0',
  onlySeat: store.get('rp.onlySeat') === '1',
};
let names = ['', '', '', ''];
let table = null;
let abort = null;
let ui = null;

// a fresh table (the first view it gets is drawn as it is, no animation)
function newTable(firstView) {
  if (table) {
    abort.abort();
    table.destroy();
  }
  abort = new AbortController();
  // (a Saki card on the felt shows as printed)
  table = createTable3D(stage, { signal: abort.signal, onPick: () => {}, onSakiCard: (abs, id) => openPrinted(id) });
  table.setCallouts([...stage.querySelectorAll('.callout')]);
  table.setCinema(true);
  table.onCinema((on) => stage.classList.toggle('cinema', on));
  // the calls already made are not shouted again
  ui = { lastEvent: firstView ? Math.max(0, ...firstView.events.map((e) => e.id)) : 0, coinSeen: null, deathShown: false };
  applyLook();
}

function applyLook() {
  if (!table) return;
  table.setBroadcast(look.open);
  table.showHand(!look.open);
  table.showCharacters(look.people || look.open);
  // the four hands are read from a corner of the room; one seat, from its chair
  table.lockView(look.open ? BROADCAST_CAM : null);
}

function feed(v) {
  table.update(v, ui);
  showCallouts(stage, v, ui);
  showScores(v);
  // Saki cards: the four cards of the hand, each opens as printed
  const cards = replaySakiHTML(v);
  if (cards !== shownCards) {
    shownCards = cards;
    $('#rp-saki').innerHTML = cards;
    $('#rp-saki').classList.toggle('hidden', !cards);
  }
}
let shownCards = '';
$('#rp-saki').addEventListener('click', (e) => {
  const b = e.target.closest('[data-saki-print]');
  if (b) openPrinted(b.dataset.sakiPrint);
});

function showSeats() {
  $('#rp-seats').innerHTML = names.map((n, i) => `<button class="paper" type="button" data-seat="${i}" aria-pressed="${i === look.seat}">${esc(n || `Asiento ${i + 1}`)}</button>`).join('');
}

function showScores(v) {
  $('#rp-scores').innerHTML = v.players.map((p, i) => `<span class="wind">${WIND_KANJI[p.wind]}</span>
    <span class="${i === look.seat ? 'me' : ''} ${p.riichi ? 'riichi' : ''}">${esc(p.name)}</span>
    <span class="num">${p.score}</span>`).join('');
}

function say(lines) {
  $('#rp-say').innerHTML = lines.length ? lines.map((l) => `<p class="${l.kind || ''}">${esc(l.text)}</p>`).join('') : '<p>…</p>';
}

// What the cat says about a step: the move's comment (only the chosen
// seat's, if asked), else the play-by-play of the table (a new hand, a
// win, a draw).
function stepLines(prev, v, comment, mortal) {
  const own = !look.onlySeat || !comment || comment.seat === look.seat;
  const lines = own ? moveLines(comment, names, null) : [];
  if (mortal) {
    const [m] = moveLines(null, names, mortal);
    lines.push({ kind: 'mortal', text: mortal.seat === (comment && comment.seat) ? m.text : `${names[mortal.seat]} · ${m.text}` });
  }
  const plays = describeStep(prev, v).filter((l) => ['hand', 'win', 'draw'].includes(l.kind) || !lines.length);
  return [...plays, ...lines];
}

$('#rp-seats').addEventListener('click', (e) => {
  const b = e.target.closest('[data-seat]');
  if (!b) return;
  look.seat = Number(b.dataset.seat);
  showSeats();
  if (gameId) changeSeat();
  else liveRestart();
});
$('#rp-open').checked = look.open;
$('#rp-people').checked = look.people;
$('#rp-only-seat').checked = look.onlySeat;
$('#rp-open').addEventListener('change', (e) => {
  look.open = e.target.checked;
  store.set('rp.open', look.open ? '' : '0');
  applyLook();
});
$('#rp-people').addEventListener('change', (e) => {
  look.people = e.target.checked;
  store.set('rp.people', look.people ? '' : '0');
  applyLook();
});
$('#rp-only-seat').addEventListener('change', (e) => {
  look.onlySeat = e.target.checked;
  store.set('rp.onlySeat', look.onlySeat ? '1' : '');
  if (gameId && hand) sayStep(cur());
});

// ------------------------------------------------------- a saved game
let game = null;
let hand = null; // { n, seat, steps, length, summary, mjai }
let t0 = 0;
let next = 0; // steps fed to the table so far
let pauseAt = null;
let mortal = {}; // `${n}:${seat}` -> { [step]: decision }
let llm = {}; // n -> text (or null)

const cur = () => Math.max(0, next - 1);
const elapsed = () => clock.t - t0;

function setPaused(p) {
  clock.paused = p;
  $('#rp-play').textContent = p ? '▶ Seguir' : '⏸ Pausa';
}

function handName(h) {
  const label = `${WIND_ES[h.round]} ${h.kyokuNum + 1}${h.honba ? `, ${h.honba} honba` : ''}`;
  const r = h.result;
  if (!r) return label;
  if (r.type === 'agari') return `${label} · ${r.wins.map((w) => `${names[w.seat]} ${w.tsumo ? 'tsumo' : `ron a ${names[w.from]}`} ${w.points}`).join(', ')}`;
  return `${label} · ${(DRAW_NAMES[r.reason] || [, 'empate'])[1]}`;
}

// Go to a step: a fresh table drawn as it was then, which plays on from
// there (and stops before the next move, if asked).
function seekTo(i, { stop = false } = {}) {
  const steps = hand.steps;
  i = Math.max(0, Math.min(steps.length - 1, i));
  newTable(i > 0 ? steps[i - 1].view : null);
  t0 = clock.t - steps[i].at;
  next = i;
  pauseAt = stop ? (steps[i + 1] ? steps[i + 1].at : hand.length) - 1 : null;
  setPaused(false);
}

function nextStep() {
  const steps = hand.steps;
  if (next >= steps.length) return;
  // time jumps to the next move; the table plays it and stops before the one after
  t0 = clock.t - steps[next].at;
  pauseAt = (steps[next + 1] ? steps[next + 1].at : hand.length) - 1;
  setPaused(false);
}

function sayStep(i) {
  const s = hand.steps[i];
  const m = mortal[`${hand.n}:${hand.seat}`];
  const lines = stepLines(i > 0 ? hand.steps[i - 1].view : null, s.view, s.comment, m && m[i]);
  // at the result, the hand's summary
  if (i === hand.steps.length - 1) {
    lines.push(...hand.summary.slice(1).map((text) => ({ kind: 'summary', text })));
    if (llm[hand.n]) lines.push({ kind: 'llm', text: llm[hand.n] });
  }
  say(lines);
}

function frame() {
  if (hand && table) {
    const e = elapsed();
    while (next < hand.steps.length && hand.steps[next].at <= e) {
      feed(hand.steps[next].view);
      sayStep(next);
      if (next === hand.steps.length - 1) askSummary(hand.n);
      next++;
    }
    if (pauseAt !== null && e >= pauseAt && clock.ff <= 0) {
      pauseAt = null;
      setPaused(true);
    }
    if (document.activeElement !== $('#rp-seek')) $('#rp-seek').value = String(Math.min(e, hand.length));
    $('#rp-step').textContent = `jugada ${cur()} de ${hand.steps.length - 1}`;
    $('#rp-prev').disabled = cur() === 0;
    $('#rp-next').disabled = next >= hand.steps.length;
    $('#rp-prev-hand').disabled = hand.n === 0;
    $('#rp-next-hand').disabled = hand.n >= game.hands.length - 1;
  }
  requestAnimationFrame(frame);
}

async function loadHand(n, seat = look.seat, at = 0) {
  showError('');
  const data = await post('/api/replay', { op: 'hand', id: gameId, n, seat });
  if (data.error) return showError(data.error);
  hand = data;
  $('#rp-hand').value = String(n);
  $('#rp-seek').max = String(hand.length);
  showMarks();
  // the hand's mjai log, for mjai-reviewer and the like
  const link = $('#rp-mjai');
  if (link.href) URL.revokeObjectURL(link.href);
  link.href = URL.createObjectURL(new Blob([hand.mjai.map((e) => JSON.stringify(e)).join('\n')], { type: 'application/json' }));
  link.download = `partida-${gameId}-mano-${n + 1}.mjson`;
  link.classList.remove('hidden');
  seekTo(at);
}

function showMarks() {
  const m = mortal[`${hand.n}:${hand.seat}`] || {};
  $('#rp-marks').innerHTML = hand.steps.map((s, i) => {
    const bad = m[i] && m[i].loss >= 0.5;
    return `<i class="${bad ? 'mortal' : ''}" style="left:${(s.at / hand.length) * 100}%"></i>`;
  }).join('');
}

async function changeSeat() {
  const at = cur();
  await loadHand(hand.n, look.seat, at);
}

// Mortal's opinion of the chosen seat's decisions, put on the steps they
// were made at (the step whose move made the event that followed them)
async function askMortal() {
  const key = `${hand.n}:${hand.seat}`;
  if (mortal[key]) return;
  const b = $('#rp-mortal');
  b.disabled = true;
  b.textContent = 'Mortal está pensando…';
  const data = await post('/api/replay', { op: 'mortal', id: gameId, n: hand.n, seat: hand.seat });
  b.disabled = false;
  b.textContent = 'Opinión de Mortal';
  if (!data.decisions) return showError(data.error || 'Mortal no pudo revisar la mano');
  const bySteps = {};
  for (const d of data.decisions) {
    const i = hand.steps.findIndex((s, j) => j > 0 && hand.steps[j - 1].mjai <= d.at && d.at < s.mjai);
    if (i > 0) bySteps[i] = { ...d, seat: hand.seat };
  }
  mortal[key] = bySteps;
  showMarks();
  sayStep(cur());
}

async function askSummary(n) {
  if (n in llm) return;
  llm[n] = null;
  const data = await post('/api/replay', { op: 'summary', id: gameId, n });
  if (data.text) {
    llm[n] = data.text;
    if (hand && hand.n === n && cur() === hand.steps.length - 1) sayStep(cur());
  }
}

async function openGame() {
  $('#rp-saved').classList.remove('hidden');
  $('#rp-mortal').classList.remove('hidden');
  const data = await post('/api/replay', { op: 'game', id: gameId });
  if (data.error) {
    say([{ text: 'Miau… no encuentro esa partida.' }]);
    return showError(data.error);
  }
  game = data.game;
  names = game.players.map((p) => p.name);
  const when = new Date(game.started).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' });
  $('#rp-title').textContent = game.practice ? 'Partida de práctica' : `Partida en «${game.room}»`;
  $('#rp-sub').textContent = `${when} · ${{ teams: 'Por equipos', tozai: 'Tōzai' }[game.mode] || 'Clásico'} · ${game.hands.length} manos · ${game.final ? game.final.map((f) => `${f.rank}.º ${f.name} ${f.points > 0 ? '+' : ''}${f.points}`).join(', ') : ''}`;
  $('#rp-hand').innerHTML = game.hands.map((h) => `<option value="${h.n}">${esc(handName(h))}</option>`).join('');
  showSeats();
  await loadHand(0);
  requestAnimationFrame(frame);
}

$('#rp-hand').addEventListener('change', (e) => loadHand(Number(e.target.value)));
$('#rp-prev-hand').addEventListener('click', () => hand && hand.n > 0 && loadHand(hand.n - 1));
$('#rp-next-hand').addEventListener('click', () => hand && hand.n < game.hands.length - 1 && loadHand(hand.n + 1));
$('#rp-prev').addEventListener('click', () => hand && seekTo(cur() - 1, { stop: true }));
$('#rp-next').addEventListener('click', () => hand && nextStep());
$('#rp-play').addEventListener('click', () => {
  pauseAt = null;
  setPaused(!clock.paused);
});
$('#rp-speed').addEventListener('change', (e) => { clock.speed = Number(e.target.value); });
$('#rp-seek').addEventListener('change', (e) => {
  if (!hand) return;
  const ms = Number(e.target.value);
  let i = 0;
  while (i + 1 < hand.steps.length && hand.steps[i + 1].at <= ms) i++;
  seekTo(i);
});
$('#rp-mortal').addEventListener('click', () => hand && askMortal());
document.addEventListener('keydown', (e) => {
  if (!gameId || !hand || e.target.closest('input, select, textarea')) return;
  if (e.key === ' ') {
    e.preventDefault();
    $('#rp-play').click();
  } else if (e.key === 'ArrowRight') nextStep();
  else if (e.key === 'ArrowLeft') seekTo(cur() - 1, { stop: true });
  else if (e.key === 'PageDown') $('#rp-next-hand').click();
  else if (e.key === 'PageUp') $('#rp-prev-hand').click();
});

// --------------------------------------------------------- live, late
let cursor = null;
let lastLive = null;
let liveRun = 0;

function liveRestart() {
  cursor = null;
  lastLive = null;
  liveRun++;
  pollLive(liveRun);
}

async function pollLive(run) {
  if (run !== liveRun) return;
  let data;
  try {
    data = await post('/api/game', { op: 'watch', room: roomCode, token: token(), seat: look.seat, since: cursor });
  } catch {
    data = { error: 'Sin conexión, reintentando…' };
  }
  if (run !== liveRun) return;
  showError(data.error && !(data.watch && data.watch.refused) ? data.error : '');
  const w = data.watch || {};
  const note = $('#rp-live-note');
  if (w.refused) {
    note.textContent = data.error;
    say([{ text: 'Miau. Mientras juegas en esta mesa, aquí no se mira: nada de manos ajenas ni de comentarios.' }]);
    return;
  }
  if (w.ended) {
    note.innerHTML = `La partida terminó. <a href="?partida=${esc(w.record)}">Verla de nuevo, mano por mano</a>.`;
    say([{ text: 'Se acabó la partida. ¿La vemos de nuevo, con calma?' }]);
    return;
  }
  if (w.idle || w.unavailable) {
    note.textContent = w.idle ? 'No hay una partida en curso en esta sala.' : 'Esta partida empezó antes de que se guardaran las partidas: no se puede mirar.';
  } else if (w.startsIn !== undefined) {
    names = w.names;
    showSeats();
    note.textContent = `La mesa se ve con ${Math.round(w.delay / 1000)} s de retraso: la partida aparece en ${Math.ceil(w.startsIn / 1000)} s.`;
  } else if (w.view) {
    names = w.names;
    showSeats();
    cursor = w.cursor;
    note.textContent = `Sala «${roomCode}», con ${Math.round(w.delay / 1000)} s de retraso y las cuatro manos abiertas.`;
    // a fresh table for a new seat or a jump (a hand already over, say)
    if (!table || !lastLive || lastLive.seat !== w.view.seat) newTable(w.view);
    feed(w.view);
    say(stepLines(lastLive, w.view, w.comment, null));
    lastLive = w.view;
  }
  setTimeout(() => pollLive(run), 1000);
}

function openLive() {
  $('#rp-live').classList.remove('hidden');
  $('#rp-title').textContent = 'Mirar una partida';
  $('#rp-sub').textContent = `Sala «${roomCode}»`;
  showSeats();
  liveRestart();
}

// ---------------------------------------------------------------- start
if (gameId) openGame();
else if (roomCode) openLive();
else {
  say([{ text: 'Miau. Para mirar una partida hace falta su enlace: al terminar una partida, «Ver la repetición»; para una sala en curso, «Mirar la partida» desde el lobby.' }]);
}
