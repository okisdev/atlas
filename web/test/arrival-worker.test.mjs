import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../src/worker/index.ts';

test('arrival lookup only accepts real stop codes, only forwards the code, and never caches failures', async (t) => {
  const ask = (path, opts = {}, env = {}) =>
    worker.fetch(new Request('https://atlas.harisfox.com/transit/sg/arrivals/' + path, opts), env);
  let mode = 'ok';
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (req) => {
    requests.push(String(req.url));
    if (mode === 'bad') return Response.json({ unknown: true });
    if (mode === 'large') return new Response(' '.repeat(270000));
    return Response.json({ services: [] });
  });
  for (const code of ['00000', '9023', '09023/x', 'not-a-stop']) assert.equal((await ask(code)).status, 404);
  assert.equal((await ask('09023', { method: 'POST' })).status, 405);
  assert.equal((await ask('09023', { method: 'HEAD' })).status, 200);
  assert.equal(
    (
      await ask(
        '09023',
        { headers: { 'CF-Connecting-IP': '192.0.2.1' } },
        { LIMITER: { limit: async () => ({ success: false }) } },
      )
    ).status,
    429,
  );
  assert.equal(requests.length, 0);
  const reply = await ask('09023?extra=ignored');
  assert.equal(reply.status, 200);
  assert.deepEqual(requests, ['https://arrivelah2.busrouter.sg/?id=09023']);
  assert.equal((await reply.json()).stop, '09023');
  for (mode of ['bad', 'large']) {
    const bad = await ask('09023');
    assert.equal(bad.status, 503);
    assert.equal(bad.headers.get('Cache-Control'), 'no-store');
  }
});
