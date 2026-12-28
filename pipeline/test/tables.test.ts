import assert from 'node:assert/strict';
import test from 'node:test';
import { readTable } from '../src/networks/snapshot.ts';
import { networkFiles } from '../src/networks/tables.ts';

test('a carrier joins its AS numbers in every territory and unknown codes have no file', () => {
  const countries = readTable('10.0.0.0,10.0.0.255,HK\n10.0.1.0,10.0.1.255,HK\n10.0.2.0,10.0.2.255,AN');
  const networks = readTable(
    '10.0.0.0,10.0.0.127,64500,"Example, Inc."\n10.0.0.128,10.0.0.255,64501,Example\n10.0.1.0,10.0.1.255,64502,Other',
  );
  const carriers = [
    { id: 'example', asns: [64500] },
    { id: 'example', asns: [64501] },
    { id: 'silent', asns: [64999] },
  ];
  assert.deepEqual(Object.fromEntries(networkFiles(countries, networks, carriers, (code) => code === 'hk')), {
    'countries/hk.txt': '10.0.0.0/23\n',
    'carriers/example.txt': '10.0.0.0/24\n',
  });
});
