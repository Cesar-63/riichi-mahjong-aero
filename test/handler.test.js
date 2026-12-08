import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../server/handler.js';
import { createStore } from '../server/store.js';

const tokens = ['a', 'b', 'c', 'd'].map((c) => c.repeat(32));

// Four players join a waiting room, pick teams (0,1 North; 2,3 South), get
// ready and the host (first to join) starts. Returns the host's start view.
async function startTeams(store, room, now) {
  const call = async (body) => (await handle({ room, ...body }, store, now)).body;
  for (let i = 0; i < 4; i++) await call({ op: 'join', token: tokens[i], name: `P${i}`, hb: true, mode: 'teams' });
  for (let i = 0; i < 4; i++) {
    await call({ op: 'team', token: tokens[i], team: i < 2 ? 'N' : 'S' });
    await call({ op: 'ready', token: tokens[i], ready: true });
  }
  return call({ op: 'start', token: tokens[0] });
}

test('four players join, play via actions and timeouts until the game ends', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  let now = 1_000_000;
  const call = async (body) => (await handle({ room: 't1', ...body }, store, now)).body;

  for (let i = 0; i < 3; i++) {
    const r = await call({ op: 'join', token: tokens[i], name: `P${i}`, hb: true });
    assert.equal(r.status, 'lobby');
    assert.equal(r.mode, 'classic');
    assert.equal(r.queue.length, i + 1);
  }
  assert.ok((await call({ op: 'join', token: tokens[3], name: 'P3', mode: 'teams' })).error, 'mode must match the room');
  const r4 = await call({ op: 'join', token: tokens[3], name: 'P3', hb: true });
  assert.equal(r4.status, 'playing', 'classic rooms start at four players');
  assert.equal(r4.game.players.length, 4);
  // Other players' hands are never sent; classic mode has no teammate.
  assert.equal(JSON.stringify(r4).includes('"hands"'), false);
  assert.equal(r4.game.partner, undefined);
  assert.ok(r4.game.players.every((p) => p.team === null));
  assert.ok((await call({ op: 'request', token: tokens[0], tile: 1 })).error);

  const spectator = await call({ op: 'poll', token: 'e'.repeat(32) });
  assert.equal(spectator.spectator, true);

  let steps = 0;
  let status = 'playing';
  let since = -1;
  while (status === 'playing') {
    assert.ok(++steps < 30000, 'terminates');
    now += 400;
    // One player (index 3) never acts and goes silent: relies on timeouts.
    for (let i = 0; i < 4; i++) {
      const hb = i < 3 && steps % 5 === 0;
      const v = await call({ op: 'poll', token: tokens[i], since: i === 0 ? since : -1, hb });
      if (v.same) continue;
      if (i === 0) since = v.version;
      status = v.status;
      if (status !== 'playing' || i === 3) continue;
      const o = v.game.options;
      if (v.game.phase === 'result' && !v.game.result.ready[v.game.seat]) {
        await call({ op: 'act', token: tokens[i], action: { type: 'ok' } });
      } else if (o && o.kind === 'turn') {
        const action = o.tsumo ? { type: 'tsumo' } : { type: 'discard', tile: v.game.drawn ?? o.discard[0] };
        const res = await call({ op: 'act', token: tokens[i], action });
        assert.equal(res.error, undefined, res.error);
      } else if (o && o.kind === 'response') {
        const res = await call({ op: 'act', token: tokens[i], action: o.ron ? { type: 'ron' } : { type: 'pass' } });
        assert.equal(res.error, undefined, res.error);
      }
    }
  }
  const end = await call({ op: 'poll', token: tokens[0] });
  assert.equal(end.status, 'finished');
  assert.equal(end.game.final.length, 4);

  // Joining again resets the room to a fresh lobby.
  const again = await call({ op: 'join', token: tokens[0], name: 'P0' });
  assert.equal(again.status, 'lobby');
  assert.deepEqual(again.queue.map((q) => q.name), ['P0']);
});

test('illegal action is reported, not applied', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  const now = 5_000_000;
await startTeams(store, 't2', now);
  const r = (await handle({ op: 'act', room: 't2', token: tokens[0], action: { type: 'discard', tile: 999 } }, store, now)).body;
  assert.ok(r.error);
});

test('redis env vars are found with any prefix', async () => {
  const { findRedisEnv } = await import('../server/store.js');
  const env = {
    STORAGE_KV_REST_API_URL: 'https://x.upstash.io',
    STORAGE_KV_REST_API_TOKEN: 'tok',
    STORAGE_KV_REST_API_READ_ONLY_TOKEN: 'ro',
  };
  const r = findRedisEnv(env);
  assert.equal(r.url, 'https://x.upstash.io');
  assert.equal(r.token, 'tok');
  assert.equal(findRedisEnv({ KV_REST_API_URL: 'u', KV_REST_API_TOKEN: 't' }).token, 't');
  assert.equal(findRedisEnv({ REDIS_URL: 'redis://x' }).url, undefined);
});

test('bot room: one player against three bots that call and win', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  let now = 9_000_000;
  const call = async (body) => (await handle({ room: 'bots-abc', ...body }, store, now)).body;
  const me = tokens[0];
  const first = await call({ op: 'join', token: me, name: 'Yo', hb: true });
  assert.equal(first.status, 'playing');
  assert.equal(first.game.players.filter((p) => p.bot).length, 3);
  assert.equal(first.game.partner, undefined, 'classic bot room has no teammate');
  const mySeat = first.game.seat;
  let calls = 0;
  let botWins = 0;
  for (let step = 0; step < 20000; step++) {
    now += 700;
    const v = await call({ op: 'poll', token: me, hb: step % 5 === 0 });
    if (v.status === 'finished') break;
    const gv = v.game;
    for (const e of gv.events) if ((e.type === 'pon' || e.type === 'chi') && e.seat !== mySeat) calls++;
    if (gv.phase === 'result') {
      if (gv.result.type === 'agari' && gv.result.wins.some((w) => w.seat !== mySeat)) botWins++;
      if (!gv.result.ready[mySeat]) await call({ op: 'act', token: me, action: { type: 'ok' } });
    } else if (gv.options && gv.options.kind === 'turn') {
      await call({ op: 'act', token: me, action: { type: 'discard', tile: gv.drawn ?? gv.options.discard[0] } });
    } else if (gv.options) {
      await call({ op: 'act', token: me, action: { type: 'pass' } });
    }
  }
  const end = await call({ op: 'poll', token: me });
  assert.equal(end.status, 'finished');
  assert.ok(calls > 0, 'bots made calls');
  assert.ok(botWins > 0, 'bots win hands');
});

test('abandon: seat goes on autopilot, can rejoin; last human frees the room', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  let now = 20_000_000;
  const call = async (body, room = 't3') => (await handle({ room, ...body }, store, now)).body;
  await startTeams(store, 't3', now);
  const left = await call({ op: 'abandon', token: tokens[1] });
  assert.equal(left.abandoned, true);
  const other = await call({ op: 'poll', token: tokens[0] });
  assert.equal(other.game.players[other.game.players.findIndex((p) => p.name === 'P1')].abandoned, true);
  // Autopilot acts for the abandoned seat after the short offline delay.
  const back = await call({ op: 'join', token: tokens[1], name: 'P1' });
  assert.equal(back.status, 'playing');
  assert.ok(back.game);

  const solo = await call({ op: 'join', token: tokens[0], name: 'Yo' }, 'bots-x');
  assert.equal(solo.status, 'playing');
  const gone = await call({ op: 'abandon', token: tokens[0] }, 'bots-x');
  assert.equal(gone.status, 'lobby');
  now += 1000;
  assert.equal((await call({ op: 'poll', token: tokens[0] }, 'bots-x')).status, 'lobby');
});

