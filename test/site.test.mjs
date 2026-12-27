import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { partsOf } from '../site/regions.mjs';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));

test('every description of a brand has its English for the site', () => {
  const trades = read('../site/trades.json');
  const used = new Set(Object.values(read('../source/merchants.json').brands).flatMap(({ about }) => (about ? [partsOf(about).trade] : [])));
  assert.deepEqual([...used].filter((trade) => !trades[trade]), []);
  assert.deepEqual(Object.keys(trades).filter((trade) => !used.has(trade)), []);
});
