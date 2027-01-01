import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import type { MapCell, MapPoint, Viewport } from 'atlas-pipeline/formats';
import { viewportReader } from '../src/search/viewport.ts';

const directory = {
  brands: [
    { id: 'tea', type: 'cafe', name: 'Tea', zh: '茶', zhHant: '茶', domains: [], regions: ['hk'] },
    { id: 'inn', type: 'lodging', name: 'Inn', zh: '旅店', zhHant: '旅店', domains: [], regions: ['hk'] },
  ],
  stores: { tea: { hk: 1 } },
  hotels: { inn: { hk: 1 } },
  groups: { group: ['inn'] },
};
const view: Viewport = { west: 113, east: 115, north: 23, south: 21, zoom: 12 };
const landmark: MapCell = { id: '0000000000000001', layer: 'landmarks', west: 114, east: 114, north: 22, south: 22 };
const business: MapCell = { ...landmark, id: '0000000000000002', layer: 'businesses' };
const train: MapPoint = { id: 'hk-1', region: 'hk', type: 'metro', name: 'Central', position: [114, 22] };
const signal = new AbortController().signal;
const reader = () => viewportReader(directory, 'https://example.org');
function serve(t: TestContext, files: Record<string, unknown>) {
  const paths: string[] = [];
  t.mock.method(globalThis, 'fetch', async ({ url }: Request) => {
    const key = new URL(url).pathname.split('/').at(-1)!.replace('.json', '');
    paths.push(key);
    return key in files ? Response.json(files[key]) : new Response(null, { status: 404 });
  });
  return paths;
}

test('a map asks only for visible cells, respects category and brand, and reuses files on a pan', async (t) => {
  const paths = serve(t, {
    index: [landmark, business, { ...business, id: '0000000000000003', west: -120, east: -118 }],
    [landmark.id]: [
      train,
      { ...train, id: 'clinic', type: 'hospital' },
      { ...train, id: 'school', type: 'university' },
      { ...train, near: true },
    ],
    [business.id]: [
      { ...train, id: 'cafe', type: 'store', brand: 'tea', name: 'North' },
      { ...train, id: 'hotel', type: 'hotel', brand: 'inn' },
      { ...train, id: 'south', type: 'hotel', brand: 'inn', position: [114, 20] },
      { ...train, id: 'macau', type: 'store', region: 'mo', brand: 'tea' },
    ],
  });
  const read = reader();
  assert.equal(await read({ ...view, zoom: 9 }, {}, signal), undefined);
  assert.deepEqual(await read(view, { id: 'constructor' }, signal), []);
  assert.equal(paths.length, 0);
  const ids = async (route: Parameters<typeof read>[1], zoom = 12) =>
    (await read({ ...view, zoom }, route, signal))?.map((p) => p.id);
  assert.deepEqual(await ids({}, 10), ['hk-1', 'clinic', 'school']);
  assert.deepEqual(paths, ['index', landmark.id]);
  assert.deepEqual(await ids({ kind: 'public', type: 'education' }), ['school']);
  assert.deepEqual(await ids({ station: 'hk-1' }), ['hk-1']);
  assert.deepEqual(await ids({ kind: 'travel', type: 'railway' }), ['hk-1']);
  assert.deepEqual(await ids({ place: 'hk', kind: 'food' }, 10), ['cafe']);
  assert.deepEqual(await ids({ id: 'group' }), ['hotel']);
  assert.deepEqual(await ids({ id: 'inn', hotel: 'hotel' }), ['hk-1', 'hotel']);
  assert.deepEqual(await ids({ place: 'hk' }), ['hk-1', 'clinic', 'school', 'cafe', 'hotel']);
  const [shop] = (await read({ ...view, west: 114 }, { id: 'tea', place: 'hk' }, signal))!;
  assert.equal(shop.zh, '茶 · North');
  assert.deepEqual(paths, ['index', landmark.id, business.id]);
});

test('both sides of the date line stay selectable in another world copy', async (t) => {
  const cells = [179, -179, 0].map((x, i) => ({ ...landmark, id: String(i).padStart(16, '0'), west: x, east: x }));
  const paths = serve(t, {
    index: cells,
    ...Object.fromEntries(cells.map((c) => [c.id, [{ ...train, position: [c.east, 22] }]])),
  });
  const read = reader();
  for (const [west, east] of [
    [178, -178],
    [178, 182],
    [-182, -178],
    [538, 542],
  ])
    assert.equal((await read({ ...view, west, east }, {}, signal))?.length, 2);
  assert.deepEqual(paths, ['index', cells[0].id, cells[1].id]);
});

test('a missing cell drops its index, so retry loads the replacement without mixing versions', async (t) => {
  const files: Record<string, unknown> = { index: [landmark] };
  const paths = serve(t, files);
  const read = reader();
  await assert.rejects(read(view, {}, signal));
  const fresh = { ...landmark, id: '0000000000000011' };
  files.index = [fresh];
  files[fresh.id] = [train];
  assert.deepEqual(await read(view, {}, signal), [train]);
  assert.deepEqual(paths, ['index', landmark.id, 'index', fresh.id]);
});

test('a cancelled viewport stops outstanding requests and does not poison the next view', async (t) => {
  const controller = new AbortController();
  let cancelled = false;
  const mock = t.mock.method(globalThis, 'fetch', async ({ signal }: Request) => {
    signal.addEventListener('abort', () => {
      cancelled = true;
    });
    controller.abort();
    return new Promise<Response>(() => {});
  });
  const read = reader();
  await assert.rejects(read(view, {}, controller.signal), { kind: 'cancelled' });
  assert.ok(cancelled);
  mock.mock.mockImplementation(async () => Response.json([]));
  assert.deepEqual(await read(view, {}, signal), []);
});

test('a view covering too many dense cells falls back before asking for them', async (t) => {
  const paths = serve(t, {
    index: Array.from({ length: 41 }, (_, i) => ({ ...landmark, id: String(i).padStart(16, '0') })),
  });
  assert.equal(await reader()(view, {}, signal), undefined);
  assert.deepEqual(paths, ['index']);
});
