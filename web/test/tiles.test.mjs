import assert from 'node:assert/strict';
import test from 'node:test';
import { zxyToTileId } from 'pmtiles';
import { watchBasemap } from '../src/page/basemap.ts';
import { canPreload, detailReader } from '../src/page/loading.ts';
import { edition, tileAt, destinationTiles } from '../src/tiles.ts';
import worker from '../src/worker/index.ts';

const path = (address) => `/tiles/${edition}/${address}.mvt`;
const read = (address, bucket, options) =>
  worker.fetch(new Request('https://atlas.harisfox.com' + address, options), { GROUND: bucket });

test('only published map ranges have an archive', () => {
  for (const [city, coordinates] of [
    ['shanghai', '14/13720/6694'],
    ['hong-kong', '14/13387/7151'],
    ['tokyo', '14/14552/6451'],
    ['taipei', '14/13724/7014'],
    ['new-york', '14/4824/6157'],
  ])
    assert.equal(tileAt(path(coordinates))?.key, `${edition}/${city}.pmtiles`);
});

test('uncovered, malformed and unpublished tile requests do not read storage', async () => {
  let requests = 0;
  const bucket = { get: () => requests++ };
  for (const invalid of ['5/26/13', '16/54856/26784', '6/0/0', '14/13720/-1', '14/013720/6694', '14/13720/6694/0'])
    assert.equal((await read(path(invalid), bucket)).status, 404);
  assert.equal((await read('/tiles/00000000/14/13720/6694.mvt', bucket)).status, 404);
  assert.equal((await read(path('14/13720/6694'), bucket, { method: 'POST' })).status, 405);
  assert.equal(requests, 0);
});

test('a missing or partial archive can recover without retaining the failed request', async () => {
  const address = path('6/53/26');
  for (const get of [async () => null, async () => ({ arrayBuffer: async () => new ArrayBuffer(2) })]) {
    const result = await read(address, { get });
    assert.equal(result.status, 503);
    assert.equal(result.headers.get('Cache-Control'), 'no-store');
  }
  const id = zxyToTileId(6, 53, 26);
  const contents = new Uint8Array([26, 0]);
  const header = new Uint8Array(16384);
  header.set(new TextEncoder().encode('PMTiles'));
  header[7] = 3;
  header[8] = 127;
  header[16] = 6;
  header[57] = 64;
  header.set([1, 1, 1, 1, 6, 6], 96);
  header.set([1, (id & 127) | 128, id >> 7, 1, contents.length, 1], 127);
  const ranges = [];
  const bucket = {
    async get(key, { range }) {
      ranges.push([key, range.offset, range.length]);
      return { arrayBuffer: async () => (range.offset === 0 ? header.buffer : contents.buffer) };
    },
  };
  const result = await read(address, bucket);
  assert.equal(result.status, 200);
  assert.deepEqual(new Uint8Array(await result.arrayBuffer()), contents);
  assert.match(result.headers.get('Cache-Control'), /immutable/);
  assert.deepEqual(ranges, [
    [`${edition}/shanghai.pmtiles`, 0, 16384],
    [`${edition}/shanghai.pmtiles`, 16384, 2],
  ]);
  assert.equal((await read(address, bucket, { method: 'HEAD' })).body, null);
  assert.equal((await read(path('14/13720/6694'), bucket)).status, 204);
});

const hongqiao = [121.3161, 31.196];
test('camera targets use the published zoom, nearest visible tiles and wrapped longitudes', () => {
  const focus = destinationTiles(hongqiao, 14, 1440, 900);
  assert.equal(focus.length, 4);
  assert.equal(focus[0], path('14/13713/6696'));
  assert.deepEqual(destinationTiles([hongqiao[0] - 360, hongqiao[1]], 14, 1440, 900), focus);
  assert.deepEqual(destinationTiles(hongqiao, 5, 1440, 900), []);
  assert.deepEqual(destinationTiles([116.38, 39.9], 14, 1440, 900), []);
  const deepest = destinationTiles(hongqiao, 16, 390, 844);
  assert.ok(deepest.length > 0 && deepest.every((url) => tileAt(url).z === 15));
});