test('waiting room: teams of two, ready and host start', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  const now = 30_000_000;
  const call = async (body) => (await handle({ room: 'w1', ...body }, store, now)).body;
  for (let i = 0; i < 4; i++) {
    const r = await call({ op: 'join', token: tokens[i], name: `P${i}`, mode: 'teams' });
    assert.equal(r.status, 'lobby', 'four players do not start a team game by themselves');
  }
  assert.ok((await call({ op: 'join', token: 'e'.repeat(32), name: 'Extra', mode: 'teams' })).error, 'room holds 4');
  assert.ok((await call({ op: 'ready', token: tokens[0], ready: true })).error, 'ready needs a team');
  await call({ op: 'team', token: tokens[0], team: 'N' });
  await call({ op: 'team', token: tokens[1], team: 'N' });
  assert.ok((await call({ op: 'team', token: tokens[2], team: 'N' })).error, 'a team holds 2');
  await call({ op: 'team', token: tokens[2], team: 'S' });
  await call({ op: 'team', token: tokens[3], team: 'S' });
  for (let i = 0; i < 3; i++) await call({ op: 'ready', token: tokens[i], ready: true });
  assert.ok((await call({ op: 'start', token: tokens[0] })).error, 'everyone must be ready');
  await call({ op: 'ready', token: tokens[3], ready: true });
  assert.ok((await call({ op: 'start', token: tokens[1] })).error, 'only the host starts');
  const lobby = await call({ op: 'poll', token: tokens[1] });
  assert.deepEqual(lobby.queue.map((q) => [q.team, q.ready, q.host]), [['N', true, true], ['N', true, false], ['S', true, false], ['S', true, false]]);
  // switching team clears ready
  await call({ op: 'team', token: tokens[3], team: null });
  await call({ op: 'team', token: tokens[3], team: 'S' });
  assert.ok((await call({ op: 'start', token: tokens[0] })).error);
  await call({ op: 'ready', token: tokens[3], ready: true });
  const started = await call({ op: 'start', token: tokens[0] });
  assert.equal(started.status, 'playing');

  // teammates sit next to each other and see each other's hand
  const views = [];
  for (let i = 0; i < 4; i++) views.push((await call({ op: 'poll', token: tokens[i] })).game);
  const seatOf = (i) => views[i].seat;
  for (const [a, b] of [[0, 1], [2, 3]]) {
    assert.equal(Math.abs(seatOf(a) - seatOf(b)) % 2, 1, 'adjacent seats');
    assert.equal(views[a].partner.seat, seatOf(b));
    assert.equal(views[a].partner.hand.length + (views[a].partner.drawn === null ? 0 : 1), views[b].hand.length + (views[b].drawn === null ? 0 : 1));
    assert.deepEqual(views[a].partner.hand, views[b].hand);
  }
  assert.equal(views[0].players[seatOf(0)].team, 'N');
  assert.equal(views[0].players[seatOf(2)].team, 'S');
});

test('discard request: shown to the teammate, validated, cleared when the tile leaves', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  const now = 40_000_000;
  const call = async (body) => (await handle({ room: 'w2', ...body }, store, now)).body;
  await startTeams(store, 'w2', now);
  const v0 = (await call({ op: 'poll', token: tokens[0] })).game;
  const wanted = v0.partner.hand[0];
  assert.ok((await call({ op: 'request', token: tokens[0], tile: 999 })).error);
  const after = (await call({ op: 'request', token: tokens[0], tile: wanted })).game;
  assert.equal(after.partner.myRequest, wanted);
  const mate = (await call({ op: 'poll', token: tokens[1] })).game;
  assert.equal(mate.partnerRequest, wanted);
  const rival = (await call({ op: 'poll', token: tokens[2] })).game;
  assert.equal(rival.partnerRequest, null, 'opponents do not see it');
  assert.equal(rival.partner.myRequest, null);
  await call({ op: 'request', token: tokens[0], tile: null });
  assert.equal((await call({ op: 'poll', token: tokens[1] })).game.partnerRequest, null);
});

test('"no riichi" for the teammate: shown to them only, kept apart from the tile request', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  const now = 45_000_000;
  const call = async (body) => (await handle({ room: 'w3', ...body }, store, now)).body;
  await startTeams(store, 'w3', now);
  const wanted = (await call({ op: 'poll', token: tokens[0] })).game.partner.hand[0];
  await call({ op: 'request', token: tokens[0], tile: wanted });
  const after = (await call({ op: 'request', token: tokens[0], noRiichi: true })).game;
  assert.equal(after.partner.myNoRiichi, true);
  assert.equal(after.partner.myRequest, wanted, 'the tile request stays');
  const mate = (await call({ op: 'poll', token: tokens[1] })).game;
  assert.equal(mate.partnerNoRiichi, true);
  assert.equal(mate.partner.myNoRiichi, false);
  assert.equal((await call({ op: 'poll', token: tokens[2] })).game.partnerNoRiichi, false, 'opponents do not see it');
  await call({ op: 'request', token: tokens[0], noRiichi: false });
  assert.equal((await call({ op: 'poll', token: tokens[1] })).game.partnerNoRiichi, false);
});

test('bot partner honours a discard request', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  let now = 50_000_000;
  const call = async (body) => (await handle({ room: 'bots-req', ...body }, store, now)).body;
  let v = (await call({ op: 'join', token: tokens[0], name: 'Yo', hb: true, mode: 'teams' })).game;
  assert.equal(v.players[v.partner.seat].name, 'Bot 1');
  const mate = v.partner.seat;
  let honoured = false;
  let asked = null;
  for (let step = 0; step < 400 && !honoured; step++) {
    now += 700;
    v = (await call({ op: 'poll', token: tokens[0], hb: step % 5 === 0 })).game;
    if (!v || v.phase === 'result' || v.phase === 'end') break;
    const ev = [...v.events].reverse().find((e) => e.type === 'discard' && e.seat === mate);
    if (asked !== null && ev && ev.tile === asked) honoured = true;
    if (v.partner.myRequest === null && v.partner.hand.length) {
      // ask for a tile that is not the one it just drew, so tsumogiri would not explain it
      asked = v.partner.hand[v.partner.hand.length - 1];
      await call({ op: 'request', token: tokens[0], tile: asked });
    }
    if (v.options && v.options.kind === 'turn') await call({ op: 'act', token: tokens[0], action: { type: 'discard', tile: v.drawn ?? v.options.discard[0] } });
    else if (v.options) await call({ op: 'act', token: tokens[0], action: { type: 'pass' } });
  }
  assert.ok(honoured, 'bot discarded the requested tile');
});

