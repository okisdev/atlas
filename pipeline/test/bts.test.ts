import assert from 'node:assert/strict';
import test from 'node:test';
import { feedOf, flightsOf, requestFor } from '../src/refresh/bts.ts';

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
  for (const field of [
    'YEAR',
    'MONTH',
    'CLASS',
    'DEPARTURES_SCHEDULED',
    'DEPARTURES_PERFORMED',
    'SEATS',
    'PASSENGERS',
    'AIRLINE_ID',
    'CARRIER',
    'ORIGIN',
    'DEST',
    'AIRCRAFT_TYPE',
  ])
    assert.equal(body.get(field), 'on');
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
const header =
  'YEAR,MONTH,CLASS,CARRIER,AIRLINE_ID,ORIGIN,DEST,DEPARTURES_PERFORMED,DEPARTURES_SCHEDULED,SEATS,PASSENGERS,AIRCRAFT_TYPE';
const flights = (...rows: string[]) => flightsOf([header, ...rows].join('\r\n'), '2024-02-01', airlines, airports);

test('scheduled passenger totals, aircraft mix and weighted stats aggregate across aircraft and codes by direction', () => {
  assert.deepEqual(
    flights(
      '2024,2,F,AC,1,YYZ,JFK,2.00,0,600.00,540.00,699',
      '2024,2,F,AC,1,JFK,YYZ,8.00,12,1200.00,960.00,694',
      '2024,2,F,AC,1,YYZ,JFK,4.00,6,800.00,600.00,699',
      '2024,2,F,QK,2,YYZ,JFK,3.00,3,228.00,114.00,79',
      '2024,2,F,AC,1,YYZ,JFK,0.00,2,0,0,614',
      '2024,2,G,AC,1,YYZ,JFK,17,17,0,0,694',
      '2024,2,L,AC,1,YYZ,JFK,5,0,900,800,694',
      '2024,2,F,AC,1,YYZ,LAS,0.00,7,0,0,694',
    ),
    [
      {
        id: 'air-canada',
        region: 'ca',
        from: 'JFK',
        to: 'YYZ',
        count: 8,
        departuresScheduled: 12,
        passengers: 960,
        seats: 1200,
        loadFactor: 0.8,
        averageSeats: 150,
        averagePassengers: 120,
        aircraftMix: { '694': 8 },
      },
      {
        id: 'air-canada',
        region: 'ca',
        from: 'YYZ',
        to: 'JFK',
        count: 9,
        departuresScheduled: 11,
        passengers: 1254,
        seats: 1628,
        loadFactor: 0.7703,
        averageSeats: 180.9,
        averagePassengers: 139.3,
        aircraftMix: { '079': 3, '699': 6 },
      },
    ],
  );
});

test('a DOT reporting code can belong to another airline and omits unreported scheduled departures', () => {
  assert.deepEqual(flights('2024,2,F,8R,20234,ZRH,LAS,9,0,2826,2500,687'), [
    {
      id: 'edelweiss-air',
      region: 'ch',
      from: 'ZRH',
      to: 'LAS',
      count: 9,
      passengers: 2500,
      seats: 2826,
      loadFactor: 0.8846,
      averageSeats: 314,
      averagePassengers: 277.8,
      aircraftMix: { '687': 9 },
    },
  ]);
});

test('weighted statistics are emitted only when mathematically justified', () => {
  assert.deepEqual(
    flights(
      '2024,2,F,AC,1,YYZ,JFK,1,1,180,0,694',
      '2024,2,F,AC,1,JFK,YYZ,20,20,4000,3200,694',
      '2024,2,F,AC,1,JFK,YYZ,2,0,0,0,694',
      '2024,2,F,AC,1,YYZ,LAS,5,5,0,600,694',
      '2024,2,F,AC,1,LAS,YYZ,2,2,200,210,694',
      '2024,2,F,8R,20234,ZRH,LAS,4,0,0,0,0',
    ),
    [
      {
        id: 'air-canada',
        region: 'ca',
        from: 'JFK',
        to: 'YYZ',
        count: 22,
        departuresScheduled: 20,
        passengers: 3200,
        seats: 4000,
        aircraftMix: { '694': 22 },
      },
      {
        id: 'air-canada',
        region: 'ca',
        from: 'LAS',
        to: 'YYZ',
        count: 2,
        departuresScheduled: 2,
        passengers: 210,
        seats: 200,
        averageSeats: 100,
        averagePassengers: 105,
        aircraftMix: { '694': 2 },
      },
      {
        id: 'air-canada',
        region: 'ca',
        from: 'YYZ',
        to: 'JFK',
        count: 1,
        departuresScheduled: 1,
        passengers: 0,
        seats: 180,
        loadFactor: 0,
        averageSeats: 180,
        averagePassengers: 0,
        aircraftMix: { '694': 1 },
      },
      {
        id: 'air-canada',
        region: 'ca',
        from: 'YYZ',
        to: 'LAS',
        count: 5,
        departuresScheduled: 5,
        passengers: 600,
        aircraftMix: { '694': 5 },
      },
      {
        id: 'edelweiss-air',
        region: 'ch',
        from: 'ZRH',
        to: 'LAS',
        count: 4,
      },
    ],
  );
  assert.deepEqual(flights('2024,2,F,AC,1,YYZ,JFK,10,10,2000,1500,694', '2024,2,F,AC,1,YYZ,JFK,1,0,0,10,694'), [
    {
      id: 'air-canada',
      region: 'ca',
      from: 'YYZ',
      to: 'JFK',
      count: 11,
      departuresScheduled: 10,
      passengers: 1510,
      seats: 2000,
      aircraftMix: { '694': 11 },
    },
  ]);
});

