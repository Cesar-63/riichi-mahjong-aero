// Vercel Function: POST /api/replay  (body: { op, id, n, seat }): saved
// games, watched again (server/replay.js)
import { replayApi } from '../server/replay.js';
import { createStore } from '../server/store.js';

const store = createStore();

export async function POST(request) {
  let body = {};
  try {
    body = await request.json();
  } catch {
    // empty or invalid body falls through to a 404 from replayApi()
  }
  try {
    const res = await replayApi(body, store);
    return Response.json(res.body, { status: res.status, headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'error interno' }, { status: 500 });
  }
}