test('deal animation pause: no clocks or bots run until it ends', async () => {
  const { TIMING } = await import('../server/handler.js');
  globalThis.__mjStore = new Map();
  const store = createStore({});
  let now = 60_000_000;
  const call = async (body) => (await handle({ room: 'bots-intro', ...body }, store, now)).body;
  const first = (await call({ op: 'join', token: tokens[0], name: 'Yo', hb: true })).game;
  assert.equal(first.intro.left, TIMING.introMs);
  const startEvents = first.events.length;
  now += TIMING.introMs - 100;
  const during = (await call({ op: 'poll', token: tokens[0], hb: true })).game;
  assert.equal(during.events.length, startEvents, 'nothing happens during the intro');
  assert.ok(during.intro.left > 0);
  if (during.clock) assert.ok(during.clock.start >= now, 'my clock starts after the intro');
  now += 100 + TIMING.botMs + TIMING.turnMs + TIMING.bankMs + 2000;
  const after = (await call({ op: 'poll', token: tokens[0], hb: true })).game;
  assert.equal(after.intro, null);
  assert.ok(after.events.length > startEvents || after.wallLeft < first.wallLeft, 'play resumes');
});

test('riichi cinematic pause: only for a dramatic riichi, and no clocks or bots run while it plays', async () => {
  const { TIMING } = await import('../server/handler.js');
  const { riichiDramaInView } = await import('../public/js/shared/drama.js');
  globalThis.__mjStore = new Map();
  const store = createStore({});
  let now = 70_000_000;
  const me = tokens[0];
  const lastId = (gv) => Math.max(0, ...gv.events.map((e) => e.id));
  let found = null;
  let call = null;
  let plain = 0; // riichi seen without the pause
  // games against bots until a riichi by the player in last place, or in all last
  for (let game = 0; game < 12 && !found; game++) {
    const room = `bots-cinema-${game}`;
    call = async (body) => (await handle({ room, ...body }, store, now)).body;
    await call({ op: 'join', token: me, name: 'Yo', hb: true });
    const seen = new Set();
    for (let step = 0; step < 20000 && !found; step++) {
      now += 300;
      const v = await call({ op: 'poll', token: me, hb: step % 5 === 0 });
      if (v.status !== 'playing') break;
      const gv = v.game;
      const r = gv.events.findLast((e) => e.type === 'riichi');
      // a riichi seen while it is still the latest thing that happened
      if (r && r.id === lastId(gv) && !seen.has(r.id)) {
        seen.add(r.id);
        const drama = riichiDramaInView(gv, r.seat);
        assert.equal(!!gv.cinema, !!drama, `the pause goes with the rule (${drama})`);
        if (drama) {
          found = gv;
          break;
        }
        plain++;
      }
      if (gv.phase === 'result') {
        if (!gv.result.ready[gv.seat]) await call({ op: 'act', token: me, action: { type: 'ok' } });
      } else if (gv.options && gv.options.kind === 'turn') {
        await call({ op: 'act', token: me, action: { type: 'discard', tile: gv.drawn ?? gv.options.discard[0] } });
      } else if (gv.options) {
        await call({ op: 'act', token: me, action: { type: 'pass' } });
      }
    }
  }
  assert.ok(found, 'a bot declared a dramatic riichi');
  assert.ok(found.cinema.left > 0 && found.cinema.left <= TIMING.cinemaMs);
  const until = now + found.cinema.left;
  // nothing happens until the cinematic is over, and no clock runs before it ends
  now = until - 50;
  const during = (await call({ op: 'poll', token: me, hb: true })).game;
  assert.equal(lastId(during), lastId(found), 'nothing happens during the cinematic');
  assert.ok(during.cinema && during.cinema.left > 0);
  if (during.clock) assert.ok(during.clock.start >= until, 'my clock starts after the cinematic');
  now = until + TIMING.botMs + TIMING.turnMs + TIMING.bankMs + 2000;
  const after = (await call({ op: 'poll', token: me, hb: true })).game;
  assert.equal(after.cinema, null);
  assert.ok(lastId(after) > lastId(found) || after.wallLeft < found.wallLeft, 'play resumes');
});

test('blood drawing (#112): when a payment draws my blood, the result waits for its cinematic', async () => {
  const { TIMING } = await import('../server/handler.js');
  globalThis.__mjStore = new Map();
  const store = createStore({});
  let now = 90_000_000;
  const me = tokens[0];
  let call = null;
  let mine = null; // a result that drew my blood
  let theirs = null; // one that drew only a bot's
  for (let game = 0; game < 12 && !(mine && theirs); game++) {
    const room = `bots-blood-cine-${game}`;
    call = async (body) => (await handle({ room, ...body }, store, now)).body;
    await call({ op: 'join', token: me, name: 'Yo', hb: true, blood: 'akagi' });
    let before = null;
    let key = null;
    for (let step = 0; step < 20000 && !(mine && theirs); step++) {
      now += 300;
      const v = await call({ op: 'poll', token: me, hb: step % 5 === 0 });
      if (v.status !== 'playing') break;
      const gv = v.game;
      const k = `${gv.round}-${gv.kyokuNum}-${gv.honba}`;
      if (gv.phase !== 'result' && gv.phase !== 'coin') before = gv.blood.lost.slice();
      if (gv.phase === 'result' && key !== k && before) {
        key = k;
        const up = gv.blood.lost.map((x, i) => x > before[i]);
        const atResult = { gv, now };
        if (up[gv.seat] && !mine) mine = atResult;
        else if (!up[gv.seat] && up.some(Boolean) && !theirs && !gv.blood.dead.length) theirs = atResult;
      }
      if (gv.phase === 'result') {
        if (!gv.result.ready[gv.seat]) await call({ op: 'act', token: me, action: { type: 'ok' } });
      } else if (gv.options && gv.options.kind === 'coin') {
        await call({ op: 'act', token: me, action: { type: 'coin', call: 'cara' } });
      } else if (gv.options && gv.options.kind === 'turn') {
        await call({ op: 'act', token: me, action: { type: 'discard', tile: gv.drawn ?? gv.options.discard[0] } });
      } else if (gv.options) {
        await call({ op: 'act', token: me, action: { type: 'pass' } });
      }
    }
  }
  assert.ok(mine, 'a hand drew my blood');
  assert.ok(mine.gv.cinema, 'the result waits for the cinematic');
  assert.ok(mine.gv.cinema.left > 0 && mine.gv.cinema.left <= TIMING.bloodCinemaMs);
  assert.equal(mine.gv.cinema.total, TIMING.bloodCinemaMs);
  assert.ok(mine.gv.clock.deadline >= mine.now + mine.gv.cinema.left + TIMING.resultMs - 1, 'the result sheet keeps its whole time');
  assert.ok(theirs, 'a hand drew only a bot\'s blood');
  assert.equal(theirs.gv.cinema, null, 'a bot\'s blood: nobody waits');
});

