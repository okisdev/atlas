import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { data } from '../src/paths.ts';
import { checkConnections, type Connection } from '../src/subjects/connections.ts';
import type { Terminal } from '../src/subjects/terminals.ts';

const read = (path: string) => JSON.parse(readFileSync(join(data, path), 'utf8'));
const rows: Connection[] = read('travel/connections.json');
const byId = new Map(rows.map((row) => [row.id, row]));

const airports = new Set(readdirSync(join(data, 'airports')).flatMap((file) => Object.keys(read(`airports/${file}`))));
/** The IDs that `loadStations` publishes: the listed key, or the Wikidata item of a station that is not listed. */
const stations = new Set<string>();
for (const file of readdirSync(join(data, 'generated/stations'))) {
  const region = file.replace('.json', '');
  const listed: Record<string, { wikidata?: string }> = existsSync(join(data, 'stations', file))
    ? read(`stations/${file}`)
    : {};
  const items = new Set(Object.values(listed).map(({ wikidata }) => wikidata));
  for (const key of Object.keys(listed)) stations.add(`${region}-${key}`);
  for (const [key, { name }] of Object.entries<{ name?: string }>(read(`generated/stations/${file}`)))
    if (name && !items.has(key.toUpperCase())) stations.add(`${region}-${key}`);
}

test('every connection refers to published airports and stations', () => {
  checkConnections(rows, airports, stations);
  assert.deepEqual(
    rows.map(({ id }) => id),
    rows.map(({ id }) => id).toSorted(),
  );
  const served = new Set(rows.flatMap((row) => row.airports));
  for (const code of ['HKG', 'MFM', 'NRT', 'TPE', 'ICN', 'SHA', 'PVG', 'KIX', 'JFK', 'HND'])
    assert.ok(served.has(code), code);
});

test('stations keep the order of the operator', () => {
  const stops = (id: string) => byId.get(id)!.stops.map(({ station }) => station);
  assert.deepEqual(stops('hk-airport-express'), ['hk-hok', 'hk-kow', 'hk-tsy', 'hk-air', 'hk-awe']);
  assert.equal(stops('taoyuan-airport-mrt').length, 22);
  assert.equal(stops('mo-lrt-taipa-line').length, 13);
  assert.equal(stops('shanghai-metro-line-2').length, 31);
  assert.equal(stops('kaohsiung-metro-red-line').length, 25);
  assert.equal(stops('arex-all-stop').length, 14);
});

test('JFK connects distinct AirTrain platforms with the subway and the Long Island Rail Road', () => {
  const jamaica = byId.get('airtrain-jfk-jamaica')!;
  const howard = byId.get('airtrain-jfk-howard-beach')!;
  assert.deepEqual(jamaica.stops[0].interchange, ['lirr-penn-jamaica', 'lirr-grand-central-jamaica']);
  assert.deepEqual(howard.stops[0].interchange, ['nyc-subway-a-far-rockaway']);
  for (const line of [jamaica, howard]) {
    assert.equal(line.partial, true);
    assert.deepEqual(
      line.stops.flatMap((s) => s.terminals ?? []),
      ['T8', 'T5', 'T6', 'T4'],
    );
    for (const id of line.stops[0].interchange!) {
      const arrival = byId.get(id)!.stops.at(-1)!;
      assert.notEqual(arrival.station, line.stops[0].station);
      assert.deepEqual(arrival.interchange, [line.id]);
    }
  }
});

test('Haneda line diagrams reach the right terminals and meet at Tenkubashi', () => {
  const terminals = (read('travel/terminals.json') as Terminal[]).filter((t) => t.airport === 'HND');
  const airport = byId.get('keikyu-airport-line')!;
  const local = byId.get('tokyo-monorail-haneda-local')!;
  const express = byId.get('tokyo-monorail-haneda-express')!;
  const listed = read('stations/jp.json');
  for (const line of [airport, local, express]) {
    const stops = line.stops.filter((stop) => stop.airport === 'HND');
    assert.deepEqual(
      stops.flatMap((stop) => stop.terminals ?? []).sort((a, b) => a.localeCompare(b, 'en')),
      ['T1', 'T2', 'T3'],
    );
    for (const stop of stops) {
      assert.equal(listed[stop.station!.slice(3)].city, 'jp-tokyo');
      for (const id of stop.terminals!)
        assert.ok(terminals.find((t) => t.terminal === id)?.stations.includes(stop.station!), id);
    }
  }
  assert.equal(local.stops.length, 11);
  assert.deepEqual(
    express.stops.map((s) => s.station),
    ['jp-q124863397', 'jp-q5364359', 'jp-q5647752', 'jp-q5647754'],
  );
  assert.equal(airport.stops.length, 7);
  const interchange = (line: Connection) => line.stops.find((s) => s.station === 'jp-q5367248');
  assert.deepEqual(interchange(local)?.interchange, [airport.id]);
  assert.deepEqual(interchange(airport)?.interchange, [local.id]);
  assert.equal(interchange(airport)?.conditional, true);
  assert.equal(interchange(express), undefined);
});

