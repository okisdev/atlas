import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker/index.ts';
import { jpStatusBoard, jpTrainBoard } from '../src/jp-board.ts';

const now = Date.parse('2027-01-02T17:37:00+09:00');
const updatedIso = '2027-01-02T17:36:00+09:00';
const validIso = '2027-01-02T17:41:00+09:00';

const statusPayload = [
  {
    'dc:date': updatedIso,
    'dct:valid': validIso,
    'odpt:railway': 'odpt.Railway:Toei.Asakusa',
    'odpt:timeOfOrigin': '2027-01-02T00:00:00+09:00',
    'odpt:trainInformationText': { ja: '現在、１５分以上の遅延はありません。' },
  },
  {
    'dc:date': updatedIso,
    'dct:valid': validIso,
    'odpt:railway': 'odpt.Railway:Toei.Oedo',
    'odpt:trainInformationStatus': { ja: '遅延', en: 'Delayed' },
    'odpt:trainInformationText': { ja: '人身事故の影響で遅延しています。', en: 'Delays due to an incident.' },
  },
];

const trainPayload = [
  {
    'dc:date': updatedIso,
    'dct:valid': validIso,
    'odpt:railway': 'odpt.Railway:Toei.Asakusa',
    'odpt:trainNumber': '1754K',
    'odpt:trainType': 'odpt.TrainType:Toei.RapidLimitedExpress',
    'odpt:trainOwner': 'odpt.Operator:Keisei',
    'odpt:railDirection': 'odpt.RailDirection:Southbound',
    'odpt:fromStation': 'odpt.Station:Toei.Asakusa.Daimon',
    'odpt:toStation': null,
    'odpt:originStation': ['odpt.Station:Keisei.Main.KeiseiTakasago'],
    'odpt:destinationStation': ['odpt.Station:Keikyu.Airport.HanedaAirportTerminal1and2'],
    'odpt:delay': 120,
  },
  {
    'dc:date': updatedIso,
    'dct:valid': validIso,
    'odpt:railway': 'odpt.Railway:Toei.Asakusa',
    'odpt:trainNumber': '1701T',
    'odpt:trainType': 'odpt.TrainType:Toei.Local',
    'odpt:trainOwner': 'odpt.Operator:Toei',
    'odpt:railDirection': 'odpt.RailDirection:Northbound',
    'odpt:fromStation': 'odpt.Station:Toei.Asakusa.Shimbashi',
    'odpt:toStation': 'odpt.Station:Toei.Asakusa.HigashiGinza',
    'odpt:originStation': ['odpt.Station:Toei.Asakusa.NishiMagome'],
    'odpt:destinationStation': ['odpt.Station:Toei.Asakusa.Oshiage'],
    'odpt:delay': 0,
  },
];

test('Japan ODPT live status distinguishes normal service from delays and rejects expired feeds', () => {
  const board = jpStatusBoard(statusPayload, now);
  assert.equal(board.lines.length, 2);
  assert.equal(board.lines[0].line, 'Asakusa');
  assert.equal(board.lines[0].normal, true);
  assert.equal(board.lines[1].line, 'Oedo');
  assert.equal(board.lines[1].normal, false);
  assert.equal(board.lines[1].statusJa, '遅延');
  assert.equal(board.lines[1].textEn, 'Delays due to an incident.');

  // Expired dct:valid must fail cleanly instead of serving stale state.
  assert.throws(() => jpStatusBoard(statusPayload, Date.parse('2027-01-02T17:45:00+09:00')));
  assert.throws(() => jpStatusBoard([], now));
});

test('Japan ODPT live train positions normalize through-running stations and handle empty automated lines', () => {
  const board = jpTrainBoard('Asakusa', trainPayload, now);
  assert.equal(board.line, 'Asakusa');
  assert.equal(board.trains.length, 2);

  const northbound = board.trains.find((t) => t.number === '1701T');
  assert.equal(northbound.from, 'Asakusa.Shimbashi');
  assert.equal(northbound.to, 'Asakusa.HigashiGinza');
  assert.equal(northbound.owner, 'Toei');

  const southbound = board.trains.find((t) => t.number === '1754K');
  assert.equal(southbound.from, 'Asakusa.Daimon');
  assert.equal(southbound.to, undefined);
  assert.equal(southbound.owner, 'Keisei');
  assert.equal(southbound.type, 'RapidLimitedExpress');
  assert.equal(southbound.origin, 'ext:Keisei.Main.KeiseiTakasago');
  assert.equal(southbound.destination, 'ext:Keikyu.Airport.HanedaAirportTerminal1and2');
  assert.equal(southbound.delay, 120);

  // Overnight or automated lines returning an empty array are valid.
  const empty = jpTrainBoard('NipporiToneri', [], now);
  assert.deepEqual(empty.trains, []);

  // Non-empty payload where every train has expired must throw.
  assert.throws(() => jpTrainBoard('Asakusa', trainPayload, Date.parse('2027-01-02T17:45:00+09:00')));
});

test('Worker exposes only allowlisted Toei ODPT live endpoints and returns 503 no-store on failure', async (t) => {
  const ask = (path, method = 'GET') => worker.fetch(new Request('https://atlas.harisfox.com' + path, { method }), {});
  const calls = [];
  t.mock.method(Date, 'now', () => now);
  t.mock.method(globalThis, 'fetch', async (request) => {
    calls.push(request.url);
    if (request.url.includes('TrainInformation')) return Response.json(statusPayload);
    if (request.url.includes('Toei.Asakusa')) return Response.json(trainPayload);
    return new Response(null, { status: 500 });
  });

  // Unknown or non-open lines must 404 without making an upstream call.
  assert.equal((await ask('/transit/jp/trains/Yamanote')).status, 404);
  assert.equal((await ask('/transit/jp/trains/Ginza')).status, 404);
  assert.equal(calls.length, 0);

  // HEAD responds without upstream request.
  const head = await ask('/transit/jp/status', 'HEAD');
  assert.equal(head.status, 200);
  assert.equal(calls.length, 0);

  // Valid status and train endpoints return parsed JSON with proper Cache-Control.
  const statusRes = await ask('/transit/jp/status');
  assert.equal(statusRes.status, 200);
  assert.equal(statusRes.headers.get('cache-control'), 'public, max-age=30');
  assert.equal((await statusRes.json()).lines.length, 2);

  const trainsRes = await ask('/transit/jp/trains/Asakusa');
  assert.equal(trainsRes.status, 200);
  assert.equal(trainsRes.headers.get('cache-control'), 'public, max-age=15');
  assert.equal((await trainsRes.json()).trains.length, 2);

  // Upstream failure returns 503 with no-store.
  const failRes = await ask('/transit/jp/trains/Mita');
  assert.equal(failRes.status, 503);
  assert.equal(failRes.headers.get('cache-control'), 'no-store');

  assert.deepEqual(calls, [
    'https://api-public.odpt.org/api/v4/odpt:TrainInformation?odpt:operator=odpt.Operator:Toei',
    'https://api-public.odpt.org/api/v4/odpt:Train?odpt:railway=odpt.Railway:Toei.Asakusa',
    'https://api-public.odpt.org/api/v4/odpt:Train?odpt:railway=odpt.Railway:Toei.Mita',
  ]);
});