test('fill with bots: the host starts now and bots take the empty seats', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  const now = 40_000_000;
  // classic: two humans, two bots
  const call = async (room, body) => (await handle({ room, ...body }, store, now)).body;
  await call('f1', { op: 'join', token: tokens[0], name: 'Ana', mode: 'classic' });
  await call('f1', { op: 'join', token: tokens[1], name: 'Beto', mode: 'classic' });
  assert.ok((await call('f1', { op: 'fill', token: tokens[1] })).error, 'only the host fills');
  const started = await call('f1', { op: 'fill', token: tokens[0] });
  assert.equal(started.status, 'playing');
  const names = started.game.players.map((p) => p.name).sort();
  assert.deepEqual(names, ['Ana', 'Beto', 'Bot 1', 'Bot 2']);
  assert.equal(started.game.players.filter((p) => p.bot).length, 2);

  // teams: a host alone, no team picked yet, gets a bot partner and two bot rivals
  await call('f2', { op: 'join', token: tokens[2], name: 'Cata', mode: 'teams' });
  const t = await call('f2', { op: 'fill', token: tokens[2] });
  assert.equal(t.status, 'playing');
  const me = t.game.players[t.game.seat];
  const teams = t.game.players.map((p) => p.team);
  assert.equal(teams.filter((x) => x === 'N').length, 2);
  assert.equal(teams.filter((x) => x === 'S').length, 2);
  assert.ok(t.game.partner, 'a bot partner');
  assert.ok(t.game.players[t.game.partner.seat].bot);
  assert.equal(t.game.players[t.game.partner.seat].team, me.team);
});

test('bot levels: each bot plays at the level chosen for it, practice and fill', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  let now = 12_000_000;
  const call = async (body, room = 'bots-lv') => (await handle({ room, ...body }, store, now)).body;
  const first = await call({ op: 'join', token: tokens[0], name: 'Yo', hb: true, levels: ['hard', 'normal', 'bogus'] });
  const levels = (v) => Object.fromEntries(v.game.players.filter((p) => p.bot).map((p) => [p.name, p.level]));
  assert.deepEqual(levels(first), { 'Bot 1': 'hard', 'Bot 2': 'normal', 'Bot 3': 'normal' });
  const hard = first.game.players.findIndex((p) => p.name === 'Bot 1');
  // the hard bot takes its turns like any other
  let acted = false;
  for (let step = 0; step < 300 && !acted; step++) {
    now += 700;
    const v = await call({ op: 'poll', token: tokens[0], hb: step % 5 === 0 });
    acted = v.game.players[hard].discards.length > 0;
    if (v.game.options && v.game.options.kind === 'turn') {
      await call({ op: 'act', token: tokens[0], action: { type: 'discard', tile: v.game.drawn ?? v.game.options.discard[0] } });
    } else if (v.game.options) await call({ op: 'act', token: tokens[0], action: { type: 'pass' } });
    else if (v.game.phase === 'result') await call({ op: 'act', token: tokens[0], action: { type: 'ok' } });
  }
  assert.ok(acted, 'the hard bot discarded');

  for (const t of tokens.slice(0, 2)) await call({ op: 'join', token: t, name: t.slice(0, 2), hb: true }, 'lv2');
  const filled = await call({ op: 'fill', token: tokens[0], levels: ['normal', 'hard'] }, 'lv2');
  assert.deepEqual(levels(filled), { 'Bot 1': 'normal', 'Bot 2': 'hard' });
});

test('time per action: the opener picks it, the host can change it, everyone sees it', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  const now = 70_000_000;
  const call = async (body) => (await handle({ room: 'tm1', ...body }, store, now)).body;
  assert.equal((await call({ op: 'join', token: tokens[0], name: 'P0', mode: 'teams', timing: 'slow' })).timing, 'slow');
  // a later player's choice does not change the room
  assert.equal((await call({ op: 'join', token: tokens[1], name: 'P1', mode: 'teams', timing: 'fast' })).timing, 'slow');
  assert.ok((await call({ op: 'timing', token: tokens[1], timing: 'fast' })).error, 'only the host');
  assert.ok((await call({ op: 'timing', token: tokens[0], timing: 'eternal' })).error, 'unknown preset');
  await call({ op: 'team', token: tokens[1], team: 'S' });
  assert.equal((await call({ op: 'ready', token: tokens[1], ready: true })).queue[1].ready, true);
  const changed = await call({ op: 'timing', token: tokens[0], timing: 'fast' });
  assert.equal(changed.timing, 'fast');
  assert.equal(changed.queue[1].ready, false, 'changing the time takes "ready" away');
  assert.equal((await call({ op: 'poll', token: tokens[1] })).timing, 'fast');
  // an unknown preset when opening a room falls back to normal
  const other = (await handle({ room: 'tm2', op: 'join', token: tokens[2], name: 'P2', timing: 'x' }, store, now)).body;
  assert.equal(other.timing, 'normal');
});

test('time per action: the server uses the room\'s time, or none at all', async () => {
  const { TIMING, TIME_PRESETS } = await import('../server/handler.js');
  for (const timing of ['fast', 'free']) {
    globalThis.__mjStore = new Map();
    const store = createStore({});
    let now = 80_000_000;
    const call = async (body) => (await handle({ room: `tm-${timing}`, ...body }, store, now)).body;
    await call({ op: 'join', token: tokens[0], name: 'P0', hb: true, timing });
    for (let i = 1; i < 4; i++) await call({ op: 'join', token: tokens[i], name: `P${i}`, hb: true });
    // after the deal animation, whoever has to discard first
    now += TIMING.introMs + 10;
    let views = [];
    for (let i = 0; i < 4; i++) views.push((await call({ op: 'poll', token: tokens[i], hb: true })).game);
    const dealer = views.findIndex((v) => v.options && v.options.kind === 'turn');
    const v = views[dealer];
    assert.equal(v.timing, timing);
    if (timing === 'fast') {
      const { turnMs, bankMs } = TIME_PRESETS.fast;
      assert.equal(v.clock.turnMs, turnMs);
      assert.equal(v.clock.bank, bankMs);
      assert.equal(v.clock.deadline - v.clock.start, turnMs + bankMs);
    } else {
      assert.equal(v.clock.deadline, null);
      assert.equal(v.clock.turnMs, null);
      // an hour later (everyone still online) the dealer is still to play
      now += 3600_000;
      for (let i = 0; i < 4; i++) views[i] = (await call({ op: 'poll', token: tokens[i], hb: true })).game;
      assert.equal(views[dealer].options.kind, 'turn');
      assert.equal(views[dealer].events.length, v.events.length);
    }
  }
});

test('each player sits as the character they chose; bots take the ones left', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  const now = 1_000_000;
  const call = async (body) => (await handle({ room: 'chars', ...body }, store, now)).body;
  const first = await call({ op: 'join', token: tokens[0], name: 'P0', character: 'momo', hb: true });
  assert.equal(first.queue[0].character, 'momo');
  // an unknown character falls back to the first of the list
  assert.equal((await call({ op: 'join', token: tokens[1], name: 'P1', character: 'nadie', hb: true })).queue[1].character, 'genzo');
  // changing it in the waiting room
  assert.ok((await call({ op: 'character', token: tokens[1], character: 'nadie' })).error);
  assert.ok((await call({ op: 'character', token: tokens[2], character: 'kaito' })).error, 'only who is in the room');
  assert.equal((await call({ op: 'character', token: tokens[1], character: 'tatsuo' })).queue[1].character, 'tatsuo');
  const game = (await call({ op: 'fill', token: tokens[0] })).game;
  const cast = game.players.map((p) => p.character);
  assert.equal(cast[game.seat], 'momo');
  assert.equal(new Set(cast).size, 4, 'the bots take characters nobody picked');
  assert.ok(game.players.some((p) => !p.bot && p.character === 'tatsuo'));
  assert.ok((await call({ op: 'character', token: tokens[0], character: 'kaito' })).error, 'not once the game started');
});

