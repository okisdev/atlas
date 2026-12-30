import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import type { AircraftCatalog } from '../src/formats.ts';
import { data } from '../src/paths.ts';
import {
  type Airframe,
  airframeAge,
  airframeAt,
  airframesByHex,
  airframesByMsn,
  airframesByOperator,
  airframesByRegistration,
  checkAirframes,
} from '../src/subjects/airframes.ts';

const read = (file: string) => JSON.parse(readFileSync(join(data, file), 'utf8'));
const rows: Airframe[] = read('travel/airframes.json');
const airlines = new Set(
  readdirSync(join(data, 'airlines'))
    .filter((file) => file.endsWith('.json'))
    .flatMap((file) => Object.keys(read('airlines/' + file))),
);
const { aircraftTypes }: AircraftCatalog = read('aircraft-types.json');
const types = new Set(aircraftTypes.map(({ id }) => id));

test('the catalog links every operator to a public airline and every model to Atlas', () => {
  checkAirframes(rows, airlines, types);
  for (const brand of new Set(rows.flatMap((row) => row.operators.map((o) => o.brand))))
    assert.equal(read('brands/' + brand + '.json').type, 'airline', brand);
  const [azul] = airframesByRegistration(rows, 'PR-YYK');
  assert.equal(azul.status, 'registered');
  assert.equal(azul.manufactureYear, 2016);
  assert.equal(airframeAge(azul, azul.checked), undefined);
  assert.equal(airframesByRegistration(rows, 'B-18101')[0].livery, 'Pikachu Jet CI');
  assert.equal(airframesByRegistration(rows, 'G-BOAD')[0].status, 'preserved');
});

test('a reused mark resolves to different airframes with a gap in between', () => {
  const all = airframesByRegistration(rows, ' vhebb ');
  assert.deepEqual(all.map((r) => r.msn).sort(), ['17697', '522']);
  assert.equal(airframesByRegistration(rows, 'VH-EBB', '1959-06-26')[0].name, 'City of Sydney');
  assert.equal(airframesByRegistration(rows, 'VH-EBB', '1967-04-26')[0].msn, '17697');
  for (const day of ['1967-04-27', '2002-11-26', '2026-02-29', '2050-01-01'])
    assert.deepEqual(airframesByRegistration(rows, 'VH-EBB', day), []);
  assert.equal(airframesByRegistration(rows, 'VH-EBB', '2002-11-27')[0].name, 'Albany');
});

test('registration and airline change independently without filling gaps', () => {
  const [a330] = airframesByMsn(rows, '0522', 'airbus-a330-200');
  assert.equal(airframeAt(a330, '2006-10-28').operator, 'qantas');
  assert.equal(airframeAt(a330, '2006-11-01').operator, undefined);
  assert.equal(airframeAt(a330, '2006-11-14').operator, 'jetstar');
  assert.equal(airframeAt(a330, '2014-08-01').operator, 'qantas');
  assert.deepEqual(airframesByOperator([a330], 'jetstar', '2014-08-01'), []);
  assert.deepEqual(airframesByOperator([a330], 'qantas'), [a330]);
  const [jumbo] = airframesByRegistration(rows, 'PH-BUE');
  assert.equal(airframeAt(jumbo, '1976-04-16').registration, 'HS-VGG');
  assert.equal(airframeAt(jumbo, '1977-01-19').registration, 'PH-BUE');
  assert.equal(airframeAt(jumbo, '1991-07-28').operator, 'garuda');
  assert.equal(airframeAt(jumbo, '1991-07-29').operator, 'klm');
  const [gol] = airframesByRegistration(rows, 'PR-GGD');
  assert.equal(airframeAt(gol, '2023-04-05').registration, 'PR-GGD');
  assert.equal(airframeAt(gol, '2023-04-06').registration, 'PS-GFD');
  assert.equal(airframeAt(gol, '2023-04-06').operator, undefined);
});

test('age counts completed years since first flight, independently of delivery', () => {
  const [nancy] = airframesByMsn(rows, '014', 'airbus-a380-800');
  assert.equal(nancy.name, 'Nancy-Bird Walton');
  assert.equal(nancy.delivery, '2008-09-19');
  assert.equal(airframeAge(nancy, '2008-01-24'), undefined);
  assert.equal(airframeAge(nancy, '2008-01-25'), 0);
  assert.equal(airframeAge(nancy, '2026-01-24'), 17);
  assert.equal(airframeAge(nancy, '2026-01-25'), 18);
  assert.equal(airframeAge(nancy, '2026-02-29'), undefined);
  assert.equal(airframeAge({ ...nancy, firstFlight: undefined }, nancy.checked), undefined);
});

