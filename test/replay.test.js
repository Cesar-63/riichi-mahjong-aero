// Watching a game (#67): the replay of a saved game (server/replay.js) and
// the late spectator of a game being played (server/spectate.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../server/handler.js';
import { createStore } from '../server/store.js';
import { replayApi, llmSummary } from '../server/replay.js';
import { SPECTATOR_DELAY } from '../server/spectate.js';
import { moveLines, handFacts, summaryLines, paiLabel } from '../public/js/shared/commentary.js';

const player = 'a'.repeat(32);
const watcher = 'b'.repeat(32);

// A practice game played to its end by the clock; the spectator looks in
// on the way. Returns what was seen.
async function playAndWatch() {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  let now = 9_000_000;
  const call = async (token, body) => (await handle({ room: 'bots-watch', token, ...body }, store, now)).body;
  let v = await call(player, { op: 'join', name: 'Yo', hb: true });
  const seen = { early: null, refused: null, views: [], since: null, same: null, ended: null };
  seen.early = await call(watcher, { op: 'watch' });
  seen.refused = await call(player, { op: 'watch' });
  for (let i = 0; v.status === 'playing'; i++) {
    assert.ok(i < 5000, 'the game ends');
    now += 3000;
    v = await call(player, { op: 'poll', since: -1 });
    if (i % 25 === 0 && now - 9_000_000 > SPECTATOR_DELAY) {
      const w = await call(watcher, { op: 'watch', seat: 2 });
      if (w.watch && w.watch.view) {
        seen.views.push({ at: now, w });
        if (!seen.same) seen.same = await call(watcher, { op: 'watch', seat: 2, since: w.watch.cursor });
      }
    }
  }
  // the spectator is two minutes late: the game is still on for them
  const late = await call(watcher, { op: 'watch' });
  now += SPECTATOR_DELAY + 60000;
  seen.ended = await call(watcher, { op: 'watch' });
  return { store, final: v, seen, late };
}

const played = await playAndWatch();

test('a spectator watches a game late, with every hand open; a player is refused', () => {
  const { seen, late } = played;
  assert.equal(seen.early.watch.startsIn > 0, true, 'nothing to see before the delay has passed');
  assert.equal(seen.early.watch.view, undefined);
  assert.ok(seen.refused.error && seen.refused.watch.refused, 'a seated player cannot watch their own table');
  assert.ok(seen.views.length > 3);
  for (const { at, w } of seen.views) {
    const v = w.watch.view;
    assert.equal(v.seat, 2);
    assert.equal(v.options, null, 'a spectator decides nothing');
    assert.equal(v.broadcast.hands.length, 4, 'the four hands open');
    assert.equal(w.watch.delay, SPECTATOR_DELAY);
    assert.ok(at - w.now === 0);
  }
  assert.ok(seen.views.some(({ w }) => w.watch.comment), 'with the commentary');
  assert.equal(seen.same.same, true, 'nothing new since the cursor');
  assert.ok(late.watch.view, 'the end is still ahead for the spectator');
  assert.equal(seen.ended.watch.ended, true);
  assert.equal(seen.ended.watch.record, played.final.record, 'then off to the replay');
});

test('the replay serves a finished game, its hands and their comments', async () => {
  const { store, final } = played;
  const id = final.record;
  assert.equal((await replayApi({ op: 'game', id: 'f'.repeat(16) }, store)).status, 404);
  const g = (await replayApi({ op: 'game', id }, store)).body.game;
  assert.equal(g.hands.length > 0, true);
  const h = (await replayApi({ op: 'hand', id, n: 0, seat: 1 }, store)).body;
  assert.equal(h.steps[0].at, 0);
  assert.ok(h.steps[0].view.intro, 'the deal first');
  assert.ok(h.steps.every((s) => s.view.seat === 1 && s.view.broadcast));
  assert.ok(h.steps.every((s, i) => i === 0 || s.at > h.steps[i - 1].at));
  assert.equal(h.steps[h.steps.length - 1].view.phase, 'result');
  assert.ok(h.steps.filter((s) => s.comment && s.comment.kind === 'discard').length > 10);
  assert.ok(h.summary.length >= 1);
  assert.deepEqual(h.mjai[0].type, 'start_kyoku');
  assert.equal((await replayApi({ op: 'hand', id, n: 99 }, store)).status, 404);
  // the comments, worded
  const names = g.players.map((p) => p.name);
  const lines = h.steps.flatMap((s) => moveLines(s.comment, names));
  assert.ok(lines.some((l) => /descarta .* y queda/.test(l.text)));
});

test('Mortal\'s opinion comes apart, worded and kept', async () => {
  const { store, final } = played;
  const id = final.record;
  let calls = 0;
  const fake = {
    async reviewHand(log, seat) {
      calls++;
      return [{ at: 2, actual: 3, best: 37, loss: 1.2345, options: [{ action: 37, loss: 0 }, { action: 3, loss: 1.2345 }] }];
    },
    describeAction: (a) => (a === 37 ? { kind: 'riichi' } : { kind: 'discard', pai: '4m' }),
  };
  const m = (await replayApi({ op: 'mortal', id, n: 0, seat: 3 }, store, { mortal: fake })).body;
  assert.equal(m.decisions[0].best.kind, 'riichi');
  await replayApi({ op: 'mortal', id, n: 0, seat: 3 }, store, { mortal: fake });
  assert.equal(calls, 1, 'worked out once');
  const [line] = moveLines(null, ['A', 'B', 'C', 'D'], m.decisions[0]);
  assert.equal(line.text, 'Mortal prefería riichi; 4萬 pierde por algo (1.23).');
  assert.equal(paiLabel('5pr'), '5筒 rojo');
});

test('the summary: written lines always, a language model only when configured', async () => {
  const { store, final } = played;
  const id = final.record;
  assert.equal((await replayApi({ op: 'summary', id, n: 0 }, store, { summary: null })).body.text, null);
  let asked = null;
  const fetch = async (url, init) => {
    asked = { url, body: JSON.parse(init.body), auth: init.headers.Authorization };
    return { ok: true, json: async () => ({ choices: [{ message: { content: ' Miau, qué mano. ' } }] }) };
  };
  const conf = { key: 'k', url: 'https://llm.example/chat', model: 'm' };
  const r = (await replayApi({ op: 'summary', id, n: 0 }, store, { summary: conf, fetch })).body;
  assert.equal(r.text, 'Miau, qué mano.');
  assert.equal(asked.url, conf.url);
  assert.equal(asked.auth, 'Bearer k');
  const facts = JSON.parse(asked.body.messages[1].content);
  assert.ok(facts.seats.length === 4 && 'end' in facts, 'only the facts go to the model');
  assert.equal(await llmSummary(facts, conf, async () => ({ ok: false, status: 500 })).catch(() => 'failed'), 'failed');
  const lines = summaryLines(handFacts([], ['A', 'B', 'C', 'D'], { type: 'draw', reason: 'exhaustive', tenpai: [1] }));
  assert.deepEqual(lines, ['Empate: en tenpai B.', 'Una mano sin errores claros.']);
});