test('wall: the opener picks it, the host can change it, and the game is dealt with it', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  const now = 71_000_000;
  const call = async (body, room = 'wl1') => (await handle({ room, ...body }, store, now)).body;
  assert.equal((await call({ op: 'join', token: tokens[0], name: 'P0' })).wall, 'normal');
  assert.equal((await call({ op: 'join', token: tokens[1], name: 'P1', wall: 'yakuman' })).wall, 'normal', 'a later player does not change it');
  assert.ok((await call({ op: 'wall', token: tokens[1], wall: 'yakuman' })).error, 'only the host');
  assert.ok((await call({ op: 'wall', token: tokens[0], wall: 'lava' })).error, 'unknown wall');
  assert.equal((await call({ op: 'wall', token: tokens[0], wall: 'yakuman' })).wall, 'yakuman');
  const filled = await call({ op: 'fill', token: tokens[0] });
  assert.ok(!filled.error, filled.error);
  const { game } = await call({ op: 'poll', token: tokens[0] });
  assert.equal(game.wallMode, 'yakuman');
  assert.ok(game.fluid && game.fluid.yakuman, 'somebody is being fed a yakuman, and everybody is told');
  // a room opened without asking plays with the usual wall
  const usual = await call({ op: 'join', token: tokens[2], name: 'P2', hb: true }, 'wl2');
  assert.equal(usual.wall, 'normal');
});

test('washizu tiles: the opener picks them, the host can change them, and every view shows the rivals\' glass tiles only', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  const now = 72_000_000;
  const call = async (body, room = 'wz1') => (await handle({ room, ...body }, store, now)).body;
  assert.equal((await call({ op: 'join', token: tokens[0], name: 'P0' })).tiles, 'normal');
  assert.equal((await call({ op: 'join', token: tokens[1], name: 'P1', tiles: 'washizu' })).tiles, 'normal', 'a later player does not change them');
  assert.ok((await call({ op: 'tiles', token: tokens[1], tiles: 'washizu' })).error, 'only the host');
  assert.ok((await call({ op: 'tiles', token: tokens[0], tiles: 'oro' })).error, 'unknown tiles');
  assert.equal((await call({ op: 'tiles', token: tokens[0], tiles: 'washizu' })).tiles, 'washizu');
  const filled = await call({ op: 'fill', token: tokens[0] });
  assert.ok(!filled.error, filled.error);
  const { game } = await call({ op: 'poll', token: tokens[0] });
  assert.equal(game.tiles, 'washizu');
  assert.equal(game.config.washizu, true);
  assert.equal(game.players[game.seat].glass, null, 'my own hand is mine already');
  for (const [i, p] of game.players.entries()) {
    if (i === game.seat) continue;
    const seen = [...p.glass.hand, ...(p.glass.drawn !== null ? [p.glass.drawn] : [])];
    assert.ok(seen.every((id) => id % 4 !== 0), 'never an opaque copy');
    assert.ok(seen.length <= p.handCount + (p.hasDrawn ? 1 : 0));
  }
  // a room opened without asking plays with the usual tiles
  const usual = await call({ op: 'join', token: tokens[2], name: 'P2', hb: true, room: 'wz2' }, 'wz2');
  assert.equal(usual.tiles, 'normal');
});

test('venue: the opener picks it, the host can change it without unreadying anybody, and the views say how long the hand has run', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  let now = 74_000_000;
  const call = async (body, room = 've1') => (await handle({ room, ...body }, store, now)).body;
  assert.equal((await call({ op: 'join', token: tokens[0], name: 'P0', mode: 'teams', venue: 'auto' })).venue, 'auto');
  assert.equal((await call({ op: 'join', token: tokens[1], name: 'P1', mode: 'teams', venue: 'salon' })).venue, 'auto', 'a later player does not change it');
  await call({ op: 'team', token: tokens[1], team: 'S' });
  await call({ op: 'ready', token: tokens[1], ready: true });
  assert.ok((await call({ op: 'venue', token: tokens[1], venue: 'salon' })).error, 'only the host');
  assert.ok((await call({ op: 'venue', token: tokens[0], venue: 'playa' })).error, 'unknown venue');
  const changed = await call({ op: 'venue', token: tokens[0], venue: 'salon' });
  assert.equal(changed.venue, 'salon');
  assert.equal(changed.queue[1].ready, true, 'only the look: nobody has to get ready again');
  await call({ op: 'venue', token: tokens[0], venue: 'auto' });
  const filled = await call({ op: 'fill', token: tokens[0] });
  assert.ok(!filled.error, filled.error);
  const first = (await call({ op: 'poll', token: tokens[0] })).game;
  assert.equal(first.venue, 'auto');
  assert.equal(first.handMs, 0, 'the hand has just started');
  assert.ok(first.intro);
  now += 25_000;
  const later = (await call({ op: 'poll', token: tokens[0] })).game;
  assert.equal(later.handMs, 25_000);
  assert.equal(later.intro, null);
  // a room opened without asking plays in the parlour
  assert.equal((await call({ op: 'join', token: tokens[2], name: 'P2', hb: true }, 've2')).venue, 'salon');
});

test('blood duel: the opener picks it, the host can change it, and the game bleeds at its rate', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  const now = 73_000_000;
  const call = async (body, room = 'bl1') => (await handle({ room, ...body }, store, now)).body;
  assert.equal((await call({ op: 'join', token: tokens[0], name: 'P0' })).blood, 'none');
  assert.equal((await call({ op: 'join', token: tokens[1], name: 'P1', blood: 'akagi' })).blood, 'none', 'a later player does not change it');
  assert.ok((await call({ op: 'blood', token: tokens[1], blood: 'akagi' })).error, 'only the host');
  assert.ok((await call({ op: 'blood', token: tokens[0], blood: 'mucha' })).error, 'unknown mode');
  assert.equal((await call({ op: 'blood', token: tokens[0], blood: 'akagi' })).blood, 'akagi');
  await call({ op: 'fill', token: tokens[0] });
  const { game } = await call({ op: 'poll', token: tokens[0] });
  assert.equal(game.bloodMode, 'akagi');
  assert.equal(game.blood.rate, 100);
  assert.deepEqual(game.blood.duelists, [0, 1, 2, 3], 'on their own, everybody bleeds');
  // without asking: no blood
  const usual = await call({ op: 'join', token: tokens[2], name: 'P2', room: 'bl2' }, 'bl2');
  assert.equal(usual.blood, 'none');
});