test('a flight warms a parent and the destination once and lets each worker transfer its own copy', async (t) => {
  const reader = detailReader('https://example.org');
  const seen = [];
  t.mock.method(globalThis, 'fetch', async (req) => {
    seen.push(new URL(req.url).pathname);
    return new Response(Uint8Array.of(9));
  });
  const controller = new AbortController();
  reader.aim(hongqiao, 14, 1440, 900, 2);
  const [target] = destinationTiles(hongqiao, 14, 1440, 900);
  const [first, second] = await Promise.all([
    reader.load(target, controller.signal),
    reader.load(target, controller.signal),
  ]);
  first.transfer();
  assert.equal(new Uint8Array(second)[0], 9);
  assert.equal(seen.length, 5);
  assert.equal(new Set(seen).size, 5);
  assert.equal(tileAt(seen[0]).z, 12);
  const stopped = reader.load(path('7/107/52'), controller.signal);
  controller.abort();
  await assert.rejects(stopped, { kind: 'cancelled' });
  reader.land();
  assert.equal(seen.length, 5);
  reader.cancel();
});

test('a second flight stops old work and a missed arrival cannot stall map loading', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const reader = detailReader('https://example.org');
  const aborted = [];
  const waiting = Promise.withResolvers();
  t.mock.method(globalThis, 'fetch', async (req) => {
    if (req.url.endsWith('/6/53/26.mvt')) return new Response(Uint8Array.of(2));
    req.signal.addEventListener('abort', () => aborted.push(req.url));
    return waiting.promise;
  });
  reader.aim(hongqiao, 14, 1440, 900, 12);
  reader.aim([139.74, 35.68], 13, 390, 844, 12);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(aborted.length, 4);
  const blocked = reader.load(path('6/53/26'), new AbortController().signal);
  t.mock.timers.tick(1500);
  assert.equal(new Uint8Array(await blocked)[0], 2);
  reader.cancel();
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(aborted.length > 4);
});
test('on a slow connection only the actual visible tiles are fetched', async (t) => {
  Object.defineProperty(navigator, 'connection', { value: { effectiveType: '3g' }, configurable: true });
  t.after(() => Reflect.deleteProperty(navigator, 'connection'));
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(Uint8Array.of(7)));
  const reader = detailReader('https://example.org');
  reader.aim(hongqiao, 14, 1440, 900, 1);
  const signal = new AbortController().signal;
  const pending = reader.load(path('14/13713/6696'), signal);
  assert.equal(fetch.mock.callCount(), 0);
  reader.land();
  await pending;
  assert.equal((await reader.load(path('6/0/0'), signal)).byteLength, 0);
  assert.equal(fetch.mock.callCount(), 1);
  reader.cancel();
});

test('an aborted visible consumer leaves the shared tile available to its replacement', async (t) => {
  const reader = detailReader('https://example.org');
  const [path] = destinationTiles(hongqiao, 14, 32, 32);
  const held = Promise.withResolvers();
  const fetch = t.mock.method(globalThis, 'fetch', () => held.promise);
  reader.aim(hongqiao, 14, 32, 32, 13);
  const controller = new AbortController();
  const original = reader.load(path, controller.signal);
  controller.abort();
  const outcome = await Promise.race([
    original.catch((error) => error.kind),
    new Promise((resolve) => setImmediate(() => resolve('stalled'))),
  ]);
  held.resolve(new Response(Uint8Array.of(5)));
  assert.equal(outcome, 'cancelled');
  reader.land();
  assert.equal(new Uint8Array(await reader.load(path, new AbortController().signal))[0], 5);
  assert.equal(fetch.mock.callCount(), 1);
  reader.cancel();
});