const [klm] = airframesByHex(rows, '484fde');
const [etihad] = airframesByHex(rows, '896327');

test('ICAO addresses belong to a registration period and an undated claim does not prove a past assignment', () => {
  assert.equal(klm.registrations[0].registration, 'PH-BCD');
  assert.equal(etihad.registrations[0].registration, 'A6-ETJ');
  assert.deepEqual(airframesByHex(rows, '484FDE', '1999-01-01'), []);
  const old = { ...klm, registrations: [{ ...klm.registrations[0], start: '2016-01-01', end: '2020-01-01' }] };
  const next = { ...etihad, registrations: [{ ...etihad.registrations[0], icaoHex: '484FDE', start: '2020-01-01' }] };
  checkAirframes([old, next], airlines, types);
  assert.deepEqual(airframesByHex([old, next], '484FDE', '2020-01-01'), [next]);
  assert.throws(() => checkAirframes([klm, next], airlines, types), /overlapping assignments for ICAO/);
});

test('serial numbers are scoped to an aircraft type and marks ignore the printed separator', () => {
  const other = { ...etihad, msn: klm.msn };
  checkAirframes([klm, other], airlines, types);
  assert.deepEqual(airframesByMsn([klm, other], klm.msn), [klm, other]);
  assert.deepEqual(airframesByMsn([klm, other], klm.msn, etihad.aircraftType), [other]);
  assert.throws(
    () => checkAirframes([klm, { ...other, aircraftType: klm.aircraftType, msn: '0' + klm.msn }], airlines, types),
    /duplicate MSN/,
  );
  assert.throws(
    () => checkAirframes([klm, { ...etihad, registrations: [{ registration: 'PHBCD' }] }], airlines, types),
    /overlapping assignments/,
  );
  assert.throws(() => checkAirframes([klm, { ...etihad, id: klm.id }], airlines, types), /duplicate id/);
});

test('invalid evidence, identities, addresses and periods fail publication', () => {
  const reject = (change: object) => assert.throws(() => checkAirframes([{ ...klm, ...change }], airlines, types));
  assert.throws(() => checkAirframes([], airlines, types));
  for (const change of [
    { id: 'bad id' },
    { aircraftType: 'unknown' },
    { msn: 12 },
    { msn: '60.708' },
    { extra: true },
    { checked: '2026-02-29' },
    { sources: [] },
    { sources: ['http://example.com/'] },
    { sources: ['https://www.iata.org/'] },
    { sources: [...klm.sources, ...klm.sources] },
    { firstFlight: '2024-04-31' },
    { delivery: '2030-01-01' },
    { manufactureYear: 2030 },
    { firstFlight: '2001-01-02', delivery: '2001-01-01' },
    { status: 'unknown' },
    { livery: '' },
    { name: ' ' },
    { operators: [] },
    { operators: [{ brand: 'unknown' }] },
    { operators: [{ brand: 'klm', end: '2010-08-01' }] },
    { firstFlight: '2010-08-01', operators: [{ brand: 'klm', start: '2009-01-01' }] },
    { registrations: [] },
    { registrations: [null] },
    { operators: [{ brand: 'klm' }, { brand: 'qantas', start: '2020-03-01' }] },
    {
      registrations: [
        { registration: 'A6-ETJ', start: '2019-01-01', end: '2020-01-02' },
        { registration: 'PH-BCD', start: '2020-01-01' },
      ],
    },
  ])
    reject(change);
  for (const period of [
    { registration: 'ph-bcd' },
    { registration: 'PH--BCD' },
    { icaoHex: 'ZZZZZZ' },
    { icaoHex: '000000' },
    { icaoHex: '484FD' },
    { start: '2025-02-29' },
    { end: '2030-01-01' },
    { unknown: true },
    { start: '2020-01-01', end: '2020-01-01' },
    { start: '2021-01-01', end: '2020-01-01' },
  ])
    reject({ registrations: [{ ...klm.registrations[0], ...period }] });
});

test('a destroyed airframe does not keep aging beyond its recorded history', () => {
  const [plane] = airframesByRegistration(rows, 'PH-BUF');
  assert.equal(airframeAge(plane, '1977-03-27'), 5);
  assert.equal(airframeAge(plane, '1977-03-28'), undefined);
  assert.equal(airframeAge(plane, plane.checked), undefined);
  assert.equal(airframesByMsn([{ ...plane, msn: 'A-123' }], 'A123')[0].id, plane.id);
});
