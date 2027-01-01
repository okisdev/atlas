import assert from 'node:assert/strict';
import test from 'node:test';
import { candidate, checkCoverage } from '../src/refresh/rail-release.ts';
import { railFeeds } from '../src/publish/rail.ts';

const january = railFeeds().find((f) => f.version === '2027-01-01')!;
const info = {
  tag_name: january.tag,
  assets: [{ name: 'output_gtfs.zip', size: 1498446, digest: 'sha256:' + january.digest }],
};
test('the refresh rejects rollback, replaced archives, missing digests, future and invalid dates', () => {
  const today = '2027-01-02';
  assert.equal(candidate(info, january, today), undefined);
  for (const tag of [
    'gtfs-20261230-000000',
    'gtfs-20270103-000000',
    'gtfs-20270230-000000',
    'yesterday',
    'gtfs-20270101-090000',
  ])
    assert.throws(() => candidate({ ...info, tag_name: tag }, january, today));
  const next = { ...info, tag_name: 'gtfs-20270102-090000' };
  assert.equal(candidate(next, january, today)?.version, today);
  assert.throws(() => candidate({ ...next, assets: [] }, january, today));
  for (const change of [{ size: 12 }, { size: 500000000 }, { digest: 'bad' }])
    assert.throws(() => candidate({ ...next, assets: [{ ...info.assets[0], ...change }] }, january, today));
  assert.throws(() =>
    candidate({ ...info, assets: [{ ...info.assets[0], digest: 'sha256:' + 'a'.repeat(64) }] }, january, today),
  );
});
test('healthy files with missing stops, service days or mass cancellations do not replace the live calendar', () => {
  checkCoverage(january, january);
  for (const change of [
    { stops: january.stops.slice(0, 300) },
    { trips: january.trips.slice(0, 800) },
    { days: Object.fromEntries(Object.keys(january.days).map((key) => [key, []])) },
  ])
    assert.throws(() => checkCoverage({ ...january, ...change }, january));
});
