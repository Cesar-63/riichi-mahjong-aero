import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../server/handler.js';
import { handleReport, roomSnapshot, REPORT_LIMITS } from '../server/reports.js';
import { createStore } from '../server/store.js';

const me = 'a'.repeat(32);
const other = 'b'.repeat(32);
const IMG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';

function fresh() {
  globalThis.__mjStore = new Map();
  return createStore({});
}
const report = (store, body, opts = {}) => handleReport(body, store, { env: {}, ...opts });

test('a report is kept with its image, and the room as the server has it, without tokens', async () => {
  const store = fresh();
  const now = 1_000_000;
  await handle({ op: 'join', room: 'r1', token: me, name: 'Yo', mode: 'practice', bots: ['normal', 'normal', 'normal'] }, store, now);
  await handle({ op: 'join', room: 'r2', token: other, name: 'Otro' }, store, now);
  const sent = await report(store, {
    op: 'send', token: me, room: 'r1', nick: '<Yo>', text: '  La ficha no baja  ', image: IMG,
    client: { screen: 'partida', view: { round: 0 } },
  }, { now });
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  const { id } = sent.body;

  const list = await report(store, { op: 'list' });
  assert.equal(list.body.reports.length, 1);
  assert.deepEqual(
    { id: list.body.reports[0].id, nick: list.body.reports[0].nick, text: list.body.reports[0].text, image: list.body.reports[0].image, screen: list.body.reports[0].screen },
    { id, nick: 'Yo', text: 'La ficha no baja', image: true, screen: 'partida' },
  );

  const got = (await report(store, { op: 'get', id })).body.report;
  assert.equal(got.image, IMG);
  assert.equal(got.client.screen, 'partida');
  assert.ok(got.server, 'the room comes along');
  const raw = JSON.stringify(got);
  assert.ok(!raw.includes(me) && !raw.includes(other), 'no token in a report');
  assert.ok(raw.includes('"reportante"'));
});

test('the room is only attached when the reporter is in it', async () => {
  const store = fresh();
  await handle({ op: 'join', room: 'ajena', token: other, name: 'Otro' }, store, 1);
  const { id } = (await report(store, { op: 'send', token: me, room: 'ajena', text: 'hola' })).body;
  assert.equal((await report(store, { op: 'get', id })).body.report.server, null);
});

test('roomSnapshot hides other players, keeps bots and marks the reporter', () => {
  const snap = roomSnapshot({ queue: [{ token: me }, { token: other }], seats: [{ token: 'bot-1' }] }, me);
  assert.deepEqual(snap, { queue: [{ token: 'reportante' }, { token: 'oculto' }], seats: [{ token: 'bot-1' }] });
});

test('anonymous, empty, bad image and too frequent reports', async () => {
  const store = fresh();
  assert.equal((await report(store, { op: 'send', token: me, text: '   ' })).status, 400);
  assert.equal((await report(store, { op: 'send', token: 'zz', text: 'x' })).status, 400);
  assert.equal((await report(store, { op: 'send', token: me, text: 'x', image: 'javascript:alert(1)' })).status, 400);
  assert.equal((await report(store, { op: 'send', token: me, text: 'x', image: `data:image/png;base64,${'A'.repeat(REPORT_LIMITS.imageBytes)}` })).status, 413);
  const ok = await report(store, { op: 'send', token: me, text: 'x', nick: 'Yo', anonymous: true }, { now: 5 });
  assert.equal(ok.status, 200);
  assert.equal((await report(store, { op: 'list' })).body.reports[0].nick, '', 'anonymous drops the nick');
  assert.equal((await report(store, { op: 'send', token: me, text: 'otra' })).status, 429, 'one every few seconds');
  assert.equal((await report(store, { op: 'send', token: other, text: 'otra' })).status, 200, 'another browser can');
});

test('reading needs REPORTS_KEY, except in local development', async () => {
  const store = fresh();
  assert.equal((await report(store, { op: 'list' })).status, 200, 'memory store, no key: local development');
  const env = { REPORTS_KEY: 'secreto' };
  assert.equal((await report(store, { op: 'list' }, { env })).status, 403);
  assert.equal((await report(store, { op: 'list', key: 'otro' }, { env })).status, 403);
  assert.equal((await report(store, { op: 'list', key: 'secreto' }, { env })).status, 200);
  const upstashLike = { ...store, kind: 'upstash' };
  assert.equal((await report(upstashLike, { op: 'list' })).status, 403, 'production without a key: nobody reads');
  assert.equal((await report(store, { op: 'send', token: me, text: 'x' }, { env })).status, 200, 'sending needs no key');
});

test('delete, and only the newest reports are kept', async () => {
  const store = fresh();
  const ids = [];
  for (let i = 0; i < REPORT_LIMITS.max + 2; i++) {
    const token = i.toString(16).padStart(32, '0');
    ids.push((await report(store, { op: 'send', token, text: `n${i}`, image: IMG }, { now: 1000 + i })).body.id);
  }
  const list = (await report(store, { op: 'list' })).body.reports;
  assert.equal(list.length, REPORT_LIMITS.max);
  assert.equal(list[0].id, ids[ids.length - 1], 'newest first');
  assert.equal((await report(store, { op: 'get', id: ids[0] })).status, 404, 'the oldest went, image and all');
  assert.equal(await store.get(`mj:report-img:${ids[0]}`), null);
  assert.equal((await report(store, { op: 'delete', id: ids[5] })).status, 200);
  assert.equal((await report(store, { op: 'get', id: ids[5] })).status, 404);
  assert.equal((await report(store, { op: 'list' })).body.reports.length, REPORT_LIMITS.max - 1);
  assert.equal((await report(store, { op: 'get', id: '../x' })).status, 400);
});
