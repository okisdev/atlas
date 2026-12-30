import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { validation } from '../src/directory/validation.ts';
import { data } from '../src/paths.ts';
import { loadAircraftTypes } from '../src/subjects/aircraft-types.ts';

function read(directory: string) {
  const checks = validation();
  const catalog = loadAircraftTypes(directory, checks);
  checks.finish();
  return catalog;
}

test('flight plans and tickets identify the same aircraft type', () => {
  const { notice, aircraftTypes } = read(data);
  assert.match(notice, /Wikipedia contributors/);
  assert.match(notice, /creativecommons\.org\/licenses\/by-sa\/4\.0\//);
  const byId = new Map(aircraftTypes.map((entry) => [entry.id, entry]));
  for (const [id, icao, iata] of [
    ['airbus-a220-300', 'BCS3', '223'],
    ['airbus-a320neo', 'A20N', '32N'],
    ['airbus-a321neo', 'A21N', '32Q'],
    ['airbus-a330-900neo', 'A339', '339'],
    ['airbus-a350-1000', 'A35K', '351'],
    ['boeing-737-800', 'B738', '73H'],
    ['boeing-737-max-8', 'B38M', '7M8'],
    ['boeing-747-8', 'B748', '74N'],
    ['boeing-777-200lr', 'B77L', '77X'],
    ['boeing-777-300er', 'B77W', '77W'],
    ['boeing-787-10', 'B78X', '781'],
    ['bombardier-crj1000', 'CRJX', 'CRK'],
    ['comac-c909', 'AJ27', 'C27'],
    ['comac-c919', 'C919', '919'],
    ['concorde', 'CONC', 'SSC'],
    ['de-havilland-canada-dash-8-400', 'DH8D', 'DH4'],
    ['embraer-e195-e2', 'E295', '295'],
    ['sikorsky-s-76', 'S76', 'S76'],
  ]) {
    const entry = byId.get(id);
    assert.equal(entry?.icao, icao, id);
    assert.ok(entry?.iata?.includes(iata), id);
  }
  assert.deepEqual(byId.get('airbus-a320')?.iata, ['320', '32A']);
  assert.equal(aircraftTypes.find((entry) => entry.iata?.includes('32S'))?.id, 'airbus-a320-family');
  assert.equal(byId.get('airbus-a320-family')?.icao, undefined);
  assert.equal(aircraftTypes.find((entry) => entry.iata?.includes('AT7'))?.id, 'atr-72-family');
  assert.equal(byId.get('atr-72-600')?.icao, 'AT76');
});

const aircraft = {
  id: 'airbus-a320',
  name: 'Airbus A320',
  manufacturer: 'Airbus',
  icao: 'A320',
  iata: ['320', '32A'],
  sources: ['https://example.org/'],
  checked: '2026-12-30',
};

function load(aircraftTypes: unknown, extra = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'atlas-aircraft-'));
  try {
    const catalog = { notice: 'Source notice', aircraftTypes, ...extra };
    writeFileSync(join(directory, 'aircraft-types.json'), JSON.stringify(catalog));
    return read(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test('an equipment code and a flight plan designator have separate namespaces', () => {
  const entries = [
    { ...aircraft, id: 'first', icao: 'ABC', iata: undefined },
    { ...aircraft, id: 'second', icao: undefined, iata: ['ABC'] },
  ];
  assert.equal(load(entries).aircraftTypes.length, 2);
  assert.throws(() => load([{ ...aircraft, icao: undefined, iata: undefined }]), /needs an ICAO or IATA code/);
  assert.throws(() => load([aircraft, { ...entries[0], id: aircraft.id }]), /duplicate id/);
  assert.throws(() => load([aircraft, { ...entries[0], icao: 'A320' }]), /ICAO A320 already belongs to/);
  assert.throws(() => load([aircraft, { ...entries[1], iata: ['32A'] }]), /IATA 32A already belongs to/);
});

test('catalogs require attribution and a nonempty list of aircraft', () => {
  assert.throws(() => load([aircraft], { notice: ' ' }), /needs a notice/);
  assert.throws(() => load([aircraft], { other: true }), /unknown key other/);
  assert.throws(() => load([]), /needs aircraft types/);
  assert.throws(() => load({}), /needs aircraft types/);
  assert.throws(() => load([null]), /must be an object/);
});

for (const [change, error] of [
  [{ id: 'A320' }, /invalid id/],
  [{ name: '' }, /name and manufacturer/],
  [{ manufacturer: null }, /name and manufacturer/],
  [{ icao: 'a320' }, /invalid ICAO/],
  [{ icao: 'A320N' }, /invalid ICAO/],
  [{ icao: 320 }, /invalid ICAO/],
  [{ iata: ['32'] }, /IATA codes/],
  [{ iata: [320] }, /IATA codes/],
  [{ iata: [] }, /IATA codes/],
  [{ iata: ['32A', '32A'] }, /IATA codes/],
  [{ sources: [] }, /https sources/],
  [{ sources: ['http://example.org/'] }, /https sources/],
  [{ checked: '2026-02-29' }, /date/],
  [{ code: 'A320' }, /unknown key code/],
] as const) {
  test(`aircraft types reject ${JSON.stringify(change)}`, () => {
    assert.throws(() => load([{ ...aircraft, ...change }]), error);
  });
}
