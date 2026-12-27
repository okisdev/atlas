import assert from 'node:assert/strict';
import test from 'node:test';
import { checkShrink, publishers, rangesOf } from '../scripts/networks.mjs';
import { countAddresses, formatAddress, mergeRanges, parseAddress, parseNetwork, subtractRanges, toNetworks } from '../src/networks.mjs';

const networks = (...values) => rangesOf(values, 'test');

test('addresses of both families survive a round trip', () => {
  for (const address of ['0.0.0.0', '203.0.113.7', '255.255.255.255', '::', '::1', '2001:db8::1', '2001:db8:0:1:1:1:1:1', 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff']) {
    const { family, value } = parseAddress(address);
    assert.equal(formatAddress(family, value), address);
  }
  for (const text of ['', '1.2.3', '1.2.3.256', 'fe80::1%en0', '::ffff:1.2.3.4', 'example.org']) assert.equal(parseAddress(text), undefined, text);
});

test('a network must be canonical', () => {
  assert.deepEqual(parseNetwork('10.0.0.0/8'), { family: 4, first: 10n << 24n, last: (11n << 24n) - 1n });
  for (const text of ['10.0.0.1/8', '10.0.0.0', '10.0.0.0/33', '10.0.0.0/08', '2001:DB8::/32', '2001:db8:0::/32', '::/129', undefined]) assert.equal(parseNetwork(text), undefined, text);
});

test('ranges merge into the fewest networks and keep the families apart', () => {
  assert.deepEqual(toNetworks(networks('2001:db8:1::/48', '10.0.1.0/24', '10.0.0.0/24', '10.0.0.128/25', '2001:db8::/48')), ['10.0.0.0/23', '2001:db8::/47']);
  assert.deepEqual(toNetworks(networks('0.0.0.0/0', '::/0')), ['0.0.0.0/0', '::/0']);
  assert.deepEqual(toNetworks([{ family: 4, first: 1n, last: 6n }]), ['0.0.0.1/32', '0.0.0.2/31', '0.0.0.4/31', '0.0.0.6/32']);
});

test('subtracting leaves exactly what is outside', () => {
  const left = subtractRanges(networks('10.0.0.0/24', '10.0.2.0/24', '::/126'), networks('10.0.0.64/26', '10.0.2.0/23', '::/128'));
  assert.deepEqual(toNetworks(left), ['10.0.0.0/26', '10.0.0.128/25', '::1/128', '::2/127']);
  assert.deepEqual(mergeRanges(left), left);
});

test('a source that lost addresses in one family is refused', () => {
  const before = networks('10.0.0.0/24', '2001:db8::/32');
  checkShrink(before, networks('10.0.0.0/24', '10.0.9.0/24', '2001:db8::/32'), 'example');
  assert.throws(() => checkShrink(before, networks('10.0.0.0/24'), 'example'), /IPv6 fell/);
  assert.throws(() => checkShrink(before, networks('10.0.0.0/25', '2001:db8::/32'), 'example'), /IPv4 fell/);
  assert.equal(countAddresses(before, 4), 256n);
});

test('the networks of GitHub leave out the machines of its users', () => {
  const part = (value) => [value];
  const meta = { hooks: part('10.0.0.0/24'), web: part('10.0.1.0/24'), shared_ingress: [], api: [], git: [], packages: [], pages: [], actions: part('10.9.0.0/16') };
  assert.deepEqual(publishers.github.read(JSON.stringify(meta)), ['10.0.0.0/24', '10.0.1.0/24']);
});
