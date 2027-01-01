import assert from 'node:assert/strict';
import test from 'node:test';
import { observations } from '../src/refresh/sg-status.ts';
test('service advisories, station samples and maintenance expire independently of the timetable', () => {
  const updated = '2027-01-01T09:00:00+08:00';
  const now = Date.parse(updated);
  const sample = {
    updated,
    alerts: { value: { Message: [{ Content: 'Limited service' }], AffectedSegments: [{ Line: 'NSL' }] } },
    crowding: {
      value: [{ Station: 'NS22', StartTime: updated, EndTime: '2027-01-01T09:05:00+08:00', CrowdLevel: 'h' }],
    },
    lifts: { value: [{ StationCode: 'TE14', LiftDesc: 'Exit 7' }] },
  };
  const r = observations(sample, now);
  assert.equal(r.alerts[0].lines[0], 'NSL');
  assert.equal(r.lifts[0].station, 'TE14');
  assert.equal(r.crowds[0].level, 'high');
  assert.deepEqual(observations(sample, now + 301000).crowds, []);
  for (const v of [now + 610000, now - 100]) assert.throws(() => observations(sample, v));
  assert.throws(() => observations({ ...sample, lifts: { value: { Link: 'unresolved' } } }, now));
});
