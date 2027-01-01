import { railFiles } from '../src/publish/rail.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { RailTrip, RailIndex, RailSchedule } from '../src/formats.ts';
import { editionOn, railClock, railShard, railBoards, railDay, trainsOn } from '../src/rail-calendar.ts';

const first = '2026-12-31';
const second = '2027-01-01';
const third = '2027-01-02';
const through: RailTrip = {
  id: 'T1',
  numbers: ['K1', 'K4'],
  service: 'S1',
  stops: [
    ['AAA', 15, 15],
    ['BBB', 1438, 1443],
    ['CCC', 1500, 1505],
    ['DDD', 2910, 2910],
  ],
};
const local: RailTrip = {
  id: 'T2',
  numbers: ['G2'],
  service: 'S2',
  stops: [
    ['BBX', 10, 10],
    ['DDX', 65, 65],
  ],
};
const feed = { days: { S1: [first, second, third], S2: [second] }, trips: [local, through] };

test('civil days cross the year and leap day in either direction', () => {
  assert.equal(railDay(third, -2), first);
  assert.equal(railDay('2024-02-28', 1), '2024-02-29');
  assert.equal(railDay('2024-02-29', 1), '2024-03-01');
});

test('a midnight dwell appears on both station boards in local time order, once per call', () => {
  assert.deepEqual(railBoards(feed, ['BBB', 'BBX', 'BBB'], second), [
    { trip: through, day: first, index: 1, arrival: 1438, departure: 1443 },
    { trip: local, day: second, index: 0, arrival: 10, departure: 10 },
    { trip: through, day: second, index: 1, arrival: 1438, departure: 1443 },
  ]);
  assert.deepEqual(railBoards(feed, ['DDD'], third), [
    { trip: through, day: first, index: 3, arrival: 2910, departure: 2910 },
  ]);
});

test('direct journeys use the boarding date and the first later matching arrival across aliases and train numbers', () => {
  assert.deepEqual(railBoards(feed, ['BBB', 'BBX'], second, ['DDD', 'DDX']), [
    { trip: through, day: first, index: 1, end: 3, arrival: 2910, departure: 1443 },
    { trip: local, day: second, index: 0, end: 1, arrival: 65, departure: 10 },
  ]);
  assert.deepEqual(railBoards(feed, ['AAA'], first, ['DDD', 'CCC']), [
    { trip: through, day: first, index: 0, end: 2, arrival: 1500, departure: 15 },
  ]);
  assert.deepEqual(railBoards(feed, ['BBB'], first, ['CCC']), []);
  assert.deepEqual(railBoards(feed, ['CCC'], second, ['BBB', 'CCC']), []);
  assert.deepEqual(railBoards(feed, ['DDD'], third, ['AAA']), []);
  assert.deepEqual(railBoards(feed, ['AAA'], first, []), []);
});

test('active trips include the first departure, dwell across midnight and the final arrival', () => {
  const single = { trips: [through], days: { S1: [first] } };
  assert.deepEqual(trainsOn(single, first, 14), []);
  for (const [date, clock, minute, index] of [
    [first, 15, 15, 0],
    [first, 1437, 1437, 0],
    [first, 1438, 1438, 1],
    [second, 0, 1440, 1],
    [second, 3, 1443, 1],
    [second, 59, 1499, 1],
    [second, 60, 1500, 2],
    [third, 30, 2910, 3],
  ] as const) {
    assert.deepEqual(trainsOn(single, date, clock), [{ trip: through, day: first, minute, index }]);
  }
  assert.deepEqual(trainsOn(single, third, 31), []);
});

test('three overlapping runs of the same trip keep their own origin and reached stop', () => {
  assert.deepEqual(trainsOn(feed, third, 20), [
    { trip: through, day: third, minute: 20, index: 0 },
    { trip: through, day: second, minute: 1460, index: 1 },
    { trip: through, day: first, minute: 2900, index: 2 },
  ]);
});

test('a midnight arrival belongs to the new date even when it ends the only scheduled run', () => {
  const trip: RailTrip = {
    ...local,
    stops: [
      ['BBX', 1430, 1430],
      ['DDX', 1440, 1440],
    ],
  };
  const single = { trips: [trip], days: { S2: [first] } };
  assert.deepEqual(railBoards(single, ['DDX'], first), []);
  assert.deepEqual(railBoards(single, ['DDX'], second), [
    { trip, day: first, index: 1, arrival: 1440, departure: 1440 },
  ]);
  assert.deepEqual(trainsOn(single, second, 0), [{ trip, day: first, minute: 1440, index: 1 }]);
  assert.deepEqual(trainsOn(single, second, 1), []);
});

test('missing services, gaps and expired days never borrow a schedule', () => {
  const sparse = { trips: feed.trips, days: { S1: [first, third] } };
  assert.deepEqual(railBoards(sparse, ['AAA', 'BBX'], second), []);
  assert.deepEqual(trainsOn(sparse, second, 20), [{ trip: through, day: first, minute: 1460, index: 1 }]);
  assert.deepEqual(railBoards(sparse, ['AAA', 'BBB', 'CCC', 'DDD'], '2027-01-05'), []);
  assert.deepEqual(trainsOn(sparse, '2027-01-05', 20), []);
});

test('editions meet at the timetable change without extending an expired service', () => {
  const files = railFiles([], []);
  const { editions }: RailIndex = JSON.parse(files.get('catalog/rail/editions.json')!);
  assert.equal(editionOn(editions, '2026-12-27')?.version, '2026-12-20');
  assert.equal(editionOn(editions, '2026-12-28')?.version, '2027-01-01');
  assert.equal(editionOn(editions, '2020-01-01'), undefined);
  for (const edition of editions) {
    const dir = 'catalog/rail/' + edition.version + '/';
    const { days, numbers }: RailSchedule = JSON.parse(files.get(dir + 'schedule.json')!);
    assert.ok(
      Object.values(days)
        .flat()
        .every((day) => day >= edition.from && day <= edition.until),
    );
    const id = numbers.G3[0];
    const trains: RailTrip[] = JSON.parse(files.get(dir + 'train-' + railShard(id) + '.json')!);
    const trip = trains.find((t) => t.id === id)!;
    const board: RailTrip[] = JSON.parse(files.get(dir + 'board-' + railShard('cn-vnp') + '.json')!);
    assert.deepEqual(
      board.find((t) => t.id === id),
      trip,
    );
    assert.ok(files.size < 800);
  }
  assert.equal(railClock(1445), '00:05 +1');
});
