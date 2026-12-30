import assert from 'node:assert/strict';
import test from 'node:test';
import { load, sample } from './sample.ts';

const old = {
  kind: 'iata',
  code: 'HKG',
  id: null,
  name: 'Kai Tak',
  region: 'hk',
  end: '1998-07-05',
  checked: '2026-12-30',
  sources: ['https://example.com/'],
};
const current = {
  kind: 'iata',
  code: 'HKG',
  id: 'HKG',
  region: 'hk',
  start: '1998-07-06',
  checked: '2026-12-30',
  sources: ['https://example.com/'],
};
const read = (airports: unknown[]) => load({ ...sample(), 'code-history.json': { airports, airlines: [] } });
test('current lookup stays unique while a reused identifier has multiple dated holders', () => {
  const { assignments, subjects } = read([old, current]);
  assert.deepEqual(assignments.airports.codeConflicts, [{ kind: 'iata', code: 'HKG' }]);
  assert.deepEqual(
    subjects.airports.map((a) => a.iata),
    ['HKG'],
  );
  assert.deepEqual(assignments.airports.codeHistory, [old, current]);
  assert.deepEqual(
    read([{ ...current, code: 'ABC', start: undefined, end: '1998-07-05' }]).assignments.airports.codeConflicts,
    [],
  );
});
test('invalid code periods, holders, sources and overlapping airport dates are rejected', () => {
  for (const changed of [
    { start: '1998-07-04' },
    { start: '2026-02-29' },
    { start: '2026-12-31', end: '2026-12-30' },
    { id: 'AAA' },
    { code: 'XX' },
    { kind: 'icao' },
    { region: 'us' },
    { checked: '' },
    { sources: [] },
  ])
    assert.throws(() => read([old, { ...current, ...changed }]));
  assert.throws(() => read([{ ...old, name: undefined }]));
});
test('an airport has its own valid IANA zone', () => {
  const fixture = sample();
  const hkg = fixture['airports/hk.json'].HKG;
  assert.equal(load(fixture).subjects.airports[0].timezone, 'Asia/Hong_Kong');
  for (const timezone of [undefined, 'Asia/Nowhere', 'GMT+0800'])
    assert.throws(() => load({ ...fixture, 'airports/hk.json': { HKG: { ...hkg, timezone } } }), /time zone/);
});

test('same day handovers cannot silently select a present holder', async () => {
  const { permits } = await import('../src/subjects/code-history.ts');
  const rows = read([old, { ...current, start: old.end }]).assignments.airports.codeHistory;
  assert.equal(permits(rows, 'HKG', 'HKG', undefined, old.end, old.end), false);
  assert.equal(permits(rows, 'HKG', 'HKG', undefined, '1998-07-04', '1998-07-06'), false);
  assert.equal(permits(rows, 'HKG', 'HKG', undefined, '1998-07-06', '1998-07-07'), true);
});
