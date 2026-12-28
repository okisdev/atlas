import assert from 'node:assert/strict';
import test from 'node:test';
import { nameOf, readHolders } from '../src/networks/holders.ts';
import { networkFile, parseNetwork, toNetworks } from '../src/networks/ranges.ts';
import { narrowest } from '../src/networks/services.ts';
import { anthropicRanges, holderTable, publishers } from '../src/refresh/networks.ts';

const registered = (asn: number, category: string | null, description: string | null = null) => ({
  asn,
  metadata: { category, description },
});

test('a table of holders keeps the commas of a name and may lack a kind', () => {
  assert.deepEqual(
    [...readHolders('1,isp,One, Inc.\n2,,Two\n')],
    [
      ['1', { name: 'One, Inc.', kind: 'isp' }],
      ['2', { name: 'Two' }],
    ],
  );
  for (const text of ['AS1,isp,One', '1,cloud,One']) assert.throws(() => readHolders(text), /Not an AS/);
});

test('a street gives way to the name of the company, and a name stays', () => {
  assert.equal(nameOf('No.31,Jin-rong Street', 'China Telecom'), 'China Telecom');
  assert.equal(nameOf('Tencent Building, Kejizhongyi Avenue', 'Shenzhen Tencent'), 'Shenzhen Tencent');
  assert.equal(nameOf('', 'Example'), 'Example');
  assert.equal(nameOf('Cloudflare, Inc.', 'Cloudflare Inc.'), 'Cloudflare, Inc.');
  assert.equal(nameOf('AS8151 - UNINET', 'UNINET'), 'UNINET');
  assert.equal(nameOf('1 Example Street', undefined), '1 Example Street');
});

test('every network has a line, with corrections made by hand', () => {
  const names = new Map([
    ['37963', 'Alibaba'],
    ['64500', ''],
    ['64501', 'Unknown'],
  ]);
  const entries = [registered(37963, 'business'), registered(64500, 'education_research', 'Example\n University')];
  assert.equal(
    holderTable(names, entries, 1),
    '37963,hosting,Alibaba\n64500,education,Example University\n64501,,Unknown\n',
  );
  assert.throws(() => holderTable(names, entries), /only 2 networks/);
  assert.throws(() => holderTable(names, [registered(16509, 'isp')], 1), /AS16509 should be hosting/);
});

const row = (network: string, value: string) => ({ ...parseNetwork(network)!, value });
const cut = (...networks: ReturnType<typeof row>[]) =>
  narrowest(networks).map(
    (range) =>
      `${range.value} ${networkFile(toNetworks([range]))
        .trim()
        .replaceAll('\n', ' ')}`,
  );

test('the narrowest network has an address', () => {
  assert.deepEqual(
    cut(
      row('10.0.0.0/24', 'cloud'),
      row('10.0.0.64/26', 'tenant'),
      row('10.0.0.96/27', 'bot'),
      row('2001:db8::/32', 'cloud'),
    ),
    ['cloud 10.0.0.0/26', 'tenant 10.0.0.64/27', 'bot 10.0.0.96/27', 'cloud 10.0.0.128/25', 'cloud 2001:db8::/32'],
  );
  assert.deepEqual(cut(row('10.0.0.0/25', 'a'), row('10.0.0.0/26', 'b'), row('10.0.0.64/26', 'c')), [
    'b 10.0.0.0/26',
    'c 10.0.0.64/26',
  ]);
  assert.deepEqual(cut(row('10.0.0.0/24', 'a'), row('10.0.2.0/24', 'b')), ['a 10.0.0.0/24', 'b 10.0.2.0/24']);
});

test('ranges that were given up are left out, and another outline of the page is refused', () => {
  const page = '```\n160.79.104.0/23\n2607:6bc0::/48\n```\n## Phased-out IP addresses\n34.162.46.92/32\n';
  assert.deepEqual(anthropicRanges(page), ['160.79.104.0/23', '2607:6bc0::/48']);
  assert.throws(() => anthropicRanges('160.79.104.0/23'), /another outline/);
});

test('single addresses of a service become networks', () => {
  assert.deepEqual(publishers.stripe.read('{"API":["203.0.113.7","198.51.100.0/24"]}'), [
    '203.0.113.7/32',
    '198.51.100.0/24',
  ]);
});
