import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker/index.ts';
import { trainBoard, railNotices } from '../src/hk-board.ts';

const stamp = '2027-01-02 09:12:34',
  now = Date.parse('2027-01-02T09:12:34+08:00');
const input = {
  status: 1,
  sys_time: stamp,
  curr_time: stamp,
  data: {
    'EAL-EXC': {
      UP: [
        { time: stamp, plat: '1', dest: 'LOW', route: 'RAC', timeType: 'D' },
        { time: stamp, plat: '1', dest: 'LMC' },
      ],
    },
  },
};
test('MTR predictions retain forks, racecourse and service timestamps', () => {
  const b = trainBoard('EAL-EXC', input, now);
  assert.deepEqual(
    b.rows.map((r) => r.destination),
    ['LOW', 'LMC'],
  );
  assert.equal(b.rows[0].via, 'RAC');
  assert.equal(b.rows[0].time, now);
  assert.equal(b.rows[0].departure, true);
  assert.throws(() => trainBoard('EAL-EXC', input, now + 46000));
  assert.throws(() => trainBoard('EAL-ADM', input, now));
  assert.ok(trainBoard('EAL-RAC', { status: 0, timestamp: stamp, error: { errorCode: 'NT-204' } }, now).unknown);
});
test('Light Rail special services, departure wording and unknown platform states', () => {
  const sample = {
    status: 1,
    system_time: stamp,
    platform_list: [
      {
        platform_id: 3,
        route_list: [
          {
            dest_en: 'Siu Hong',
            time_en: 'departing',
            arrival_departure: 'D',
            route_no: '751',
            special: 1,
            additionalInfo1: '751P*',
            train_length: 2,
          },
        ],
      },
    ],
  };
  const r = trainBoard('LR-600', sample, now).rows[0];
  assert.equal(r.line, '751P*');
  assert.equal(r.length, 2);
  assert.equal(r.time, undefined);
  assert.ok(r.departure);
  assert.ok(trainBoard('LR-600', { ...sample, status: 2 }, now).unknown);
});
test('current rail notices exclude road incidents and expire', () => {
  const xml =
    '<list><message><ANNOUNCEMENT_DATE>' +
    stamp +
    '</ANNOUNCEMENT_DATE><CONTENT_EN>MTR service change</CONTENT_EN></message></list>';
  assert.equal(railNotices(xml, now).length, 1);
  assert.equal(railNotices(xml, now + 86401000).length, 0);
  assert.equal(railNotices(xml.replace('MTR', 'Road'), now).length, 0);
});
test('only known Hong Kong station and line pairs make a public request', async (t) => {
  const ask = (code) => worker.fetch(new Request('https://atlas.harisfox.com/transit/hk/arrivals/' + code), {});
  const calls = [];
  t.mock.method(Date, 'now', () => now);
  t.mock.method(globalThis, 'fetch', async (request) => {
    calls.push(request.url);
    return Response.json(input);
  });
  assert.equal((await ask('AEL-EXC')).status, 404);
  assert.equal((await ask('EAL-EXH')).status, 404);
  const r = await ask('EAL-EXC');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'public, max-age=10');
  assert.deepEqual(calls, ['https://rt.data.gov.hk/v1/transport/mtr/getSchedule.php?line=EAL&sta=EXC']);
});
