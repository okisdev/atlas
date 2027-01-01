import assert from 'node:assert/strict';
import test from 'node:test';
import { railFeed } from '../src/refresh/rail.ts';
import { railFeeds, railFiles } from '../src/publish/rail.ts';

const tables = {
  agency: 'agency_id,agency_timezone\nCR,Asia/Shanghai',
  feed_info: 'feed_version,feed_start_date,feed_end_date\n20270101,20261225,20270115',
  stops: 'stop_id,stop_name,stop_lon,stop_lat\nAAA,A,116,39\nBBB,B,117,39',
  calendar_dates: 'service_id,date,exception_type\nS1,20270104,1\nS1,20270102,1',
  translations: 'table_name,language,record_id,translation\nstops,zh-Latn-pinyin,AAA,A',
  trips: 'trip_id,trip_short_name,route_id,service_id\nT1,G3,G3/G4,S1\nT2,C1,C1,S1',
  stop_times:
    'trip_id,stop_id,stop_sequence,arrival_time,departure_time\nT1,AAA,1,23:55:00,23:55:00\nT1,BBB,2,25:12:00,25:12:00\nT2,AAA,1,06:00:00,06:00:00\nT2,BBB,2,08:00:00,07:59:00',
};
const parse = (overrides: Partial<typeof tables> = {}) =>
  railFeed(
    'gtfs-20270101-000000',
    { ...tables, ...overrides },
    Buffer.from('station_name,lon,lat\nA,116,39'),
    '0'.repeat(64),
  );

test('rail imports preserve split numbers, service days and midnight and exclude reversed times and interpolated coordinates', () => {
  const feed = parse();
  assert.deepEqual(feed.days.S1, ['2027-01-02', '2027-01-04']);
  assert.deepEqual(feed.trips, [
    {
      id: 'T1',
      service: 'S1',
      numbers: ['G3', 'G4'],
      stops: [
        ['AAA', 1435, 1435],
        ['BBB', 1512, 1512],
      ],
    },
  ]);
  assert.deepEqual(feed.rejected, ['T2']);
  assert.deepEqual(feed.stops[0].position, [116, 39]);
  assert.equal(feed.stops[1].position, undefined);
});

test('corrupt GTFS input cannot silently change a published edition', () => {
  for (const change of [
    { agency: 'agency_id,agency_timezone\nCR,UTC' },
    { feed_info: tables.feed_info.replace('20270101', '20261231') },
    { calendar_dates: tables.calendar_dates.replace('20270104', '20270230') },
    { calendar_dates: tables.calendar_dates.replace('20270104', '20270102') },
    { calendar_dates: tables.calendar_dates.replace('04,1', '04,2') },
    { trips: tables.trips.replace('G3/G4', 'G2') },
    { stop_times: tables.stop_times.replace('T1,BBB,2', 'T1,CCC,2') },
    { stop_times: tables.stop_times.replace('T1,BBB,2', 'T1,BBB,3') },
    { stop_times: tables.stop_times.replace('23:55', '23:75') },
  ])
    assert.throws(() => parse(change));
});

test('the two sides of the December change never share a G1 or G3 identity', () => {
  const feeds = railFeeds();
  const old = feeds.find((f) => f.version === '2026-12-20')!;
  const current = feeds.find((f) => f.version === '2027-01-01')!;
  assert.equal(old.trips.find((t) => t.numbers.includes('G1'))?.stops.at(-1)?.[0], 'AOH');
  assert.equal(current.trips.find((t) => t.numbers.includes('G1'))?.stops.at(-1)?.[0], 'CWQ');
  assert.deepEqual(current.trips.find((t) => t.numbers.includes('G3'))?.stops, [
    ['VNP', 560, 560],
    ['AOH', 808, 808],
  ]);
  assert.equal(current.stops.find((s) => s.code === 'APY')?.position, undefined);
  const all = JSON.parse(railFiles([], []).get('catalog/rail/editions.json')!).editions;
  assert.equal(all.find((f: { version: string }) => f.version === '2027-01-01').trips, 14393);
});
