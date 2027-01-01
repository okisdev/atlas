import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import type { AircraftCatalog, Brand } from '../src/formats.ts';
import { data } from '../src/paths.ts';
import { checkFleets, type Fleet } from '../src/subjects/fleets.ts';

const rows: Fleet[] = JSON.parse(readFileSync(join(data, 'travel/fleets.json'), 'utf8'));
const catalog: AircraftCatalog = JSON.parse(readFileSync(join(data, 'aircraft-types.json'), 'utf8'));
const types = new Set(catalog.aircraftTypes.map(({ id }) => id));
const brands = new Set(readdirSync(join(data, 'brands')).map((file) => file.replace(/\.json$/, '')));

function find(airline: string, type: string) {
  const row = rows.find((r) => r.airline === airline && r.aircraftType === type);
  assert.ok(row, `${airline} ${type}`);
  return row;
}

test('each fleet identifies an Atlas airline brand and aircraft type', () => {
  checkFleets(rows, brands, types);
  for (const { airline, versions } of rows) {
    const brand: Brand = JSON.parse(readFileSync(join(data, 'brands', airline + '.json'), 'utf8'));
    assert.equal(brand.type, 'airline', airline);
    for (const { seatMap } of versions) {
      const { hostname } = new URL(seatMap);
      assert.ok(
        brand.domains?.some((domain) => hostname === domain || hostname.endsWith('.' + domain)),
        seatMap,
      );
    }
  }
});

test('EVA A330 cabins differ in published pitch despite identical capacities', () => {
  const { versions } = find('eva-air', 'airbus-a330-300');
  assert.equal(versions.length, 2);
  for (const name of ['Premium Laurel', 'New Premium Laurel']) {
    const version = versions.find((v) => v.name === name);
    assert.ok(version);
    assert.equal(version.seats, 309);
    const [business, economy] = version.cabins;
    assert.equal(business.name, name);
    assert.equal(business.pitchInches, name === 'Premium Laurel' ? 62 : 60);
    assert.equal(business.lieFlat, undefined);
    assert.deepEqual([business.class, business.seats, business.layout], ['business', 30, '2-2-2']);
    assert.deepEqual([economy.class, economy.seats, economy.layout], ['economy', 279, '2-4-2']);
    assert.deepEqual(economy.pitchInches, [31, 32]);
  }
});

test('fleet totals count aircraft once across versions and distinguish undisclosed orders from zero', () => {
  const cx = find('cathay-pacific', 'airbus-a321neo');
  assert.deepEqual(
    cx.versions.map((v) => v.seats),
    [195, 202],
  );
  assert.equal(cx.fleet?.asOf, '2026-06-30');
  assert.equal(cx.fleet?.total, 16);
  assert.equal(cx.fleet?.onOrder, 8);
  assert.equal(find('air-new-zealand', 'atr-72-600').fleet?.onOrder, 0);
  assert.equal(find('air-new-zealand', 'boeing-777-300er').fleet?.onOrder, undefined);
  assert.equal(find('air-new-zealand', 'boeing-787-9').fleet, undefined);
});

test('one class can contain multiple seat products and bed length stays separate from pitch', () => {
  const mixed = find('cathay-pacific', 'airbus-a330-300').versions.find((v) => v.name === '33A');
  assert.ok(mixed);
  const business = mixed.cabins.filter((c) => c.class === 'business');
  assert.deepEqual(
    business.map(({ seats, lieFlat }) => [seats, lieFlat]),
    [
      [8, true],
      [42, false],
    ],
  );
  const [flat] = find('china-airlines', 'airbus-a321neo').versions[0].cabins;
  assert.equal(flat.pitchInches, 61);
  assert.equal(flat.bedLengthInches, 78);
});

const example = find('finnair', 'airbus-a350-900');
const [version] = example.versions;
const [cabin] = version.cabins;
const check = (input: unknown) => checkFleets(input as Fleet[], brands, types);

test('invalid rows and duplicate records cannot reach publication', () => {
  assert.throws(() => check({}), /nonempty array/);
  assert.throws(() => check([]), /nonempty array/);
  assert.throws(() => check([null]), /must be an object/);
  assert.throws(() => check([example, example]), /duplicate id/);
  assert.throws(() => check([example, { ...example, id: 'other' }]), /duplicate fleet/);
});

for (const [label, change, error] of [
  ['malformed id', { id: 'A350' }, /invalid id/],
  ['unknown brand', { airline: 'missing' }, /unknown airline/],
  ['unknown aircraft type', { aircraftType: 'missing' }, /unknown aircraft type/],
  ['empty sources', { sources: [] }, /https sources/],
  ['duplicate sources', { sources: [example.sources[0], example.sources[0]] }, /https sources/],
  ['insecure sources', { sources: ['http://example.org/'] }, /https sources/],
  ['invalid check date', { checked: '2026-02-29' }, /checked date/],
  ['snapshot after verification', { fleet: { ...example.fleet, asOf: '2027-01-01' } }, /fleet date/],
  ['negative aircraft count', { fleet: { ...example.fleet, total: -1 } }, /fleet total/],
  ['fractional order', { fleet: { ...example.fleet, onOrder: 1.5 } }, /invalid onOrder/],
  ['negative order', { fleet: { ...example.fleet, onOrder: -1 } }, /invalid onOrder/],
  ['missing versions', { versions: [] }, /needs versions/],
  ['duplicate versions', { versions: [version, version] }, /distinct version name/],
  ['relative seat map', { versions: [{ ...version, seatMap: 'relative' }] }, /seat map/],
  ['missing cabins', { versions: [{ ...version, cabins: [] }] }, /needs cabins/],
  ['duplicate cabins', { versions: [{ ...version, cabins: [cabin, cabin] }] }, /duplicate cabin/],
  ['inconsistent seats', { versions: [{ ...version, seats: version.seats + 1 }] }, /version total/],
] as const) {
  test(`fleet rejects ${label}`, () => {
    assert.throws(() => check([{ ...example, ...change }]), error);
  });
}

for (const [change, error] of [
  [{ class: 'suite' }, /invalid class/],
  [{ seats: 0 }, /seat count/],
  [{ seats: 1.5 }, /seat count/],
  [{ layout: '20' }, /layout/],
  [{ layout: '1-0-1' }, /layout/],
  [{ pitchInches: [32, 31] }, /pitch/],
  [{ pitchInches: [31] }, /pitch/],
  [{ widthInches: -1 }, /width/],
  [{ lieFlat: 'yes' }, /lieFlat/],
  [{ lieFlat: false, bedLengthInches: 78 }, /bed length/],
  [{ amenities: ['USB', 'USB'] }, /amenities/],
  [{ amenities: [' '] }, /amenities/],
  [{ width: 20 }, /unknown key width/],
] as const) {
  test(`cabin rejects ${JSON.stringify(change)}`, () => {
    const cabins = [{ ...cabin, ...change }, ...version.cabins.slice(1)];
    assert.throws(() => check([{ ...example, versions: [{ ...version, cabins }] }]), error);
  });
}