test('blood duel by teams: one duelist per team, the one who came first', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  let now = 74_000_000;
  const call = async (body, room = 'bl3') => (await handle({ room, ...body }, store, now)).body;
  for (let i = 0; i < 4; i++) await call({ op: 'join', token: tokens[i], name: `P${i}`, hb: true, mode: 'teams', blood: 'washizu' });
  for (let i = 0; i < 4; i++) {
    await call({ op: 'team', token: tokens[i], team: i < 2 ? 'N' : 'S' });
    await call({ op: 'ready', token: tokens[i], ready: true });
  }
  const { game } = await call({ op: 'start', token: tokens[0] });
  const names = game.blood.duelists.map((x) => game.players[x].name).sort();
  assert.deepEqual(names, ['P0', 'P2']);
  assert.ok(game.blood.duelists.includes(0) || game.blood.duelists.includes(1));
  assert.ok(game.blood.duelists.includes(2) || game.blood.duelists.includes(3));
  // practice by teams: the player is the duelist, Bot 1 the support
  const practice = await call({ op: 'join', token: tokens[0], name: 'Yo', mode: 'teams', blood: 'akagi' }, 'bots-bl4');
  const me = practice.game.seat;
  assert.ok(practice.game.blood.duelists.includes(me));
  assert.ok(!practice.game.blood.duelists.includes(practice.game.partner.seat));
});

test('blood duel by teams: a player asks to be the duelist in the waiting room', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  const now = 75_000_000;
  const call = async (body, room = 'bl5') => (await handle({ room, ...body }, store, now)).body;
  for (let i = 0; i < 4; i++) await call({ op: 'join', token: tokens[i], name: `P${i}`, hb: true, mode: 'teams' });
  for (let i = 0; i < 4; i++) {
    await call({ op: 'team', token: tokens[i], team: i < 2 ? 'N' : 'S' });
    await call({ op: 'ready', token: tokens[i], ready: true });
  }
  const who = (view) => view.queue.filter((q) => q.duelist).map((q) => q.name).sort();
  // without blood there is no duelist to show, and nobody can ask
  let view = await call({ op: 'poll', token: tokens[0] });
  assert.deepEqual(who(view), []);
  assert.ok((await call({ op: 'duelist', token: tokens[1] })).error);
  view = await call({ op: 'blood', token: tokens[0], blood: 'washizu' });
  // nobody chose: the first of each team who came in
  assert.deepEqual(who(view), ['P0', 'P2']);
  for (let i = 0; i < 4; i++) await call({ op: 'ready', token: tokens[i], ready: true });
  // P1 asks: P0 stops being the duelist and both lose "ready"
  view = await call({ op: 'duelist', token: tokens[1] });
  assert.deepEqual(who(view), ['P1', 'P2']);
  assert.deepEqual(view.queue.map((q) => q.ready), [false, false, true, true]);
  assert.equal((await call({ op: 'duelist', token: tokens[1] })).version, view.version, 'asking again changes nothing');
  // changing team leaves the old team with its first player again
  view = await call({ op: 'team', token: tokens[1], team: null });
  assert.deepEqual(who(view), ['P0', 'P2']);
  assert.ok((await call({ op: 'duelist', token: tokens[1] })).error, 'without a team');
  await call({ op: 'team', token: tokens[1], team: 'N' });
  await call({ op: 'duelist', token: tokens[1] });
  await call({ op: 'duelist', token: tokens[3] });
  for (let i = 0; i < 4; i++) await call({ op: 'ready', token: tokens[i], ready: true });
  const { game } = await call({ op: 'start', token: tokens[0] });
  assert.deepEqual(game.blood.duelists.map((x) => game.players[x].name).sort(), ['P1', 'P3']);
});

// ------------------------------------------------------------ Tōzai (#74)

const tozaiTokens = ['a', 'b', 'c', 'd', 'e', 'f', '1', '2'].map((c) => c.repeat(32));

// Eight players join a Tōzai room and take the pairs in order (P0 and P1 in
// E1, P2 and P3 in E2, ...: the even ones start playing), get ready and the
// host starts. Returns the call helper.
async function startTozai(store, room, now, extra = {}) {
  const call = async (body) => (await handle({ room, ...body }, store, now)).body;
  for (let i = 0; i < 8; i++) await call({ op: 'join', token: tozaiTokens[i], name: `P${i}`, hb: true, mode: 'tozai', ...extra });
  for (let i = 0; i < 8; i++) {
    await call({ op: 'team', token: tozaiTokens[i], team: ['E1', 'E2', 'W1', 'W2'][i >> 1] });
    await call({ op: 'ready', token: tozaiTokens[i], ready: true });
  }
  const r = await call({ op: 'start', token: tozaiTokens[0] });
  assert.equal(r.status, 'playing');
  return call;
}

// Who is where: for each seat, the token playing it and the one on its bench.
async function tozaiSeats(call) {
  const seats = [{}, {}, {}, {}];
  for (const token of tozaiTokens) {
    const v = (await call({ op: 'poll', token })).game;
    seats[v.seat][v.bench ? 'bench' : 'active'] = token;
  }
  return seats;
}

// One action of whoever has a decision (the drawn tile out, pass, ok).
// Returns { token, seat, discard } or null when nobody has one.
async function tozaiStep(call, seats) {
  for (const s of seats) {
    const v = (await call({ op: 'poll', token: s.active })).game;
    const o = v.options;
    if (!o) continue;
    let action;
    if (o.kind === 'turn') action = { type: 'discard', tile: o.discard.includes(v.drawn) ? v.drawn : o.discard[o.discard.length - 1] };
    else if (o.kind === 'response') action = { type: 'pass' };
    else continue;
    const r = await call({ op: 'act', token: s.active, action });
    assert.equal(r.error, undefined);
    return { token: s.active, seat: v.seat, discard: o.kind === 'turn' };
  }
  for (const s of seats) {
    const v = (await call({ op: 'poll', token: s.active })).game;
    if (v.phase === 'result' && !v.result.ready[v.seat]) {
      await call({ op: 'act', token: s.active, action: { type: 'ok' } });
      return { token: s.active, seat: v.seat, discard: false };
    }
  }
  return null;
}

