import assert from 'node:assert/strict';
import test from 'node:test';
import { load, sample } from './sample.ts';

test('a station refers to its city and is found by its code', () => {
  const [station] = load(sample()).subjects.stations;
  assert.deepEqual([station.id, station.code, station.city], ['hk-adm', 'ADM', 'hk-hong-kong']);
});

for (const [name, change, message] of [
  ['an unknown city', { city: 'hk-kowloon' }, /no city is called hk-kowloon/],
  ['a code that is not the key', { code: 'CEN' }, /the key of a station with a code is its code/],
  ['a kind of its own', { type: 'ferry' }, /type is one of/],
  ['a position outside the world', { position: [22.2, 114.1] }, /position is/],
] as [string, object, RegExp][]) {
  test(`${name} is refused`, () => {
    const files = sample();
    Object.assign(files['stations/hk.json'].adm, change);
    assert.throws(() => load(files), message);
  });
}