test('an unsuccessful preload is discarded before the visible tile is read', async (t) => {
  const reader = detailReader('https://example.org');
  let attempts = 0;
  t.mock.method(globalThis, 'fetch', async () =>
    ++attempts === 1 ? new Response(null, { status: 404 }) : new Response(Uint8Array.of(3)),
  );
  const [url] = destinationTiles(hongqiao, 17, 1, 1);
  reader.aim(hongqiao, 17, 1, 1, 12);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(attempts, 1);
  reader.land();
  assert.equal(new Uint8Array(await reader.load(url, new AbortController().signal))[0], 3);
  reader.cancel();
});

test('the speculation budget follows the browser network hints', (t) => {
  t.after(() => {
    Reflect.deleteProperty(navigator, 'connection');
    Reflect.deleteProperty(navigator, 'onLine');
  });
  for (const hint of [{ downlink: 0.7 }, { rtt: 450 }, { effectiveType: 'slow-2g' }, { saveData: true }]) {
    Object.defineProperty(navigator, 'connection', { value: hint, configurable: true });
    assert.equal(canPreload(), false);
  }
  Object.defineProperty(navigator, 'connection', { value: { effectiveType: '4g', downlink: 2 }, configurable: true });
  assert.equal(canPreload(), true);
  Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
  assert.equal(canPreload(), false);
});

test('only current tile failures offer retry and recovery keeps the visible base', () => {
  const events = new Map();
  const states = [];
  const retried = [];
  const ground = { z: 5, x: 26, y: 13 };
  const focus = { z: 14, x: 13713, y: 6696 };
  let visible = [focus];
  let available = true;
  let ready = false,
    detail = 0;
  watchBasemap(
    {
      on: (name, handler) => events.set(name, handler),
      getZoom: () => 14,
      getSource: () => available,
      isMoving: () => false,
      isSourceLoaded: () => ready,
      getGlobalState: () => ({ detail }),
      setGlobalStateProperty: (_, value) => {
        detail = value;
      },
      coveringTiles: ({ maxzoom }) => (maxzoom === 5 ? [ground] : visible).map((canonical) => ({ canonical })),
      refreshTiles: (name, tiles) => retried.push([name, tiles]),
    },
    (state) => states.push(state),
  );
  const fail = () => events.get('error')({ sourceId: 'detail', tile: { tileID: { canonical: focus } } });
  events.get('moveend')();
  assert.equal(states.at(-1), 'loading');
  fail();
  states.at(-1).retry();
  assert.deepEqual(retried, [['detail', [focus]]]);
  ready = true;
  events.get('sourcedata')({ sourceId: 'detail', coord: { canonical: focus } });
  assert.equal(states.at(-1), 'ready');
  assert.equal(detail, 1);
  fail();
  available = false;
  states.at(-1).retry();
  assert.equal(retried.length, 1);
  available = true;
  events.get('style.load')();
  fail();
  visible = [];
  events.get('moveend')();
  assert.equal(states.at(-1), 'overview');
  assert.equal(detail, 0);
  fail();
  assert.equal(states.at(-1), 'overview');
});

test('Singapore street tiles read bounded ranges from bundled assets without an R2 object', async () => {
  const { readFileSync } = await import('node:fs');
  let reads = 0;
  const assets = {
    fetch: async (req) => {
      const { pathname } = new URL(req.url);
      assert.match(pathname, /^\/latest\/catalog\/ground\/sg\/\d+\.bin$/);
      assert.equal(req.headers.has('range'), false);
      const bytes = readFileSync(new URL('../../dist' + pathname, import.meta.url));
      assert.ok(bytes.length <= 262144);
      reads++;
      return new Response(bytes);
    },
  };
  const address = destinationTiles([103.83254, 1.30324], 15, 390, 844)[0];
  assert.ok(address);
  const req = new Request('https://atlas.harisfox.com' + address);
  const res = await worker.fetch(req, { ASSETS: assets });
  assert.equal(res.status, 200);
  assert.ok((await res.arrayBuffer()).byteLength > 0);
  assert.ok(reads > 0);
  const bad = await worker.fetch(req, { ASSETS: { fetch: async () => new Response('incomplete') } });
  assert.equal(bad.status, 503);
});