test('Tōzai waiting room: eight players, pairs of two, the relief, ready and host start', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  const now = 80_000_000;
  const call = async (body) => (await handle({ room: 'tz1', ...body }, store, now)).body;
  for (let i = 0; i < 8; i++) {
    const r = await call({ op: 'join', token: tozaiTokens[i], name: `P${i}`, hb: true, mode: 'tozai' });
    assert.equal(r.mode, 'tozai');
    assert.equal(r.size, 8);
    assert.equal(r.queue.length, i + 1);
    assert.equal(r.status, 'lobby', 'Tōzai waits for the host');
  }
  assert.match((await call({ op: 'join', token: '9'.repeat(32), name: 'X', mode: 'tozai' })).error, /llena \(8\/8\)/);
  assert.ok((await call({ op: 'join', token: '8'.repeat(32), name: 'Y', mode: 'teams' })).error, 'mode must match the room');
  // the blood duel stays off in Tōzai
  assert.ok((await call({ op: 'blood', token: tozaiTokens[0], blood: 'washizu' })).error);
  // pairs: two to a pair; the first to take it plays first
  await call({ op: 'team', token: tozaiTokens[1], team: 'E1' });
  await call({ op: 'team', token: tozaiTokens[0], team: 'E1' });
  assert.match((await call({ op: 'team', token: tozaiTokens[2], team: 'E1' })).error, /completa/);
  assert.ok((await call({ op: 'team', token: tozaiTokens[2], team: 'N' })).error === undefined);
  let view = await call({ op: 'poll', token: tozaiTokens[0] });
  assert.equal(view.queue[0].team, 'E1');
  assert.equal(view.queue[0].relief, true, 'P0 came into the pair after P1');
  assert.equal(view.queue[1].relief, false);
  assert.equal(view.queue[2].team, null, 'not a pair: no pair');
  for (let i = 2; i < 8; i++) await call({ op: 'team', token: tozaiTokens[i], team: ['E2', 'W1', 'W2'][(i >> 1) - 1] });
  for (let i = 0; i < 8; i++) await call({ op: 'ready', token: tozaiTokens[i], ready: true });
  // the host picks the relief: 6 by default; changing it takes "ready" away
  assert.equal(view.relayEvery, 6);
  assert.ok((await call({ op: 'relay', token: tozaiTokens[1], relay: 10 })).error, 'only the host');
  assert.ok((await call({ op: 'relay', token: tozaiTokens[0], relay: 7 })).error, 'only the options');
  view = await call({ op: 'relay', token: tozaiTokens[0], relay: 10 });
  assert.equal(view.relayEvery, 10);
  assert.ok(view.queue.every((q) => !q.ready));
  assert.match((await call({ op: 'start', token: tozaiTokens[0] })).error, /listos/);
  for (let i = 0; i < 8; i++) await call({ op: 'ready', token: tozaiTokens[i], ready: true });
  assert.ok((await call({ op: 'start', token: tozaiTokens[1] })).error, 'only the host starts');
  const { game } = await call({ op: 'start', token: tozaiTokens[0] });
  assert.equal(game.relay.every, 10);
  // each side takes two seats side by side
  const sides = game.players.map((p) => p.team);
  assert.equal(sides[0], sides[1]);
  assert.equal(sides[2], sides[3]);
  assert.notEqual(sides[0], sides[2]);
  assert.deepEqual([...new Set(sides)].sort(), ['E', 'W']);
  // P1 plays first in E1, P0 waits; the others, the even ones
  const seats = await tozaiSeats(call);
  const names = seats.map((s) => [tozaiTokens.indexOf(s.active), tozaiTokens.indexOf(s.bench)]);
  assert.deepEqual(names.map(([a, b]) => `${a}-${b}`).sort(), ['1-0', '2-3', '4-5', '6-7']);
  const e1 = game.relay.seats.find((s) => s.pair === 'E1');
  assert.equal(e1.pairName, 'P1 y P0');
  assert.equal(e1.left, 10);
});

test('Tōzai relief: every 6 discards of a seat its players swap, and the count goes on from hand to hand', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  const now = 81_000_000;
  const call = await startTozai(store, 'tz2', now);
  let seats = await tozaiSeats(call);
  const discards = [0, 0, 0, 0];
  let hands = 0;
  let lastKey = null;
  let swaps = 0;
  for (let steps = 0; hands < 2 || discards.reduce((a, b) => a + b) < 90; steps++) {
    assert.ok(steps < 2000, 'terminates');
    const done = await tozaiStep(call, seats);
    assert.ok(done, 'somebody always has a decision');
    const v = (await call({ op: 'poll', token: seats[0].active })).game;
    const key = `${v.round}-${v.kyokuNum}-${v.honba}`;
    if (key !== lastKey && v.phase === 'turn') {
      hands++;
      lastKey = key;
      // a new hand does not start the count again
      if (hands === 2) {
        assert.ok(v.relay.seats.some((s) => s.left !== 6), 'the count was not reset');
      }
    }
    if (!done.discard) continue;
    discards[done.seat]++;
    const before = seats[done.seat];
    const after = (await tozaiSeats(call))[done.seat];
    if (discards[done.seat] % 6 === 0) {
      // the relief takes the seat right after the sixth discard
      assert.equal(after.active, before.bench);
      assert.equal(after.bench, before.active);
      assert.equal(v.relay.last.seat, done.seat);
      swaps++;
    } else {
      assert.deepEqual(after, before);
    }
    seats = await tozaiSeats(call);
    for (let i = 0; i < 4; i++) assert.equal(v.relay.seats[i].left, 6 - (discards[i] % 6));
  }
  assert.ok(swaps >= 12);
  assert.ok(hands >= 2);
});

test('Tōzai bench: sees only the pair\'s hand, cannot act, and asks the one playing for a tile', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  const now = 82_000_000;
  const call = await startTozai(store, 'tz3', now);
  const seats = await tozaiSeats(call);
  for (const [i, s] of seats.entries()) {
    const active = await call({ op: 'poll', token: s.active });
    const bench = await call({ op: 'poll', token: s.bench });
    const b = bench.game;
    assert.equal(b.seat, i);
    assert.equal(b.bench, true);
    assert.equal(active.game.bench, false);
    // the pair's hand, live, as the one playing it sees it
    assert.deepEqual(b.hand, active.game.hand);
    assert.equal(b.drawn, active.game.drawn);
    assert.deepEqual(b.partner.hand, b.hand);
    assert.equal(b.partner.bench, true);
    // no decisions, no clock, and never a rival's hand
    assert.equal(b.options, null);
    assert.equal(b.clock, null);
    assert.equal(JSON.stringify(bench).includes('"hands"'), false);
    assert.ok(b.players.every((p) => !('hand' in p)));
    assert.equal(b.players[i].name, active.game.players[i].name, 'the seat shows who plays it');
    if (active.game.options) {
      const r = await call({ op: 'act', token: s.bench, action: { type: 'discard', tile: active.game.options.discard[0] } });
      assert.match(r.error, /relevo/);
    }
  }
  // the bench asks: only the one playing the seat sees it; the one playing cannot ask
  const s0 = seats[0];
  const wanted = (await call({ op: 'poll', token: s0.bench })).game.partner.hand[0];
  assert.ok((await call({ op: 'request', token: s0.active, tile: wanted })).error);
  const asked = await call({ op: 'request', token: s0.bench, tile: wanted, noRiichi: true });
  assert.equal(asked.game.partner.myRequest, wanted);
  assert.equal(asked.game.partner.myNoRiichi, true);
  const playing = (await call({ op: 'poll', token: s0.active })).game;
  assert.equal(playing.partnerRequest, wanted);
  assert.equal(playing.partnerNoRiichi, true);
  for (const s of seats.slice(1)) {
    const v = (await call({ op: 'poll', token: s.active })).game;
    assert.equal(v.partnerRequest, null, 'nobody else sees it');
    assert.equal(v.partnerNoRiichi, false);
  }
});