test('unknown, ambiguous and cargo carriers and unlisted airports are left out', () => {
  assert.deepEqual(
    flights(
      '2024,2,F,TI,3,YYZ,JFK,1,0,100,80,694',
      '2024,2,F,ZZ,4,YYZ,JFK,1,0,100,80,694',
      '2024,2,F,AC,5,YYZ,JFK,1,0,100,80,694',
      '2024,2,F,AC,1,XXX,JFK,1,0,100,80,694',
      '2024,2,F,AC,1,JFK,XXX,1,0,100,80,694',
      '2024,2,F,QK,6,YYZ,JFK,1,0,100,80,694',
      '2024,2,F,QK,7,YYZ,JFK,1,0,100,80,694',
    ),
    [],
  );
});

test('a wrong month, broken row, missing column or invalid numeric or aircraft field fails the whole import', () => {
  const valid = '2024,2,F,AC,1,YYZ,JFK,1,0,100,80,694';
  assert.throws(() => flights(valid, '2024,1,F,AC,1,YYZ,JFK,2,0,200,160,694'), /Expected BTS data/);
  assert.throws(() => flights(valid, '2024,2,F'), /Invalid BTS segment table/);
  assert.throws(
    () =>
      flightsOf(
        'YEAR,MONTH,CLASS,CARRIER,AIRLINE_ID,ORIGIN,DEST,DEPARTURES_PERFORMED\n2024,2,F,AC,1,YYZ,JFK,1',
        '2024-02-01',
        airlines,
        airports,
      ),
    /Invalid BTS segment table/,
  );
  for (const count of ['', '-1', '1.5', 'NaN']) {
    assert.throws(() => flights(valid, `2024,2,F,AC,1,YYZ,JFK,${count},0,100,80,694`), /Invalid BTS departures/);
    assert.throws(() => flights(valid, `2024,2,F,AC,1,YYZ,JFK,1,${count},100,80,694`), /Invalid BTS departures/);
    assert.throws(() => flights(valid, `2024,2,F,AC,1,YYZ,JFK,1,0,${count},80,694`), /Invalid BTS seats/);
    assert.throws(() => flights(valid, `2024,2,F,AC,1,YYZ,JFK,1,0,100,${count},694`), /Invalid BTS passengers/);
  }
  for (const badType of ['', '-1', '1000', 'A320', '694.5'])
    assert.throws(() => flights(valid, `2024,2,F,AC,1,YYZ,JFK,1,0,100,80,${badType}`), /Invalid BTS aircraft type/);
});

test('feedOf infers the month period and accepts expanded BTS tables with extra columns', () => {
  const expanded =
    'DEPARTURES_SCHEDULED,DEPARTURES_PERFORMED,SEATS,PASSENGERS,DISTANCE,RAMP_TO_RAMP,AIR_TIME,AIRLINE_ID,CARRIER,ORIGIN,DEST,AIRCRAFT_TYPE,YEAR,MONTH,CLASS\r\n' +
    '0.00,9.00,2826.00,2500.00,5670.00,0.00,0.00,20234,8R,ZRH,LAS,687,2026,9,F\r\n';
  assert.deepEqual(feedOf(expanded, airlines, airports), {
    source: 'us',
    start: '2026-09-01',
    end: '2026-09-30',
    flights: [
      {
        id: 'edelweiss-air',
        region: 'ch',
        from: 'ZRH',
        to: 'LAS',
        count: 9,
        passengers: 2500,
        seats: 2826,
        loadFactor: 0.8846,
        averageSeats: 314,
        averagePassengers: 277.8,
        aircraftMix: { '687': 9 },
      },
    ],
  });
});

test('archive validation accepts old counts and rejects inconsistent monthly statistics', async () => {
  const { checkFeed } = await import('../src/subjects/flights.ts');
  const { validation } = await import('../src/directory/validation.ts');
  const validate = (extra: object) => {
    const checks = validation();
    checkFeed(
      {
        source: 'us',
        start: '2026-09-01',
        end: '2026-09-30',
        flights: [{ id: 'eva-air', region: 'tw', from: 'LAX', to: 'TPE', count: 20, ...extra }],
      },
      'us',
      undefined,
      checks,
    );
    checks.finish();
  };
  validate({});
  validate({ passengers: 3000, seats: 4000, loadFactor: 0.75, aircraftMix: { '694': 20 } });
  for (const invalid of [
    { passengers: -1 },
    { seats: 0 },
    { seats: 100, passengers: 80, loadFactor: 0.7 },
    { averagePassengers: 2 },
    { aircraftMix: { '694': 21 } },
    { aircraftMix: { '000': 1 } },
  ])
    assert.throws(() => validate(invalid));
});
