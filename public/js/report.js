// Reports (#121): the red warning sign, always on screen, opens a sheet to
// tell what went wrong. A report carries what the player wrote, an
// optional nick, what the game looked like (the client's state, the last
// views and plays, the console's errors) and a screenshot; the server adds
// its own copy of the room (server/reports.js).
//
// The screenshot: the 3D table (or the town) is a WebGL canvas, read in the
// animation frame right after the game drew it, so it needs no change to
// the renderer. The HUD (names, points, buttons) is HTML and is not in that
// picture: a band below it says the hand and the points instead. The exact
// picture, HUD included, needs the browser's screen sharing (with
// permission, on desktop): the sheet offers it when the browser can.
import { describeStep } from './shared/playlog.js';

const $ = (s) => document.querySelector(s);
const MAX_ERRORS = 30;
const MAX_LOG = 40;
const MAX_VIEWS = 8;
const IMAGE_MAX_W = 1280;
const IMAGE_MAX_BYTES = 1500 * 1024;

// ------------------------------------------------------------ the record
// What happened lately, kept from the start so a report can tell it.
const errors = [];
const log = [];
const views = [];
const t0 = Date.now();
const since = () => Math.round((Date.now() - t0) / 1000);

function noteError(kind, msg) {
  errors.push({ t: since(), kind, msg: String(msg).slice(0, 600) });
  if (errors.length > MAX_ERRORS) errors.shift();
}
window.addEventListener('error', (e) => noteError('error', e.error && e.error.stack ? e.error.stack : `${e.message} (${e.filename}:${e.lineno})`));
window.addEventListener('unhandledrejection', (e) => noteError('promesa', e.reason && e.reason.stack ? e.reason.stack : e.reason));
for (const level of ['error', 'warn']) {
  const orig = console[level].bind(console);
  console[level] = (...args) => {
    noteError(level, args.map((a) => (a instanceof Error ? a.stack : typeof a === 'object' ? safeJSON(a) : String(a))).join(' '));
    orig(...args);
  };
}
function safeJSON(o) {
  try {
    return JSON.stringify(o).slice(0, 300);
  } catch {
    return String(o);
  }
}

// Every game view the client applies (main.js apply): the last few, and
// the plays between them in words (shared/playlog.js).
export function noteView(v) {
  if (!v) return;
  const prev = views.length ? views[views.length - 1].view : null;
  if (prev === v) return;
  for (const line of describeStep(prev, v)) {
    log.push(`[${since()} s] ${line.text}`);
    if (log.length > MAX_LOG) log.shift();
  }
  views.push({ t: Date.now(), view: v });
  if (views.length > MAX_VIEWS) views.shift();
}

// ------------------------------------------------------------ screenshot
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

// Where a canvas's picture is on the screen (object-fit: contain letterboxes it)
function pictureRect(c) {
  const r = c.getBoundingClientRect();
  if (getComputedStyle(c).objectFit !== 'contain' || !c.width || !c.height) return r;
  const s = Math.min(r.width / c.width, r.height / c.height);
  const w = c.width * s;
  const h = c.height * s;
  return { left: r.left + (r.width - w) / 2, top: r.top + (r.height - h) / 2, width: w, height: h };
}

const visibleCanvases = () => [...document.querySelectorAll('canvas')].filter((c) => {
  const r = c.getBoundingClientRect();
  return r.width > 40 && r.height > 40 && c.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) !== false;
});

