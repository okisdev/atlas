import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { isRail } from '../src/search/rail.ts';
import {
  cityFiles,
  transitRegion,
  networkRoute,
  findLines,
  findStops,
  patternRoute,
  stopRoute,
  transitQuery,
  tripStops,
} from '../src/search/transit.ts';
import type { TransitNetwork } from 'atlas-pipeline/formats';
const network: TransitNetwork = JSON.parse(
  readFileSync(new URL('../../dist/latest/catalog/transit/sg/network.json', import.meta.url), 'utf8'),
);
test('stop numbers, named interchanges and letter suffixes resolve within the right network', () => {
  for (const q of ['09023', 'SG 09023', 'NS22', 'TE14', '乌节站', '190', 'bus 14e', '新加坡交通'])
    assert.ok(transitQuery(q), q);
  for (const q of ['G3', 'Business', '+6512345678', '123456', 'abc.com']) assert.equal(transitQuery(q), false, q);
  for (const q of ['Orchard', 'NS22', 'TE14', '乌节', '烏節']) assert.equal(findStops(network, q)[0][0], 'sg-q2641398');
  assert.equal(findStops(network, '09023')[0][0], '09023');
  assert.equal(findLines(network, '190')[0].id, '190.1');
  assert.equal(findLines(network, '14E')[0].id, '14e.1');
  assert.ok(findLines(network, 'NS')[0].stops.length >= 27);
  assert.equal(isRail(patternRoute('190.1')), false);
  assert.equal(isRail({ ...stopRoute('09023'), line: '190' }), false);
  assert.equal(isRail({ rail: 'cn', line: 'r356778' }), true);
});

test('a transit link only opens the planner with a valid origin and destination', () => {
  const route = { ...stopRoute('09023'), to: '44009' };
  for (const stop of [undefined, '00000', 'constructor'])
    assert.equal(tripStops(network, { ...route, stop }).to, undefined);
  assert.equal(tripStops(network, { ...route, to: 'missing' }).to, undefined);
  assert.deepEqual(tripStops(network, route), { stop: network.points['09023'], to: network.points['44009'] });
});

test('street numbers and bus identifiers do not take over previously matching phone and airport codes', async (t) => {
  const { createSearch, ranked } = await import('../src/search/index.ts');
  const { transitHits } = await import('../src/search/transit.ts');
  const search = createSearch(JSON.parse(readFileSync(new URL('../../dist/page.json', import.meta.url), 'utf8')));
  Object.defineProperty(globalThis, 'location', { value: { origin: 'https://example.com' }, configurable: true });
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'location');
  });
  t.mock.method(globalThis, 'fetch', async () => Response.json(network));
  for (const q of ['65', '86', '120', '190', 'BUS', '44009', 'Changi Airport']) {
    const before = search(q);
    const after = ranked([...before, ...(await transitHits(q))]);
    assert.equal(after[0].key, before[0].key, q);
    assert.ok(after.some((x) => 'transit' in x.subject));
  }
  for (const q of ['190', 'NS22', '44009'])
    assert.ok('transit' in ranked([...search(q), ...(await transitHits(q, true))])[0].subject);
});

test('a live marker and its row select the same direction and the same visit on a loop', async () => {
  const { arrivalPattern } = await import('../src/search/transit.ts');
  const arrival = { line: '190', destination: '44009', visit: 1 };
  assert.equal(arrivalPattern(network, '09023', arrival)?.pattern.id, '190.2');
  assert.equal(arrivalPattern(network, '80199', { line: '11', destination: '80009', visit: 2 })?.index, 17);
  assert.equal(arrivalPattern(network, '80199', { line: '11', destination: '80009', visit: 3 }), undefined);
});

test('transit paths, dates and cache entries stay with the selected network', async (t) => {
  const route = { ...networkRoute('hk'), day: '2027-01-02', at: '12:04' };
  assert.deepEqual(stopRoute('hk-hok', patternRoute('AEL.UT', route)), { ...route, stop: 'hk-hok' });
  assert.equal(transitRegion('constructor'), undefined);
  Object.defineProperty(globalThis, 'location', { value: { origin: 'https://example.com' }, configurable: true });
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'location');
  });
  const paths: string[] = [];
  t.mock.method(globalThis, 'fetch', async (request: Request) => {
    paths.push(new URL(request.url).pathname);
    return Response.json({ ...network, region: paths.length === 1 ? 'sg' : 'hk' });
  });
  await assert.rejects(cityFiles.hk.network(), /Invalid transit data/);
  const [a, b] = await Promise.all([cityFiles.hk.network(), cityFiles.hk.network()]);
  assert.equal(a.region, 'hk');
  assert.equal(a, b);
  assert.deepEqual(paths, Array(2).fill('/latest/catalog/transit/hk/network.json'));
});

test('the Hong Kong directory distinguishes MTR codes from transit numbers and serves connected track shapes', async () => {
  const read = (file: string) =>
    JSON.parse(
      readFileSync(new URL('../../dist/latest/catalog/transit/hk/' + file + '.json', import.meta.url), 'utf8'),
    );
  const net: TransitNetwork = read('network');
  for (const q of ['EXC', 'EXH', '會展', '会展']) assert.equal(findStops(net, q)[0][0], 'hk-exh');
  assert.equal(findStops(net, '屯門泳池')[0][0], 'hk-250');
  assert.equal(findLines(net, '東鐵')[0].line, 'EAL');
  assert.equal(findLines(net, '614P')[0].line, '614P');
  assert.equal(transitQuery('MTR EXC'), true);
  const rail = read('rail');
  assert.ok(rail['AEL/hk-kow/hk-tsy'].length > 4);
  assert.ok(rail['EAL/hk-shs/hk-lmc'].length > 4);
  assert.ok(rail['EAL/hk-shs/hk-low'].length > 4);
  assert.equal(rail['614P/hk-240/hk-001'], undefined);
  for (const [pair, line] of Object.entries(rail as Record<string, number[][]>)) {
    for (const [i, s] of pair.split('/').slice(1).entries()) {
      const [x, y] = net.points[s].position;
      const [lng, lat] = line.at(-i)!;
      assert.ok(Math.hypot(lng - x, lat - y) < 0.003, pair);
    }
  }
});

test('fare tables separate airport and ordinary products, split gates and padded Light Rail IDs', async () => {
  const { hkPrices } = await import('../src/search/transit.ts');
  const file = (name: string) =>
    JSON.parse(
      readFileSync(new URL('../../dist/latest/catalog/transit/hk/' + name + '.json', import.meta.url), 'utf8'),
    );
  const { gunzipSync } = await import('node:zlib');
  const fares = JSON.parse(
    gunzipSync(readFileSync(new URL('../../data/generated/transit/hk/fares.json.gz', import.meta.url))).toString(),
  );
  const published = file('fares');
  assert.ok(published.airport.rates[published.airport.pairs['44:47']][0] > 0);
  const { points } = file('network') as TransitNetwork;
  const query = (a: string, b: string) => hkPrices(fares, points['hk-' + a], points['hk-' + b]);
  assert.deepEqual(query('hok', 'air')[0].prices.slice(0, 5), [12000, 13000, 6000, 6500, null]);
  assert.equal(query('hok', 'kow')[0].group, 'rail');
  assert.equal(query('cen', 'tst')[0].prices[0], 1060);
  assert.equal(query('001', '600')[0].group, 'light');
  assert.deepEqual(query('ets', 'tst'), []);
  assert.deepEqual(query('cen', 'hok'), []);
  assert.deepEqual(query('001', 'cen'), []);
});
