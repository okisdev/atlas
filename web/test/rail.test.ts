import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { lineMatches, stationMatches, readRail, railHits, readPath } from '../src/search/rail.ts';
import type { RailStation, RailLine } from 'atlas-pipeline/formats';

const stations: RailStation[] = [
  {
    id: 'cn-jgk',
    codes: ['JGK', 'EII'],
    name: 'Jinan West Railway Station',
    zh: '济南西站',
    zhHant: '濟南西站',
    links: [],
  },
];
test('shared numbers and translated station and line names preserve identifiers', () => {
  for (const term of ['济南西', '濟南西站', 'EII', 'jgk', 'Jinan West'])
    assert.equal(stationMatches(stations, term)[0]?.id, 'cn-jgk');
  const line: RailLine = {
    name: 'Jinghu High Speed Railway',
    id: 'r356778',
    kind: 'high-speed',
    zh: '京沪高速线',
    zhHant: '京滬高速線',
    ref: '3002',
    distance: 100,
    stops: [],
  };
  for (const term of ['京沪高铁', '京滬高鐵', 'Jinghu', '3002'])
    assert.equal(lineMatches([line], term)[0]?.id, 'r356778');
});

test('the web reads the correct edition, board, direct train and geometry shards', async (t) => {
  Object.defineProperty(globalThis, 'location', { value: { origin: 'https://example.org' }, configurable: true });
  t.after(() => Reflect.deleteProperty(globalThis, 'location'));
  const paths: string[] = [];
  t.mock.method(globalThis, 'fetch', async ({ url }: Request) => {
    const path = new URL(url).pathname;
    paths.push(path);
    return new Response(readFileSync(new URL('../../dist' + path, import.meta.url)));
  });
  assert.equal((await railHits('中国铁路'))[0].to.rail, 'cn');
  assert.equal(paths.length, 0);
  const day = '2027-01-02';
  const a = await readRail(JSON.stringify({ train: 'G3', day }));
  assert.ok(a.runs);
  assert.equal(a.train?.stops.length, 2);
  assert.equal(a.train?.stops.at(-1)?.[0], 'AOH');
  assert.ok(!paths.some((p) => p.includes('/board-') || p.includes('/tracks-')));
  const match = await readPath(a.edition!.version + '/' + a.train!.id);
  assert.equal(match.segments.length, 1);
  const board = await readRail(JSON.stringify({ from: 'cn-vnp', to: 'cn-aoh', day }));
  const row = board.board?.find((r) => r.trip.id === a.train?.id);
  assert.equal(row?.arrival, 808);
  assert.equal(row?.departure, 560);
  const old = await readRail(JSON.stringify({ train: 'G3', day: '2026-12-21' }));
  assert.equal(old.train?.stops.at(-1)?.[0], 'SHH');
  assert.equal((await readRail('{"train":"G1","day":"2027-02-30"}')).edition, undefined);
  assert.equal((await readRail('{"train":"G1","day":"2026-01-01"}')).edition, undefined);
  assert.equal((await readRail('{"train":"G1","day":"2027-01-02","run":"wrong"}')).train, undefined);
});
