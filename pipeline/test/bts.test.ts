import assert from 'node:assert/strict';
import test from 'node:test';
import { flightsOf, requestFor } from '../src/refresh/bts.ts';

const form = `T-100 International Segment  (All Carriers)
<span>Latest Available Data: February 2024</span>
<option value="2">February</option>
<input type="hidden" name="__VIEWSTATE" id="__VIEWSTATE" value="a+b=" />
<input type="hidden" name="__EVENTVALIDATION" id="__EVENTVALIDATION" value="event" />`;

test('the all carrier release selects one whole month and preserves the download form', () => {
  const { start, end, body } = requestFor(form);
  assert.equal(start, '2024-02-01');
  assert.equal(end, '2024-02-29');
  assert.equal(body.get('cboYear'), '2024');
  assert.equal(body.get('cboPeriod'), '2');
  assert.equal(body.get('cboGeography'), 'All');
  assert.equal(body.get('__VIEWSTATE'), 'a+b=');
  assert.equal(body.get('DEPARTURES_PERFORMED'), 'on');
  assert.equal(body.get('CLASS'), 'on');
});

test('an incomplete month, another table or a broken form cannot produce a request', () => {
  assert.throws(() => requestFor(form.replace('2024', '2999')), /Incomplete BTS month/);
  assert.throws(() => requestFor(form.replace('All Carriers', 'US Carriers Only')), /release/);
  assert.throws(() => requestFor(form.replace('Segment', 'Market')), /release/);
  assert.throws(() => requestFor(form.replace('__VIEWSTATE', 'missing')), /form/);
});

const airlines = [
  { id: 'air-canada', region: 'ca', dot: ['1', '2'] },
  { id: 'cargo', region: 'ca', dot: ['4'], cargo: true as const },
  { id: 'one', region: 'us', dot: ['3'] },
  { id: 'two', region: 'tr', dot: ['3'] },
  { id: 'amelia-fr', region: 'fr', dot: ['12'] },
  { id: 'edelweiss-air', region: 'ch', dot: ['20234'] },
];
const airports = ['JFK', 'YYZ', 'ZRH', 'LAS'].map((iata) => ({ iata }));
const header = 'YEAR,MONTH,CLASS,CARRIER,AIRLINE_ID,ORIGIN,DEST,DEPARTURES_PERFORMED,DEPARTURES_SCHEDULED';
const flights = (...rows: string[]) => flightsOf([header, ...rows].join('\r\n'), '2024-02-01', airlines, airports);

test('scheduled passenger departures add across aircraft and codes, keeping each direction separate', () => {
  assert.deepEqual(
    flights(
      '2024,2,F,AC,1,YYZ,JFK,2.00,0',
      '2024,2,F,AC,1,JFK,YYZ,8.00,12',
      '2024,2,F,AC,1,YYZ,JFK,4.00,6',
      '2024,2,F,QK,2,YYZ,JFK,3.00,3',
      '2024,2,G,AC,1,YYZ,JFK,17,17',
      '2024,2,L,AC,1,YYZ,JFK,5,0',
      '2024,2,F,AC,1,YYZ,LAS,0.00,7',
    ),
    [
      { id: 'air-canada', region: 'ca', from: 'JFK', to: 'YYZ', count: 8 },
      { id: 'air-canada', region: 'ca', from: 'YYZ', to: 'JFK', count: 9 },
    ],
  );
});

test('a DOT reporting code can belong to another airline in the ticket directory', () => {
  assert.deepEqual(flights('2024,2,F,8R,20234,ZRH,LAS,9,0'), [
    { id: 'edelweiss-air', region: 'ch', from: 'ZRH', to: 'LAS', count: 9 },
  ]);
});

test('unknown, ambiguous and cargo carriers and unlisted airports are left out', () => {
  assert.deepEqual(
    flights(
      '2024,2,F,TI,3,YYZ,JFK,1,0',
      '2024,2,F,ZZ,4,YYZ,JFK,1,0',
      '2024,2,F,AC,5,YYZ,JFK,1,0',
      '2024,2,F,AC,1,XXX,JFK,1,0',
      '2024,2,F,AC,1,JFK,XXX,1,0',
      '2024,2,F,QK,6,YYZ,JFK,1,0',
      '2024,2,F,QK,7,YYZ,JFK,1,0',
    ),
    [],
  );
});

test('a wrong month, broken row or invalid count fails the whole import', () => {
  const valid = '2024,2,F,AC,1,YYZ,JFK,1,0';
  assert.throws(() => flights(valid, '2024,1,F,AC,1,YYZ,JFK,2,0'), /Expected BTS data/);
  assert.throws(() => flights(valid, '2024,2,F'), /Invalid BTS segment table/);
  for (const count of ['', '-1', '1.5', 'NaN'])
    assert.throws(() => flights(valid, `2024,2,F,AC,1,YYZ,JFK,${count},0`), /Invalid BTS departures/);
});
