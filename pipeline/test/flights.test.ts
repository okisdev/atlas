import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { observations, saveSchedule, timetable, withWeekdays } from '../src/refresh/flights.ts';
import { load, sample, airline, pngOf } from './sample.ts';

const airport = sample()['airports/hk.json'].HKG;
const subjects = load({
  ...sample(),
  'airports/tw.json': { TPE: { ...airport, icao: 'RCTP' } },
  'airports/jp.json': { KIX: { ...airport, icao: 'RJBB' } },
}).subjects;
const outbound = {
  time: '08:30',
  flight: [
    { no: 'CX 564', airline: 'CPA' },
    { no: 'JL 7054', airline: 'JAL' },
  ],
  status: 'Dep 08:38',
  destination: ['TPE', 'KIX'],
};
const date = '2026-12-15';
const board = { date, arrival: false, cargo: false, list: [outbound] };

test('a shared flight counts once at the adjacent airport, even if it has a later stop', () => {
  const feed = observations(subjects, [
    board,
    {
      ...board,
      date: '2026-12-17',
      list: [
        outbound,
        { ...outbound, status: 'Cancelled', time: '10:15' },
        { ...outbound, time: '11:00', flight: [{ no: 'JL 7054', airline: 'CPA' }] },
      ],
    },
  ]);
  assert.deepEqual(feed.flights, [
    {
      id: 'cathay-pacific',
      region: 'hk',
      from: 'HKG',
      to: 'TPE',
      number: 'CX564',
      shares: ['JL7054'],
      itinerary: ['HKG', 'TPE', 'KIX'],
      departure: '08:30',
      start: date,
      end: '2026-12-17',
      days: '24',
    },
  ]);
  assert.throws(() => observations(subjects, [board, { ...board, date: '2026-12-22' }]), /one week/);
  const inbound = observations(subjects, [
    { ...board, arrival: true, list: [{ ...outbound, status: 'At gate 11:42', origin: ['KIX', 'TPE'] }] },
  ]);
  assert.equal(inbound.flights[0].from, 'TPE');
  assert.equal(inbound.flights[0].to, 'HKG');
  assert.equal(inbound.flights[0].arrival, '08:30');
});

test('an explicit timetable splits at a stop and preserves operating days, times and codeshares', () => {
  const csv =
    '\uFEFFAirline,FlightNumber,CodeShareInfo,DepartureAirport,DepartureDateTime,TransitAirport_1,TransitAirportArrival_1,TransitAirportDeparture_1,ArrivalAirport,ArrivalDateTime,ScheduleStartDate,ScheduleEndDate,WeekDay\r\nCX,CX564,JL7054;JL7054,HKG,0830,TPE,1010,1115,KIX,1445,2026/12/14,2026/12/20,0204007';
  const { flights } = timetable(subjects, 'tw', csv);
  assert.deepEqual(
    flights.map((r) => [r.from, r.to, r.departure, r.arrival, r.days, r.shares]),
    [
      ['HKG', 'TPE', '08:30', '10:10', '247', ['JL7054']],
      ['TPE', 'KIX', '11:15', '14:45', '247', ['JL7054']],
    ],
  );
  assert.throws(
    () => timetable({ ...subjects, airlines: [...subjects.airlines, subjects.airlines[0]] }, 'tw', csv),
    /no matching/,
  );
});

test('the dated Taoyuan table supplies both airports without guessing from a flight number', () => {
  const csv =
    '飛行日期,航空公司,航班號,出發地,表訂起飛時間,目的地,表定抵達時間\n"2026-12-15","CX","CX564","TPE","2026-12-15T11:15:00","KIX","2026-12-15T14:45:00"';
  const [row] = timetable(subjects, 'tpe', csv).flights;
  assert.deepEqual(
    [row.from, row.to, row.start, row.end, row.departure, row.arrival],
    ['TPE', 'KIX', date, date, '11:15', '14:45'],
  );
  assert.throws(() => timetable(subjects, 'tpe', csv.replace('KIX', 'XXX')), /no matching/);
});

