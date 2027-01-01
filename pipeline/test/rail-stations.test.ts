import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { railFeeds } from '../src/publish/rail.ts';
import { railStations } from '../src/rail-stations.ts';
import { data } from '../src/paths.ts';
import type { Station } from '../src/formats.ts';

const listed: Station[] = ['cn', 'hk'].flatMap((region) =>
  Object.entries(
    JSON.parse(readFileSync(join(data, 'stations', region + '.json'), 'utf8')) as Record<string, Station>,
  ).map(([key, station]) => ({ ...station, region, id: region + '-' + key })),
);
test('each source stop keeps a unique identity, including aliases, a split region and a damaged code', () => {
  const stops = railFeeds().find((f) => f.version === '2027-01-01')!.stops;
  const stations = railStations(stops, listed, []);
  const known = new Map(stations.map((s) => [s.id, s]));
  assert.equal(known.size, 3311);
  assert.deepEqual(stations.flatMap((t) => t.codes).sort(), stops.map((s) => s.code).sort());
  assert.deepEqual(known.get('cn-xja')?.links, ['cn-xja', 'hk-wek']);
  assert.deepEqual(known.get('cn-uuh')?.codes, ['UUH/']);
  assert.deepEqual(known.get('cn-jgk')?.codes, ['JGK', 'EII']);
  assert.equal(known.get('cn-dyg')?.position, undefined);
  assert.equal(known.get('cn-aoh')?.zh, '上海虹桥站');
  assert.equal(known.get('cn-aoh')?.city, 'cn-shanghai');
});
test('station names alone never merge stops or invent a precise location', () => {
  const common = { name: '春山', pinyin: 'Chunshan' };
  const entries = railStations(
    [
      { code: 'AAA', ...common },
      { code: 'BBB', ...common },
    ],
    [],
    [],
  );
  assert.equal(entries.length, 2);
  assert.equal(entries[0].position, undefined);
  assert.throws(() =>
    railStations(
      [
        { code: 'JGK', name: '济南西' },
        { code: 'EII', name: '其他' },
      ],
      [],
      [],
    ),
  );
  assert.throws(() => railStations([{ code: 'VNP', name: '北京西' }], listed, []));
});
