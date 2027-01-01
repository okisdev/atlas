import assert from 'node:assert/strict';
import test from 'node:test';
import { zxyToTileId } from 'pmtiles';
import { edition, tileAt } from '../src/tiles.ts';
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
