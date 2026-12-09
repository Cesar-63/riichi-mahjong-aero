import test from 'node:test';
import assert from 'node:assert/strict';
import { isAllLast, lastPlace, riichiDrama, riichiDramaInView, grappleRon } from '../public/js/shared/drama.js';

test('all last: the last hand of the last round, and every hand of an extension', () => {
  // East only (tonpuusen)
  assert.equal(isAllLast({ round: 0, kyokuNum: 2, rounds: 1 }), false);
  assert.equal(isAllLast({ round: 0, kyokuNum: 3, rounds: 1 }), true);
  assert.equal(isAllLast({ round: 1, kyokuNum: 0, rounds: 1 }), true, 'an extension: any hand can end the game');
  // East and South (hanchan)
  assert.equal(isAllLast({ round: 0, kyokuNum: 3, rounds: 2 }), false);
  assert.equal(isAllLast({ round: 1, kyokuNum: 3, rounds: 2 }), true);
});

test('last place: points, then the seat order on a tie, the dead of a blood duel last', () => {
  assert.equal(lastPlace([25000, 18000, 30000, 27000]), 1);
  assert.equal(lastPlace([25000, 25000, 25000, 25000]), 3, 'all even: the last seat');
  assert.equal(lastPlace([20000, 30000, 20000, 30000]), 2);
  assert.equal(lastPlace([10000, 30000, 20000, 40000], [3]), 3);
});

test('a riichi is dramatic when its player is last, or in all last', () => {
  const east1 = { round: 0, kyokuNum: 0, rounds: 1 };
  assert.equal(riichiDrama({ ...east1, seat: 1, scores: [25000, 18000, 30000, 27000] }), 'last');
  assert.equal(riichiDrama({ ...east1, seat: 0, scores: [25000, 18000, 30000, 27000] }), null);
  // the declarer's 1000 already on the table count back: last before declaring, not because of it
  assert.equal(riichiDrama({ ...east1, seat: 0, scores: [24000, 24500, 26000, 25500], paid: true }), null);
  assert.equal(riichiDrama({ ...east1, seat: 0, scores: [24000, 24500, 26000, 25500], paid: false }), 'last');
  // all last: anybody, the leader too
  assert.equal(riichiDrama({ round: 0, kyokuNum: 3, rounds: 1, seat: 2, scores: [25000, 18000, 40000, 17000] }), 'all-last');
});

test('the same from a view of the table', () => {
  const v = {
    round: 0,
    kyokuNum: 1,
    config: { rounds: 1 },
    blood: null,
    players: [{ score: 30000, riichi: false }, { score: 21000, riichi: true }, { score: 25000, riichi: false }, { score: 23000, riichi: false }],
  };
  // seat 1 paid its stick: 22000 before declaring, still last
  assert.equal(riichiDramaInView(v, 1), 'last');
  assert.equal(riichiDramaInView(v, 2), null);
  assert.equal(riichiDramaInView({ ...v, kyokuNum: 3 }, 2), 'all-last');
});

test('blood drawn (#112): the seats whose cc lost went up, never those who do not bleed', async () => {
  const { bled } = await import('../public/js/shared/blood.js');
  assert.deepEqual(bled([0, 300, 1200, 0], [100, 300, 1500, 0]), [0, 2]);
  assert.deepEqual(bled([500, 0, 0, 0], [200, 0, 0, 0]), [], 'winning blood back is no drawing');
  assert.deepEqual(bled([0, null, 0, null], [0, null, 400, null]), [2], 'by teams the supports do not bleed');
  assert.deepEqual(bled(null, [100, 0, 0, 0]), [], 'nothing known before: nobody');
});

test('grapple (#136): a wrestler winning by ron, also in a double ron; never by tsumo', () => {
  const who = ['genzo', 'luchador', 'momo', 'luchador'];
  const of = (x) => who[x];
  const ron = (seat, from) => ({ seat, from, tsumo: false });
  assert.equal(grappleRon({ type: 'agari', wins: [ron(1, 0)] }, of, ['luchador']), 1);
  assert.equal(grappleRon({ type: 'agari', wins: [ron(2, 0), ron(3, 0)] }, of, ['luchador']), 3, 'double ron: the wrestler among the winners');
  assert.equal(grappleRon({ type: 'agari', wins: [ron(2, 1)] }, of, ['luchador']), null, 'he dealt in: no grapple');
  assert.equal(grappleRon({ type: 'agari', wins: [{ seat: 1, from: 1, tsumo: true }] }, of, ['luchador']), null, 'tsumo');
  assert.equal(grappleRon({ type: 'ryuukyoku' }, of, ['luchador']), null);
  assert.equal(grappleRon({ type: 'agari', wins: [ron(1, 0)] }, of, []), null);
});
