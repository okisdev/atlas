import assert from 'node:assert/strict';
import test from 'node:test';
import { readRows } from '../src/refresh/airlines.ts';

const table = (...rows) =>
  `<table>${rows.map((cells) => `<tr>${cells.map((cell) => `<td class="x">${cell}</td>`).join('\n')}</tr>`).join('')}</table>`;

test('rows with too few cells are left out', () => {
  assert.deepEqual(
    readRows(table(['AAA'], ['CPA', 'CATHAY <b>PACIFIC</b>&nbsp;AIRWAYS &amp; SONS', 'CHINA', 'CATHAY']), 3),
    [['CPA', 'CATHAY PACIFIC AIRWAYS & SONS', 'CHINA', 'CATHAY']],
  );
});
