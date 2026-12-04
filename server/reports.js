// Player reports (#121): the red warning sign of the game sends what the
// player wrote, an optional nick, what their screen showed (the client's
// state and a screenshot) and, when they sit in a room, a copy of the
// room as the server has it. Reports are read on /reportes.html with the
// key in REPORTS_KEY.
//
// Keys: mj:reports, the index (a capped list, newest first, of short JSON
// summaries); mj:report:<id>, the report; mj:report-img:<id>, its image.
import { timingSafeEqual } from 'node:crypto';

export const REPORT_LIMITS = {
  max: 200, // reports kept; the oldest go when a new one comes
  ttlMs: 90 * 24 * 3600 * 1000,
  textChars: 2000,
  nickChars: 24,
  clientBytes: 400 * 1024, // the client's state, as JSON
  imageBytes: 1800 * 1024, // the screenshot, as a data URL
  everyMs: 20 * 1000, // one report per browser at most this often
};

const INDEX = 'mj:reports';
const reportKey = (id) => `mj:report:${id}`;
const imageKey = (id) => `mj:report-img:${id}`;
const IMAGE_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const ID_RE = /^[a-z0-9]{1,16}-[a-z0-9]{4,8}$/;

const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, n);

// The room without anybody's token: the reporter's becomes "reportante",
// a bot's stays (bot-1…), any other is hidden.
export function roomSnapshot(room, token) {
  return JSON.parse(JSON.stringify(room, (k, v) => {
    if (k === 'token' && typeof v === 'string') return v === token ? 'reportante' : v.startsWith('bot-') ? v : 'oculto';
    return v;
  }));
}

const inRoom = (room, token) => [...(room.queue || []), ...(room.seats || [])].some((p) => p && p.token === token);

// The admin key: REPORTS_KEY, or none at all with the in-memory store
// (local development, npm run dev).
function authorized(body, store, env) {
  const want = env.REPORTS_KEY;
  if (!want) return store.kind === 'memory';
  const got = Buffer.from(String(body.key || ''));
  const exp = Buffer.from(String(want));
  return got.length === exp.length && timingSafeEqual(got, exp);
}

export async function handleReport(body, store, { env = process.env, now = Date.now(), random = Math.random } = {}) {
  const op = body && body.op;
  if (op === 'send') return send(body, store, now, random);
  if (!['list', 'get', 'delete'].includes(op)) return { status: 400, body: { error: 'op desconocida' } };
  if (!authorized(body, store, env)) {
    return { status: 403, body: { error: env.REPORTS_KEY ? 'clave incorrecta' : 'el servidor no tiene REPORTS_KEY: no se pueden leer los reportes' } };
  }
  if (op === 'list') {
    const items = await store.listRange(INDEX, 0, REPORT_LIMITS.max - 1);
    return { status: 200, body: { reports: items.map((s) => JSON.parse(s)) } };
  }
  const id = String(body.id || '');
  if (!ID_RE.test(id)) return { status: 400, body: { error: 'id inválido' } };
  if (op === 'get') {
    const [raw, image] = await store.mget(reportKey(id), imageKey(id));
    if (!raw) return { status: 404, body: { error: 'no existe (o ya venció)' } };
    return { status: 200, body: { report: { ...JSON.parse(raw), image: image || null } } };
  }
  // delete
  const items = await store.listRange(INDEX, 0, -1);
  const entry = items.find((s) => JSON.parse(s).id === id);
  if (entry) await store.listRemove(INDEX, entry);
  await store.delMany([reportKey(id), imageKey(id)]);
  return { status: 200, body: { ok: true } };
}

async function send(body, store, now, random) {
  const token = String(body.token || '');
  if (!/^[a-f0-9]{16,64}$/.test(token)) return { status: 400, body: { error: 'token inválido' } };
  const text = clean(body.text, REPORT_LIMITS.textChars);
  if (!text) return { status: 400, body: { error: 'Escribe qué pasó' } };
  const nick = body.anonymous ? '' : clean(body.nick, REPORT_LIMITS.nickChars).replace(/[<>&"'`]/g, '');
  let image = null;
  if (body.image != null) {
    image = String(body.image);
    if (!IMAGE_RE.test(image)) return { status: 400, body: { error: 'pantallazo inválido' } };
    if (image.length > REPORT_LIMITS.imageBytes) return { status: 413, body: { error: 'el pantallazo es muy grande' } };
  }
  const client = body.client && typeof body.client === 'object' ? body.client : null;
  if (client && JSON.stringify(client).length > REPORT_LIMITS.clientBytes) {
    return { status: 413, body: { error: 'el estado del juego es muy grande' } };
  }
  // one report per browser every few seconds
  if (!(await store.setnx(`mj:report-rl:${token}`, '1', REPORT_LIMITS.everyMs))) {
    return { status: 429, body: { error: 'Espera unos segundos antes de mandar otro reporte' } };
  }

  // the room as the server has it, when the reporter is in it
  const code = String(body.room || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24);
  let room = null;
  if (code) {
    const raw = await store.get(`mj:room:${code}`);
    const r = raw ? JSON.parse(raw) : null;
    if (r && inRoom(r, token)) room = roomSnapshot(r, token);
  }

  const id = `${now.toString(36)}-${Math.floor(random() * 36 ** 6).toString(36).padStart(6, '0')}`;
  const screen = clean(client && client.screen, 40);
  const report = {
    id, at: now, nick, text, room: code || null, screen,
    // who sent it, without the token itself: the same browser always gets the same tag
    reporter: token.slice(0, 6),
    client, server: room,
  };
  const summary = {
    id, at: now, nick, screen, room: code || null,
    text: text.length > 160 ? `${text.slice(0, 157)}…` : text,
    image: !!image,
    hand: room && room.game ? handName(room.game) : null,
  };
  const entries = [[reportKey(id), JSON.stringify(report), REPORT_LIMITS.ttlMs]];
  if (image) entries.push([imageKey(id), image, REPORT_LIMITS.ttlMs]);
  await store.setMany(entries);
  const dropped = await store.listPush(INDEX, JSON.stringify(summary), REPORT_LIMITS.max);
  const gone = dropped.flatMap((s) => {
    try {
      const old = JSON.parse(s).id;
      return [reportKey(old), imageKey(old)];
    } catch {
      return [];
    }
  });
  if (gone.length) await store.delMany(gone);
  return { status: 200, body: { ok: true, id } };
}

// "Este 2 · 1 honba", from the engine's state
const WINDS = ['Este', 'Sur', 'Oeste', 'Norte'];
function handName(g) {
  if (typeof g.round !== 'number' || typeof g.kyokuNum !== 'number') return null;
  return `${WINDS[g.round] || '?'} ${g.kyokuNum + 1}${g.honba ? ` · ${g.honba} honba` : ''}`;
}