// The canvases on screen, put together as the screen shows them, with a
// band below that says what the HTML around them said. Resolves null when
// there is nothing drawn to take (a menu, or a canvas that came out empty).
export async function captureScreen(caption) {
  const canvases = visibleCanvases();
  if (!canvases.length) return null;
  // the game draws in its own animation frame, which was asked for before
  // this one: reading here, in the same frame, finds the picture still there
  await nextFrame();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const scale = Math.min(1, IMAGE_MAX_W / vw);
  const band = caption && caption.length ? Math.round(22 + 18 * caption.length) : 0;
  const out = document.createElement('canvas');
  out.width = Math.round(vw * scale);
  out.height = Math.round(vh * scale) + band;
  const g = out.getContext('2d');
  g.fillStyle = '#080706';
  g.fillRect(0, 0, out.width, out.height);
  for (const c of canvases) {
    const r = pictureRect(c);
    try {
      g.drawImage(c, r.left * scale, r.top * scale, r.width * scale, r.height * scale);
    } catch {
      /* a canvas that cannot be read */
    }
  }
  if (isBlank(g, out.width, out.height - band)) return null;
  if (band) {
    g.fillStyle = '#17120c';
    g.fillRect(0, out.height - band, out.width, band);
    g.fillStyle = '#efe7d2';
    g.font = '15px "Zen Kaku Gothic New", system-ui, sans-serif';
    g.textBaseline = 'top';
    caption.forEach((line, i) => g.fillText(line, 12, out.height - band + 11 + i * 18, out.width - 24));
  }
  return toJpeg(out);
}

// a few pixels across the picture: all of them black or transparent means
// the read missed the game's frame
function isBlank(g, w, h) {
  if (w < 4 || h < 4) return true;
  for (let i = 1; i < 8; i++) {
    for (let j = 1; j < 8; j++) {
      const [r, gr, b] = g.getImageData(Math.floor((w * i) / 8), Math.floor((h * j) / 8), 1, 1).data;
      if (r + gr + b > 30 && !(r === 8 && gr === 7 && b === 6)) return false;
    }
  }
  return true;
}

function toJpeg(canvas) {
  for (const q of [0.82, 0.7, 0.55, 0.4]) {
    const url = canvas.toDataURL('image/jpeg', q);
    if (url.length <= IMAGE_MAX_BYTES) return { url, width: canvas.width, height: canvas.height, kind: 'canvas' };
  }
  return null;
}

// The exact picture, HTML included: the browser's screen sharing, with the
// player's permission, of this tab (Chrome and Edge offer it first;
// elsewhere the player picks it). Not on phones.
export const canShareScreen = () => !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) && !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

export async function captureTab(beforeGrab) {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { displaySurface: 'browser', frameRate: 5 },
    audio: false,
    preferCurrentTab: true,
    selfBrowserSurface: 'include',
    surfaceSwitching: 'exclude',
    monitorTypeSurfaces: 'exclude',
  });
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.srcObject = stream;
    await video.play();
    if (beforeGrab) await beforeGrab();
    // a moment for the sheet to go and the sharing bar to settle
    await new Promise((r) => setTimeout(r, 450));
    const w = video.videoWidth;
    const h = video.videoHeight;
    const s = Math.min(1, IMAGE_MAX_W / w);
    const out = document.createElement('canvas');
    out.width = Math.round(w * s);
    out.height = Math.round(h * s);
    out.getContext('2d').drawImage(video, 0, 0, out.width, out.height);
    const shot = toJpeg(out);
    if (shot) shot.kind = 'pestaña';
    return shot;
  } finally {
    for (const t of stream.getTracks()) t.stop();
  }
}

// ------------------------------------------------------------ the state
function visibleText(sel, max) {
  const el = $(sel);
  if (!el || el.closest('.hidden') || !el.checkVisibility?.()) return null;
  const t = el.innerText.replace(/\n{3,}/g, '\n\n').trim();
  return t ? t.slice(0, max) : null;
}

function settings() {
  const out = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      // never the browser's token: it is the key to its seat
      if (k.startsWith('mj.') && k !== 'mj.token') out[k] = localStorage.getItem(k).slice(0, 200);
    }
  } catch { /* storage unavailable */ }
  return out;
}

// The client's side of a report: the game's own context (main.js) and
// what this module kept.
function clientState(context) {
  return {
    ...context,
    page: {
      url: location.pathname + location.search,
      userAgent: navigator.userAgent,
      language: navigator.language,
      viewport: [window.innerWidth, window.innerHeight],
      pixelRatio: window.devicePixelRatio,
      zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      localTime: new Date().toString(),
      secondsOpen: since(),
    },
    settings: settings(),
    hudText: visibleText('#hud3d', 3000),
    modalText: visibleText('#modal', 3000),
    lobbyText: visibleText('#waiting', 2000),
    cityText: visibleText('#city .city-hud', 1000),
    playLog: log.slice(),
    // the last views, `at` in ms before the report: the lab replays them
    recentViews: views.map(({ t, view }) => ({ at: t - Date.now(), view })),
    errors: errors.slice(),
  };
}