test('a failed refresh leaves the last valid file intact', () => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-flights-'));
  try {
    const feed = observations(subjects, [board]);
    saveSchedule(subjects, feed, dir);
    const prev = readFileSync(join(dir, 'hk.json'), 'utf8');
    for (const change of [
      { from: 'KIX' },
      { to: 'XXX' },
      { region: 'gb' },
      { shares: ['CX564'] },
      { start: '2026-02-30' },
      { departure: '24:01' },
      { days: '8' },
      { itinerary: ['KIX', 'TPE', 'HKG'] },
    ]) {
      assert.throws(
        () => saveSchedule(subjects, { ...feed, flights: [{ ...feed.flights[0], ...change }] }, dir),
        /flights\/hk/,
      );
    }
    assert.throws(() => saveSchedule(subjects, { ...feed, flights: [] }, dir), /no flights/);
    assert.throws(
      () => saveSchedule(subjects, observations(subjects, [{ ...board, date: '2025-01-01' }]), dir),
      /older/,
    );
    assert.deepEqual(readdirSync(dir), ['hk.json']);
    assert.equal(readFileSync(join(dir, 'hk.json'), 'utf8'), prev);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('airline metadata stays tied to the right issuer, designator and airport', () => {
  const files = sample();
  const row = airline({
    icao: ['CPA'],
    prefixes: ['001'],
    callsigns: { CPA: 'CATHAY' },
    hubs: ['HKG'],
    alliance: 'oneworld',
  });
  const loadWith = (rest = {}) =>
    load({ ...files, 'airlines/hk.json': { 'cathay-pacific': { ...row, ...rest } }, 'icons/keeta.png': pngOf(512) });
  assert.deepEqual(loadWith().subjects.airlines[0].prefixes, ['001']);
  for (const bad of [
    { prefixes: ['1'] },
    { prefixes: [123] },
    { callsigns: { ABC: 'CATHAY' } },
    { hubs: ['XXX'] },
    { alliance: 'unknown' },
  ])
    assert.throws(() => loadWith(bad));
  assert.throws(
    () =>
      load({ ...files, 'airlines/hk.json': { 'cathay-pacific': row, 'hk-express': airline({ prefixes: ['001'] }) } }),
    /already belongs/,
  );
});

test('only one weekly row matching number, date, destination and both times can extend a dated flight', () => {
  const dated = timetable(
    subjects,
    'tpe',
    '飛行日期,航空公司,航班號,出發地,表訂起飛時間,目的地,表定抵達時間\n2026-12-15,CX,CX564,TPE,2026-12-15T11:15:00,KIX,2026-12-15T14:45:00',
  );
  const columns = '航空公司代碼,班次,預定時間,航班目的地,預定時間,起飛或抵達的星期,有效起始日期,有效終止日期\n';
  const cx = 'CX,564,11:15:00,KIX,14:45:00,0204007,2026-12-14,2026-12-20';
  const extended = withWeekdays(dated, columns + cx);
  assert.equal(extended.flights[0].days, '247');
  assert.equal(extended.end, '2026-12-20');
  for (const invalid of [
    cx + '\n' + cx,
    cx.replace('0204007', '0004007'),
    cx.replace('KIX', 'TPE'),
    cx.replace('11:15', '11:25'),
    cx.replace('14:45', '14:50'),
  ])
    assert.deepEqual(withWeekdays(dated, columns + invalid), dated);
});

test('missing flight data cannot create spurious legs or codeshares', () => {
  const { flights } = observations(subjects, [
    {
      ...board,
      list: [
        { ...outbound, flight: [] },
        { ...outbound, destination: undefined },
        { ...outbound, time: '25:00' },
        { ...outbound, flight: [{ no: 'CX BAD', airline: 'CPA' }] },
        { ...outbound, destination: ['TPE', 'XXX'], flight: [outbound.flight[0], { no: '12345', airline: 'ABC' }] },
      ],
    },
  ]);
  assert.equal(flights.length, 1);
  assert.equal(flights[0].itinerary, undefined);
  assert.equal(flights[0].shares, undefined);
  const csv =
    'Airline,FlightNumber,CodeShareInfo,DepartureAirport,DepartureDateTime,ArrivalAirport,ArrivalDateTime,ScheduleStartDate,ScheduleEndDate,WeekDay\nCX,CX564,,HKG,830,TPE,1010,2026/12/14,2026/12/20,1234567';
  const schedule = timetable(subjects, 'tw', csv);
  assert.equal(schedule.flights[0].departure, '08:30');
  assert.throws(() => timetable(subjects, 'tw', csv.replace('1234567', '0000000')), /no matching/);
  for (const invalid of ['', '<html>Broken</html>', 'old,columns\na,b'])
    assert.throws(() => withWeekdays(schedule, invalid), /incomplete/);
});

test('only a confirmed change in schedule coverage can replace a larger period', () => {
  const dir = mkdtempSync(join(tmpdir(), 'flights-'));
  try {
    const csv =
      'Airline,FlightNumber,CodeShareInfo,DepartureAirport,DepartureDateTime,ArrivalAirport,ArrivalDateTime,ScheduleStartDate,ScheduleEndDate,WeekDay\nCX,CX564,,HKG,0830,TPE,1010,2026/12/14,2026/12/20,1234567';
    const before = timetable(subjects, 'tw', csv);
    const change = timetable(subjects, 'tw', csv.replace('12/20', '12/19'));
    saveSchedule(subjects, before, dir);
    assert.throws(() => saveSchedule(subjects, change, dir), /--accept/);
    saveSchedule(subjects, change, dir, true);
    assert.throws(() => saveSchedule(subjects, { ...change, flights: [] }, dir, true), /no flights/);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'tw.json'), 'utf8')), change);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
