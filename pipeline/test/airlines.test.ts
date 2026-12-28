import assert from 'node:assert/strict';
import test from 'node:test';
import { holdersOf, readRows } from '../src/refresh/airlines.ts';

const table = (...rows) =>
  `<table>${rows.map((cells) => `<tr>${cells.map((cell) => `<td class="x">${cell}</td>`).join('\n')}</tr>`).join('')}</table>`;

test('a code leads to its holders and not to names that contain it', () => {
  const page = table(
    ['Company name', 'Country / Territory', '2-letter code'],
    ['Example &amp; Sons', 'Hong Kong (SAR), China', 'CX'],
    ['Shared <b>Air</b>', 'Malta', 'CX*'],
    ['CX Travel', 'France', '1X'],
  );
  assert.deepEqual(holdersOf(page, 'CX'), [
    { name: 'Example & Sons', country: 'Hong Kong (SAR), China' },
    { name: 'Shared Air', country: 'Malta' },
  ]);
  assert.deepEqual(holdersOf(page, 'ZZ'), []);
});

test('rows with too few cells are left out', () => {
  assert.deepEqual(readRows(table(['AAA'], ['CPA', 'CATHAY PACIFIC&nbsp;AIRWAYS', 'CHINA', 'CATHAY']), 3), [
    ['CPA', 'CATHAY PACIFIC AIRWAYS', 'CHINA', 'CATHAY'],
  ]);
});