// ------------------------------------------------------------ the sheet
let getContext = () => ({});
let toast = () => {};
let shot = null; // { url, width, height, kind }
let sending = false;

const dialog = () => $('#report-dialog');

function showShot() {
  const box = $('#report-shot');
  const has = !!shot;
  box.classList.toggle('empty', !has);
  $('#report-shot-img').src = has ? shot.url : '';
  $('#report-attach').checked = has;
  $('#report-attach').disabled = !has;
  $('#report-shot-note').textContent = has
    ? shot.kind === 'pestaña' ? 'Captura exacta de la pestaña.' : 'La mesa tal como estaba al tocar el letrero (los nombres y botones van escritos abajo).'
    : 'Aquí no hay mesa que fotografiar; puedes usar la captura exacta.';
}

async function open() {
  if (dialog().open) return;
  const ctx = getContext();
  shot = await captureScreen(ctx.caption).catch(() => null);
  $('#report-nick').value = ctx.name || '';
  $('#report-anon').checked = !ctx.name;
  $('#report-nick').disabled = !ctx.name;
  $('#report-where').textContent = ctx.where || ctx.screen || '';
  $('#report-status').textContent = '';
  showShot();
  dialog().showModal();
  $('#report-text').focus();
}

async function exact() {
  const d = dialog();
  try {
    const s = await captureTab(async () => {
      d.close();
      await nextFrame();
      await nextFrame();
    });
    if (s) shot = s;
  } catch (e) {
    toast(e && e.name === 'NotAllowedError' ? 'Captura cancelada' : 'No se pudo capturar la pestaña');
  }
  if (!d.open) d.showModal();
  showShot();
}

async function send(e) {
  e.preventDefault();
  if (sending) return;
  const text = $('#report-text').value.trim();
  if (!text) {
    $('#report-status').textContent = 'Escribe qué pasó.';
    $('#report-text').focus();
    return;
  }
  const ctx = getContext();
  const anonymous = $('#report-anon').checked;
  const body = {
    op: 'send',
    token: ctx.token,
    room: ctx.inRoom ? ctx.room : null,
    nick: anonymous ? '' : $('#report-nick').value,
    anonymous,
    text,
    image: shot && $('#report-attach').checked ? shot.url : null,
    client: clientState({ ...ctx, token: undefined, shot: shot && $('#report-attach').checked ? { kind: shot.kind, width: shot.width, height: shot.height } : null }),
  };
  sending = true;
  $('#report-send').disabled = true;
  $('#report-status').textContent = 'Enviando…';
  try {
    const res = await fetch('/api/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    if (data.error) throw new Error(data.error);
    $('#report-text').value = '';
    dialog().close();
    toast(`Reporte enviado (n.º ${data.id}). ¡Gracias!`);
  } catch (err) {
    $('#report-status').textContent = `No se pudo enviar: ${err.message}`;
  } finally {
    sending = false;
    $('#report-send').disabled = false;
  }
}

// getContext(): { token, name, room, inRoom, screen, where, caption: [lines], ... }
export function initReports(opts) {
  getContext = opts.getContext;
  toast = opts.toast || toast;
  const d = dialog();
  $('#report-btn').addEventListener('click', open);
  $('#report-form').addEventListener('submit', send);
  $('#report-cancel').addEventListener('click', () => d.close());
  $('#report-anon').addEventListener('change', (e) => {
    $('#report-nick').disabled = e.target.checked;
  });
  const ex = $('#report-exact');
  ex.classList.toggle('hidden', !canShareScreen());
  ex.addEventListener('click', exact);
  // what is typed in the sheet stays in the sheet: the town walks with
  // WASD and leaves with Esc on the window
  for (const type of ['keydown', 'keyup']) d.addEventListener(type, (e) => e.stopPropagation());
}
