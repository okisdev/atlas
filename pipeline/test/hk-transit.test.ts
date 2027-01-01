import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { BoardingPoint } from '../src/formats.ts';
import { data } from '../src/paths.ts';

function read<T>(name: string): T {
  return JSON.parse(gunzipSync(readFileSync(data + '/generated/transit/hk/' + name + '.json.gz')).toString());
}
const stops = read<Record<string, BoardingPoint>>('points');
test('MTR stops keep stable directory IDs independently of line specific fare numbers', () => {
  assert.equal(Object.keys(stops).length, 166);
  assert.deepEqual(stops['hk-hok'].fareIds, { TCL: '39', AEL: '44' });
  assert.deepEqual(stops['hk-exh'].codes, ['EXH', 'EXC']);
  assert.equal(stops['hk-001'].fareIds?.['507'], '1');
  assert.equal(stops['hk-cen'].fareIds?.TWL, '1');
  assert.equal(stops['hk-rac'].fareIds?.EAL, '70');
  assert.equal(stops['hk-suw'].name, 'Sung Wong Toi');
  assert.equal(stops['hk-tkw'].name, 'To Kwa Wan');
  assert.ok(!stops['hk-385'] && !stops['hk-wek'] && !stops['hk-ktu']);
});

test('Hong Kong publishes both east rail branches, asymmetric Light Rail calls and two complete loops', () => {
  const paths = read<import('../src/formats.ts').TransitPattern[]>('patterns');
  const calls = (id: string) => paths.find((p) => p.id === id)!.stops;
  assert.equal(paths.length, 44);
  assert.equal(calls('EAL.UT').at(-1), 'hk-low');
  assert.equal(calls('EAL.LMC-UT').at(-1), 'hk-lmc');
  assert.deepEqual(calls('TKL.TKS-UT'), ['hk-tik', 'hk-tko', 'hk-lhp']);
  assert.equal(calls('505.1').length, 16);
  assert.equal(calls('505.2').length, 14);
  for (const id of ['705.loop', '706.loop']) {
    assert.equal(calls(id).length, 16);
    assert.equal(calls(id)[0], calls(id).at(-1));
  }
  assert.ok(paths.every((p) => p.stops.every((s, i) => s !== p.stops[i - 1] && stops[s].fareIds?.[p.line])));
});

test('the public arrival allowlist matches every rail boarding point', () => {
  const entries = Object.values(stops).flatMap((p) =>
    !p.arrivalCode
      ? []
      : /^\d+$/.test(p.arrivalCode)
        ? ['LR-' + p.arrivalCode]
        : Object.keys(p.fareIds ?? {}).map((line) => line + '-' + p.arrivalCode),
  );
  assert.deepEqual(entries.sort(), JSON.parse(readFileSync(data + '/generated/transit/hk/boards.json', 'utf8')));
});

test('indoor files keep ground exits separate from same name concourse points', () => {
  const plans = read<Record<string, import('../src/formats.ts').StationPlan>>('indoor');
  const exits = read<import('../src/formats.ts').TransitExit[]>('exits');
  assert.equal(Object.keys(plans).length, 98);
  assert.equal(Object.values(plans).flatMap((p) => p.floors).length, 678);
  const suw = plans['hk-suw'];
  assert.equal(suw.floors.length, 6);
  const a = suw.floors.flatMap((f) => f.facilities).filter((p) => p.ref === 'A');
  assert.equal(a.length, 2);
  const [, , pos] = exits.find(([s, k]) => s === 'hk-suw' && k === 'A')!;
  assert.deepEqual(pos, a.find((p) => p.point[2] > 0)!.point.slice(0, 2));
  assert.equal(new Set(exits.map(([s, k]) => s + '/' + k)).size, exits.length);
});

test('untimed journeys respect branches, circular services, airport restrictions and walking gates', async () => {
  const { networkJourneys } = await import('../src/transit.ts');
  const load = (key: string) =>
    JSON.parse(readFileSync(new URL('../../dist/latest/catalog/transit/hk/' + key + '.json', import.meta.url), 'utf8'));
  const net = load('network'),
    walk = load('walk');
  const path = (a: string, b: string) => networkJourneys(net, walk, 'hk-' + a, 'hk-' + b, 'direct');
  assert.equal(path('exh', 'lmc')[0].rides, 1);
  assert.equal(path('low', 'lmc').length, 0);
  assert.equal(path('rac', 'adm').length, 0);
  assert.equal(
    path('hok', 'kow').some((t) => t.legs.some((l) => 'pattern' in l && l.pattern.line === 'AEL')),
    false,
  );
  assert.equal(path('hok', 'air')[0].stops, 3);
  assert.ok(path('550', '455').length);
  assert.equal(networkJourneys(net, walk, 'hk-tst', 'hk-ets')[0].rides, 0);
  assert.equal(
    networkJourneys(net, walk, 'hk-exh', 'hk-air')[0].legs.some((l) => 'pattern' in l && l.pattern.line === 'AEL'),
    true,
  );
});

test('Hong Kong Tramways and Peak Tram publish directional calls and dated departure bands only', async () => {
  const { serviceBands } = await import('../src/transit.ts');
  const load = (key: string) =>
    JSON.parse(readFileSync(new URL('../../dist/latest/catalog/transit/hk/' + key + '.json', import.meta.url), 'utf8'));
  const data = load('network') as import('../src/formats.ts').TransitNetwork;
  const times = load('times');
  assert.equal(data.patterns.filter((p) => p.mode === 'tram').length, 12);
  assert.equal(data.patterns.filter((p) => p.mode === 'funicular').length, 2);
  assert.equal(data.patterns.find((p) => p.id === '4001.2')!.stops.length, 41);
  assert.equal(data.points['td-99801'].name, 'Garden Road Peak Tram Terminal');
  assert.equal(serviceBands(times, '5001.1', '2027-01-02')[0][3], 900);
  assert.equal(serviceBands(times, '4001.1', '2027-01-02').length > 5, true);
  assert.ok(!times.scheduled['4001.1']);
});

test('the published release carries a verifiable set of MTR and transport sources and static facilities', () => {
  const readFile = (key: string) =>
    JSON.parse(readFileSync(new URL('../../dist/latest/catalog/transit/hk/' + key + '.json', import.meta.url), 'utf8'));
  const manifest = readFile('sources');
  const facilities = readFile('facilities') as import('../src/formats.ts').StationAccess;
  assert.equal(manifest.version, readFile('network').version);
  assert.equal(manifest.version, readFile('times').version);
  assert.equal(Object.keys(manifest.sources).length, 10);
  for (const v of Object.values(manifest.sources)) assert.match(String(v), /^[a-f0-9]{64}$/);
  assert.ok(facilities.stations['94'].length > 0);
  assert.equal(Object.keys(facilities.categories).length, 36);
  for (const rows of Object.values(facilities.stations))
    for (const [code] of rows) assert.ok(Object.hasOwn(facilities.categories, code));
});
