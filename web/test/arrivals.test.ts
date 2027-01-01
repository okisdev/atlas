import assert from 'node:assert/strict';
import test from 'node:test';
import { arrivalBoard } from '../src/arrivals.ts';
const now = Date.parse('2027-01-02T08:15:00+08:00');
const next = {
  time: '2027-01-02T08:18:00+08:00',
  monitored: 1,
  lng: 103.835,
  lat: 1.304,
  visit_number: 2,
  destination_code: '44009',
  load: 'SEA',
};
test('only monitored arrivals can put a bus on the map and each visit keeps its identity', () => {
  const { rows } = arrivalBoard(
    '09023',
    {
      services: [
        {
          no: '190',
          next,
          next2: { ...next, monitored: 0, visit_number: 1 },
          subsequent: next,
          next3: { ...next, lat: 0 },
        },
      ],
    },
    now,
  );
  assert.equal(rows.length, 3);
  assert.equal(rows[0].visit, 2);
  assert.deepEqual(rows[0].position, [103.835, 1.304]);
  assert.equal(rows[1].monitored, false);
  assert.equal(rows[1].position, undefined);
  assert.equal(rows[2].position, undefined);
});
test('no buses due is distinct from invalid or expired data', () => {
  assert.deepEqual(arrivalBoard('09023', { services: [] }, now).rows, []);
  for (const invalid of [null, {}, { services: [{ no: '190', next }] }])
    assert.throws(() => arrivalBoard('09023', invalid, now + 3600000));
});
