import assert from 'node:assert/strict';
import test from 'node:test';
import { load, sample } from './sample.ts';

test('a territory is published with its region', () => {
  const [hongKong] = load(sample()).subjects.territories;
  assert.deepEqual([hongKong.region, hongKong.currencies, hongKong.drives], ['hk', ['HKD'], 'left']);
});

for (const [name, change, message] of [
  ['numbers that leave a service out', { emergency: [{ number: '999', use: ['police'] }] }, /must reach every service/],
  ['a number with a country code', { emergency: [{ number: '+852999' }] }, /two to five digits/],
  ['an unknown service', { emergency: [{ number: '999', use: ['coast guard'] }] }, /use lists some of/],
  ['a currency by its sign', { currencies: ['$'] }, /ISO 4217/],
  ['an unknown plug', { plugs: ['Z'] }, /letters of IEC/],
  ['a voltage in text', { voltage: '220' }, /whole number of volts/],
] as [string, object, RegExp][]) {
  test(`${name} is refused`, () => {
    const files = sample();
    Object.assign(files['territories.json'].hk, change);
    assert.throws(() => load(files), message);
  });
}