test('Tōzai relief with riichi declared: the one who comes in keeps the riichi and plays it out', async () => {
  const { Game } = await import('../server/engine/game.js');
  const { parseIds } = await import('../public/js/shared/tiles.js');
  globalThis.__mjStore = new Map();
  const store = createStore({});
  const now = 83_000_000;
  const call = await startTozai(store, 'tz4', now);
  // a dealt hand where the dealer (seat 0) is tenpai and draws a west wind,
  // with the seat one discard away from its relief
  const g = Game.create(['A', 'B', 'C', 'D']);
  const used = new Set();
  const k = g.s.k;
  k.hands = ['123m456p789s1122z', '456m123p123s4567z', '789m789p456s4567z', '111m999p999s4567z'].map((h) => parseIds(h, used));
  const first = parseIds('3z', used);
  const rest = Array.from({ length: 136 }, (_, i) => i).filter((i) => !used.has(i));
  k.dead = rest.splice(rest.length - 14, 14);
  k.wall = [...first, ...rest];
  k.drawn = null;
  g.draw(0);
  const key = 'mj:room:tz4';
  const room = JSON.parse(globalThis.__mjStore.get(key).v);
  room.game = g.s;
  room.relay.counts[0] = 5;
  room.relay.seen = 0;
  globalThis.__mjStore.get(key).v = JSON.stringify(room);
  let seats = await tozaiSeats(call);
  const { active, bench } = seats[0];
  const v0 = (await call({ op: 'poll', token: active })).game;
  const west = v0.drawn;
  assert.ok(v0.options.riichi.includes(west));
  await call({ op: 'act', token: active, action: { type: 'riichi', tile: west } });
  seats = await tozaiSeats(call);
  assert.equal(seats[0].active, bench, 'the riichi discard was the sixth: the relief comes in');
  const incoming = await call({ op: 'poll', token: bench });
  assert.equal(incoming.game.bench, false);
  assert.equal(incoming.game.relay.last.seat, 0);
  assert.equal(incoming.game.relay.seats[0].left, 6);
  // the others play on until the seat's turn comes back
  for (let i = 0; i < 20; i++) {
    const v = (await call({ op: 'poll', token: bench })).game;
    if (v.options && v.options.kind === 'turn') break;
    assert.ok(await tozaiStep(call, seats));
  }
  const v = await call({ op: 'poll', token: bench });
  assert.equal(v.game.players[0].riichi, true, 'the riichi stays with the seat');
  assert.equal(v.game.options.kind, 'turn');
  assert.equal(v.game.clock.auto, true, 'in riichi, the tsumogiri is automatic');
  assert.equal(v.game.options.riichi.length, 0);
});

test('Tōzai practice: the player starts, Bot 1 is the relief, and the bots fill the other pairs', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  let now = 84_000_000;
  const call = async (body) => (await handle({ room: 'bots-z-test', ...body }, store, now)).body;
  const r = await call({ op: 'join', token: tokens[0], name: 'Yo', hb: true, mode: 'tozai', relay: 3, blood: 'washizu', cheats: 'garito' });
  assert.equal(r.status, 'playing');
  const v = r.game;
  assert.equal(v.bench, false);
  assert.equal(v.relay.every, 3);
  assert.equal(v.blood, null, 'no blood duel in Tōzai');
  assert.equal(v.cheats, null, 'no tricks in Tōzai');
  const mine = v.relay.seats[v.seat];
  assert.equal(mine.bench, 'Bot 1');
  assert.equal(mine.benchBot, true);
  assert.equal(mine.pairName, 'Yo y Bot 1');
  const bots = v.relay.seats.flatMap((s, i) => (i === v.seat ? [] : [v.players[i].name, s.bench]));
  assert.deepEqual(bots.sort(), ['Bot 2', 'Bot 3', 'Bot 4', 'Bot 5', 'Bot 6', 'Bot 7']);
  // the game runs with bots coming in and out: after my third discard Bot 1
  // plays my seat, and I watch from the bench
  let swapped = false;
  for (let i = 0; i < 400 && !swapped; i++) {
    now += 2000;
    const w = (await call({ op: 'poll', token: tokens[0] })).game;
    if (w.bench) swapped = true;
  }
  assert.ok(swapped, 'Bot 1 comes in');
  const w = (await call({ op: 'poll', token: tokens[0] })).game;
  assert.equal(w.players[w.seat].name, 'Bot 1');
  assert.equal(w.relay.seats[w.seat].bench, 'Yo');
  // and the bot gives the seat back three discards later
  let back = false;
  for (let i = 0; i < 400 && !back; i++) {
    now += 2000;
    back = (await call({ op: 'poll', token: tokens[0] })).game.bench === false;
  }
  assert.ok(back, 'I come back in');
});

test('Tōzai fill and abandon: bots take the free places; leaving from the bench keeps the game', async () => {
  globalThis.__mjStore = new Map();
  const store = createStore({});
  const now = 85_000_000;
  const call = async (body) => (await handle({ room: 'tz6', ...body }, store, now)).body;
  await call({ op: 'join', token: tozaiTokens[0], name: 'P0', hb: true, mode: 'tozai' });
  await call({ op: 'join', token: tozaiTokens[1], name: 'P1', hb: true, mode: 'tozai' });
  await call({ op: 'team', token: tozaiTokens[1], team: 'W2' });
  const r = await call({ op: 'fill', token: tozaiTokens[0] });
  assert.equal(r.status, 'playing');
  const seats = r.game.relay.seats;
  // each human plays a pair of their own, a bot as relief
  const p0 = r.game.seat;
  assert.equal(r.game.players[p0].name, 'P0');
  assert.equal(seats[p0].benchBot, true);
  const p1 = seats.findIndex((s) => s.pair === 'W2');
  assert.equal(r.game.players[p1].name, 'P1');
  assert.equal(r.game.players.filter((p) => p.bot).length, 2);
  // abandoning keeps the seat on autopilot while a human is left
  const a = await call({ op: 'abandon', token: tozaiTokens[0] });
  assert.equal(a.abandoned, true);
  assert.equal((await call({ op: 'poll', token: tozaiTokens[1] })).status, 'playing');
  // and back
  const back = await call({ op: 'join', token: tozaiTokens[0], name: 'P0', mode: 'tozai' });
  assert.equal(back.game.seat, p0);
  await call({ op: 'abandon', token: tozaiTokens[0] });
  const last = await call({ op: 'abandon', token: tozaiTokens[1] });
  assert.equal(last.status, 'lobby', 'the last human frees the room');
});

test('Tōzai with spectators and records (#67): the bench cannot watch, and seats are named by pair', async () => {
  const { recordKeys } = await import('../server/handler.js');
  globalThis.__mjStore = new Map();
  const store = createStore({});
  const now = 86_000_000;
  const call = await startTozai(store, 'tz7', now);
  const seats = await tozaiSeats(call);
  // the one on the bench plays at this table: no open hands for them
  const benchWatch = await call({ op: 'watch', token: seats[0].bench });
  assert.equal(benchWatch.watch.refused, true);
  assert.equal((await call({ op: 'watch', token: seats[0].active })).watch.refused, true);
  const stranger = await call({ op: 'watch', token: '9'.repeat(32) });
  assert.equal(stranger.watch.refused, undefined);
  assert.ok(stranger.watch.names.every((n) => / y /.test(n)), 'pairs, as in the results');
  // somebody who tries to join sees the pairs
  const late = await call({ op: 'poll', token: '9'.repeat(32) });
  assert.equal(late.spectator, true);
  assert.ok(late.names.every((n) => / y /.test(n)));
  // the record names each seat by its pair, and keeps the mode
  const room = JSON.parse(globalThis.__mjStore.get('mj:room:tz7').v);
  const meta = JSON.parse(await store.get(recordKeys.game(room.recordId)));
  assert.equal(meta.mode, 'tozai');
  assert.deepEqual(meta.players.map((p) => p.name), room.seats.map((s) => s.pairName));
  assert.equal(JSON.stringify(meta).includes(tozaiTokens[0]), false, 'never the tokens');
});
