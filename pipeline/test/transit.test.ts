import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { TransitTimes, TransitNetwork, TransitExit, TransitVolume, TransitWalks } from '../src/formats.ts';
import { callsAt, departures, plan, serviceWindow } from '../src/transit.ts';
import { serviceTime } from '../src/service-day.ts';
const read = <T>(key: string): T =>
  JSON.parse(readFileSync(new URL('../../dist/latest/catalog/transit/sg/' + key + '.json', import.meta.url), 'utf8'));
const n = read<TransitNetwork>('network'),
  t = read<TransitTimes>('times'),
  walk = read<TransitWalks>('walk');
const day = '2027-01-02';
test('Singapore stations keep interchanges, exact stop codes and both visits to Stadium', () => {
  assert.equal(Object.keys(n.points).length, 5212 + 187);
  assert.deepEqual(n.points['sg-q2641398'].codes, ['NS22', 'TE14']);
  assert.equal(n.points['09023'].road, 'Orchard Turn');
  const exits = read<TransitExit[]>('exits');
  assert.ok(exits.some(([id, ref]) => id === 'sg-q2641398' && ref === 'Exit 7'));
  assert.deepEqual(
    callsAt(n, '80199')
      .filter((o) => o.pattern.line === '11')
      .map((c) => c.index + 1),
    [7, 18],
  );
  assert.equal(n.patterns.filter((p) => p.mode === 'bus').length, 800);
  assert.equal(n.patterns.find((p) => p.id === '190.1')!.stops.indexOf('09047'), 17);
  assert.equal(n.patterns.find((p) => p.id === '190.2')!.stops.indexOf('09023'), 14);
  assert.ok(walk.links.some(([a, b]) => a === 'sg-q2641398' && b === '09023'));
  const data = read<TransitVolume>('volume');
  assert.equal(data.month, '2026-10');
  assert.ok(data.counts['09023'].some(Boolean));
});
test('service day preserves overnight last buses, holidays, missing calls and dated trains', () => {
  assert.deepEqual(serviceWindow(t, '190.2', 14, day), { first: 378, last: 1436 });
  assert.equal(serviceWindow(t, '190.1', 17, '2027-01-01')?.last, 1444);
  assert.equal(
    serviceWindow(t, '950.1', n.patterns.find((p) => p.id === '950.1')!.stops.indexOf('47711'), day),
    undefined,
  );
  assert.deepEqual(serviceTime('Asia/Singapore', new Date('2027-01-01T16:02:00Z')), { day, minute: 2 });
  assert.ok(departures(t, 'EW.3', 0, day).length > 50);
  assert.equal(departures(t, 'EW.3', 0, '2029-01-01').length, 0);
});
test('direct buses respect direction, time constraints and fare distance', () => {
  const direct = (from: string, to: string, m = 720) => plan(n, t, walk, from, to, day, m, 'direct');
  const [r] = direct('09023', '44009');
  assert.ok(r && r.end > 740 && r.rides === 1 && r.fare === 224);
  assert.equal(
    direct('09047', '44009').some((r) => r.legs.some((l) => 'pattern' in l && l.pattern.line === '190')),
    false,
  );
  assert.equal(direct('09023', '44009', 160).length, 0);
  assert.deepEqual(direct('constructor', '09047'), []);
});
test('the airport branch connects through Tanah Merah to Orchard without teleporting', () => {
  const [trip] = plan(n, t, walk, 'sg-q3268527', 'sg-q2641398', day, 720);
  assert.ok(trip && trip.rides >= 2 && trip.end < 840);
  let stop = 'sg-q3268527';
  for (const l of trip.legs) {
    if ('pattern' in l) {
      assert.equal(l.pattern.stops[l.from], stop);
      stop = l.pattern.stops[l.to];
    } else {
      assert.equal(l.from, stop);
      stop = l.to;
    }
  }
  assert.equal(stop, 'sg-q2641398');
});

test('a late bus can reach a train after midnight, but the connection fails after its final departure', () => {
  const bus = {
    id: 'a',
    line: '1',
    name: '1',
    color: '#000000',
    mode: 'bus' as const,
    stops: ['09023', '09047'],
    operator: 'A',
    direction: 'Orchard',
    distance: [0, 2],
  };
  const train = { ...bus, id: 'b', line: 'B', mode: 'metro' as const, stops: ['09047', '44009'] };
  const net = { ...n, patterns: [bus, train] };
  const window: [number, number, number, number, number, number] = [400, 1455, 400, 1455, 400, 1455];
  const times: TransitTimes = {
    ...t,
    calendars: [{ days: [1, 1, 1, 1, 1, 1, 1], exceptions: {}, start: day, end: day }],
    windows: { a: [window, window] },
    scheduled: { b: { profiles: [[0, 0, 200, 210]], runs: [[1460 * 60, 0, 0]] } },
  };
  const route = (m: number) => plan(net, times, { links: [] }, '09023', '44009', day, m);
  const r = route(1435);
  assert.equal(r[0]?.rides, 2);
  assert.ok(r[0].end > 1440);
  times.scheduled.b.runs[0][0] = 1445 * 60;
  assert.deepEqual(route(1435), []);
});
