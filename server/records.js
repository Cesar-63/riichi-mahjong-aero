// Where a game's record lives in the store (#67): what the game was
// (players, rules, its hands, the result) and each hand apart, as
// Game.closeRecord leaves it. Kept a year unless RECORD_DAYS says.
const env = (typeof process !== 'undefined' && process.env) || {};

export const RECORD_TTL = Number(env.RECORD_DAYS || 365) * 24 * 3600 * 1000;

export const recordKeys = {
  game: (id) => `mj:rec:${id}`,
  hand: (id, n) => `mj:rec:${id}:${n}`,
};

export const isRecordId = (id) => /^[a-f0-9]{16}$/.test(String(id || ''));

export const newRecordId = () => [...globalThis.crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
