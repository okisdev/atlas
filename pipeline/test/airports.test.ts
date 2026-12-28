import assert from 'node:assert/strict';
import test from 'node:test';
import type { Airport } from '../src/formats.ts';
import { compare, readTable } from '../src/refresh/airports.ts';

const row = (rest = {}) => ({
  type: 'large_airport',
  name: 'Example Airport',
  latitude_deg: '22.3',
  longitude_deg: '113.9',
  iso_country: 'HK',
  scheduled_service: 'yes',
  icao_code: 'VHHH',
  iata_code: 'HKG',
  ...rest,
});
const airport = {
  iata: 'HKG',
  icao: 'VHHH',
  region: 'hk',
  name: 'Example Airport',
  position: [113.9, 22.3],
} satisfies Partial<Airport>;

test('a quoted cell keeps its commas, quotes and line breaks', () => {
  assert.deepEqual(readTable('a,b,c\n1,"x, ""y""\nz",\r\n2,,"3"\n'), [
    { a: '1', b: 'x, "y"\nz', c: '' },
    { a: '2', b: '', c: '3' },
  ]);
});

test('an unchanged airport is left out of the review', () => {
  assert.deepEqual(compare([airport], [row()]), { gone: [], moved: [], missing: [] });
});

test('a review finds airports that closed, changed or are new', () => {
  const { gone, moved, missing } = compare(
    [airport, { ...airport, iata: 'AAA', icao: 'VAAA' }, { ...airport, iata: 'BBB', icao: undefined }],
    [
      row({ latitude_deg: '22.9' }),
      row({ iata_code: 'AAA', icao_code: 'VAAB', type: 'closed' }),
      row({ iata_code: 'CCC', icao_code: 'VCCC' }),
      row({ iata_code: 'DDD', icao_code: '', scheduled_service: 'no' }),
    ],
  );
  assert.deepEqual(
    gone.map(({ iata, now }) => [iata, now]),
    [
      ['AAA', 'Example Airport, closed'],
      ['BBB', null],
    ],
  );
  assert.deepEqual(
    moved.map(({ iata, icao, position }) => [iata, icao, position]),
    [
      [
        'HKG',
        undefined,
        [
          [113.9, 22.3],
          [113.9, 22.9],
        ],
      ],
      ['AAA', ['VAAA', 'VAAB'], undefined],
    ],
  );
  assert.deepEqual(
    missing.map(({ iata }) => iata),
    ['CCC'],
  );
});

test('an airport whose IATA code changed is found by its ICAO code', () => {
  assert.deepEqual(compare([{ ...airport, iata: 'ZZZ' }], [row()]), { gone: [], moved: [], missing: [] });
});
