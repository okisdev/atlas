import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { data } from '../src/paths.ts';
import { checkFacilities, type Facility } from '../src/subjects/facilities.ts';

const rows: Facility[] = JSON.parse(readFileSync(join(data, 'travel/facilities.json'), 'utf8'));
const directory = join(data, 'airports');
const airports = new Set(
  readdirSync(directory)
    .filter((file) => file.endsWith('.json'))
    .flatMap((file) => Object.keys(JSON.parse(readFileSync(join(directory, file), 'utf8')))),
);
const lounge = rows.find((row) => row.kind === 'lounge')!;

test('each hub has a lounge with entry conditions and every facility belongs to a listed airport', () => {
  checkFacilities(rows, airports);
  for (const airport of ['HKG', 'ICN', 'KIX', 'NRT', 'SIN', 'TPE'])
    assert.ok(
      rows.some((row) => row.airport === airport && row.kind === 'lounge' && row.eligibility),
      airport,
    );
  assert.deepEqual(
    new Set(rows.map((row) => row.kind)),
    new Set([
      'lounge',
      'transit-hotel',
      'rest-pod',
      'shower',
      'left-luggage',
      'atm',
      'foreign-exchange',
      'wifi',
      'car-hire',
    ]),
  );
});

test('a transfer passenger can distinguish the transit hotel from the public capsule hotel in each Incheon terminal', () => {
  for (const terminal of ['T1', 'T2']) {
    const here = rows.filter((row) => row.airport === 'ICN' && row.terminal === terminal);
    assert.ok(here.some((row) => row.kind === 'transit-hotel' && row.side === 'airside'));
    assert.ok(here.some((row) => row.kind === 'rest-pod' && row.side === 'landside'));
  }
});

test('a facility needs a distinct ID, three names, a known airport and a valid location', () => {
  assert.throws(() => checkFacilities([], airports), /array/);
  assert.throws(() => checkFacilities([lounge, lounge], airports), /duplicate/);
  assert.throws(() => checkFacilities([lounge], new Set()), /airport/);
  for (const [field, value] of Object.entries({
    id: 'bad id',
    name: '贵宾室',
    zh: '',
    zhHant: 'two\nlines',
    airport: 'hkg',
    terminal: ' ',
    level: 4,
    nearGate: '',
    kind: 'unknown',
    side: 'outside',
    checked: '2026-02-29',
    other: 'unexpected',
  }))
    assert.throws(() => checkFacilities([{ ...lounge, [field]: value }], airports), new RegExp(field, 'i'));
});

test('a lounge must cite its eligibility page, and a facility without entry conditions needs no such link', () => {
  for (const eligibility of [undefined, '', 'https://example.com/other'])
    assert.throws(() => checkFacilities([{ ...lounge, eligibility }], airports), /eligibility/);
  const wifi = rows.find((row) => row.kind === 'wifi')!;
  checkFacilities([{ ...wifi, eligibility: undefined }], airports);
  assert.throws(
    () => checkFacilities([{ ...wifi, eligibility: 'https://example.com/other' }], airports),
    /eligibility/,
  );
});

test('sources are distinct public HTTPS URLs without credentials or IATA domains', () => {
  const source = lounge.sources[0];
  const invalid = [
    'http://example.com/lounge',
    'https://user@example.com/lounge',
    'https://iata.org/',
    'https://www.IATA.org./lounge',
    'https://example.com/bad link',
  ];
  for (const sources of [[], [source, source], ...invalid.map((url) => [source, url])])
    assert.throws(() => checkFacilities([{ ...lounge, sources }], airports), /sources/);
});
