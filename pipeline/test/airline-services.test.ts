import assert from 'node:assert/strict';
import test from 'node:test';
import { data } from '../src/paths.ts';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { checkAirlineServices, loadAirlineServices } from '../src/subjects/airline-services.ts';

const brands = new Set(readdirSync(join(data, 'brands')).map((f) => f.replace(/\.json$/, '')));
const entries = loadAirlineServices(data, brands);
const eva = entries.find((r) => r.id === 'eva-air')!;
test('service links can be partial and a shared program retains one currency', () => {
  assert.equal(eva.loyalty?.id, 'infinity-mileagelands');
  assert.equal(eva.apps?.android, 'com.evaair.android');
  assert.ok(eva.links.checkIn);
  assert.ok(entries.some((r) => !r.links.checkIn && r.apps));
  const other = { ...eva, id: 'ana', loyalty: { ...eva.loyalty!, currency: 'Other' } };
  assert.throws(() => checkAirlineServices([eva, other], brands), /conflicts/);
});
test('a service needs a known airline and a safe destination', () => {
  for (const update of [
    { id: 'no-such-airline' },
    { checked: '2025-02-29' },
    { links: {}, apps: undefined, loyalty: undefined },
    { apps: {} },
    { apps: { ios: 'invalid' } },
    { apps: { android: 'bad-id' } },
    { sources: [] },
    { links: { unknown: 'https://example.org/' } },
    { links: { flightStatus: 'https://example.org/?token=value' } },
  ])
    assert.throws(() => checkAirlineServices([{ ...eva, ...update }], brands));
  assert.throws(() => checkAirlineServices([eva, eva], brands), /duplicate/);
});