test('train numbers run on the days of the timetable', () => {
  const express = byId.get('thsr-nangang-zuoying-via-hsinchu')!.trains!;
  assert.deepEqual(
    express.forward!.find(({ number }) => number === '603'),
    { number: '603' },
  );
  assert.deepEqual(
    express.forward!.find(({ number }) => number === '1631'),
    { number: '1631', days: [1, 4, 5, 6, 7] },
  );
  const numbers = (id: string) => byId.get(id)!.trains!;
  assert.ok(numbers('nankai-rapit-alpha').forward!.some(({ number }) => number === '1'));
  assert.ok(numbers('nankai-rapit-beta').back!.some(({ number }) => number === '42'));
  /* A number belongs to one stopping pattern. */
  const thsr = rows
    .filter(({ id }) => id.startsWith('thsr-'))
    .flatMap(({ trains }) => [...(trains!.forward ?? []), ...(trains!.back ?? [])].map(({ number }) => number));
  assert.equal(new Set(thsr).size, thsr.length);
});

test('ferries at the airport are for passengers in transit', () => {
  const ferries = rows.filter(({ id }) => id.includes('-skypier-'));
  assert.equal(ferries.length, 9);
  assert.ok(ferries.every(({ mode, transitOnly }) => mode === 'ferry' && transitOnly));
  assert.deepEqual(
    ferries.filter(({ status }) => status === 'suspended').map(({ id }) => id),
    ['cks-skypier-jiuzhou', 'cotai-water-jet-skypier-taipa'],
  );
});

const names = { name: 'Example', zh: '示例', zhHant: '示例' };
const row: Connection = {
  id: 'example',
  mode: 'rail',
  ...names,
  operator: names,
  airports: ['HKG'],
  color: '#00888A',
  stops: [
    { ...names, station: 'hk-air', airport: 'HKG', terminals: ['1'] },
    { ...names, station: 'hk-hok' },
  ],
  trains: { forward: [{ number: '1', days: [1] }] },
  effective: '2026-01-01',
  sources: ['https://example.org/'],
  checked: '2026-12-30',
};
const [airport, city] = row.stops;
const check = (...list: unknown[]) => checkConnections(list as Connection[], new Set(['HKG', 'MFM']), stations);

test('a sound connection passes, and links go both ways', () => {
  check(row);
  const far = { ...row, id: 'far', airports: ['HKG'], stops: [{ ...city, interchange: ['example'] }, names] };
  assert.throws(() => check(row, far), /example does not link back/);
  check({ ...row, stops: [airport, { ...city, interchange: ['far'] }] }, far);
  assert.throws(() => check(row, row), /duplicate id/);
  assert.throws(() => check(), /needs a list/);
  assert.throws(() => check(null), /must be an object/);
});

for (const [change, error] of [
  [{ id: 'Example' }, /invalid id/],
  [{ mode: 'tram' }, /mode is one of/],
  [{ name: '示例' }, /name is in English/],
  [{ operator: 'MTR' }, /operator: must be an object/],
  [{ airports: ['XXX'] }, /no airport is called XXX/],
  [{ airports: 'HKG' }, /IATA codes/],
  [{ airports: ['HKG', 'MFM'] }, /reaches MFM/],
  [{ airports: ['MFM'] }, /HKG is missing from airports/],
  [{ color: '00888a' }, /color/],
  [{ stops: [airport] }, /two or more stops/],
  [{ stops: [airport, airport] }, /stands twice/],
  [{ stops: [airport, null] }, /must be an object/],
  [{ stops: [airport, { ...city, station: 'hk-none' }] }, /no station is called hk-none/],
  [{ stops: [airport, { ...city, terminals: ['1'] }] }, /terminals belong/],
  [{ stops: [airport, { ...city, interchange: ['none'] }] }, /no other connection is called none/],
  [{ stops: [airport, { ...city, interchange: 'none' }] }, /list of ids/],
  [{ stops: [airport, { ...city, conditional: false }] }, /flag/],
  [{ status: 'open' }, /status/],
  [{ partial: false }, /flag/],
  [{ trains: undefined }, /come together/],
  [{ trains: {} }, /need a direction/],
  [{ trains: { back: [] } }, /needs trains/],
  [{ trains: { forward: [{ number: '1' }], back: [{ number: '1' }] } }, /duplicate train 1/],
  [{ trains: { back: [{ number: 'x' }] } }, /invalid train number/],
  [{ trains: { back: [{ number: '1', days: [8] }] } }, /bad days/],
  [{ effective: '2026-02-30' }, /effective is a date/],
  [{ sources: ['http://example.org/'] }, /https sources/],
  [{ checked: '2026-02-30' }, /date it was checked/],
  [{ line: '1' }, /unknown key line/],
] as const) {
  test(`connections reject ${JSON.stringify(change).slice(0, 90)}`, () => {
    assert.throws(() => check({ ...row, ...change }), error);
  });
}
