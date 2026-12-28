import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { PageDirectory } from 'atlas-pipeline/formats';
import { readAddress, readSpans } from '../src/lookup/address.ts';
import { holderAt } from '../src/lookup/tables.ts';
import type { Hit } from '../src/search/hit.ts';
import { type Live, liveReader } from '../src/search/live.ts';

const published = new URL('../../dist/latest/', import.meta.url);
const json = (path: string) => JSON.parse(readFileSync(new URL(path, published), 'utf8'));
const directory: PageDirectory = JSON.parse(readFileSync(new URL('../page.json', published), 'utf8'));
const asked: string[] = [];
const files = {
  readTable: async (name: string) => {
    asked.push(name);
    return json(`networks/lookup/${name}.json`);
  },
  readNumberTable: async (name: string) => json(`numbers/${name}.json`),
  institutionsAt: async (place: string) => json(`catalog/bics/${place}.json`).bics,
};
const live = liveReader(directory, files);
const found = async (text: string): Promise<Live | undefined> => live(text)?.();
const keys = async (text: string) => ((await found(text)) as Exclude<Live, 'wide'>).map(({ key }) => key);

test('every letter of an address has an answer once it is one', async () => {
  for (const address of ['203.198.7.66', '8.8.8.8', '2001:db8:1:2:3:4:5:6', '2404:6800:4005::200e', '240e:1::1']) {
    const from = address.search(/[.:]/) + 1;
    for (let length = from; length <= address.length; length++)
      assert.ok(live(address.slice(0, length)), address.slice(0, length));
  }
});

test('an unfinished address lists its networks, the largest first', async () => {
  const hits = (await found('203.198')) as Exclude<Live, 'wide'>;
  assert.deepEqual(
    hits.slice(0, 2).map(({ subject }) => ('holder' in subject ? subject.holder.network : undefined)),
    ['HKT Limited', 'PCCW IMS Ltd (PCCW Business Internet Access)'],
  );
  assert.deepEqual(
    hits.map(({ to }) => to.ip).filter((ip) => !ip?.startsWith('203.198.')),
    [],
  );
  assert.equal(await found('2001:'), 'wide');
});

test('an address that nobody announces still has a row', async () => {
  assert.deepEqual(await keys('10.'), ['ip 10.0.0.0']);
  assert.deepEqual(await keys('192.168.'), ['ip 192.168.0.0']);
});

test('a network is listed once, however many places it is in', async () => {
  for (const text of ['17.', '8.8']) {
    const names = ((await found(text)) as Exclude<Live, 'wide'>).map(({ subject }) =>
      'holder' in subject ? `${subject.holder.asn} ${subject.holder.service}` : '',
    );
    assert.equal(new Set(names).size, names.length, text);
  }
});

test('a whole address names itself, its brand and its place', async () => {
  assert.deepEqual(await keys('203.198.7.66'), ['ip 203.198.7.66', 'brand hkt', 'place hk']);
  assert.deepEqual(await keys('[2001:db8::1]'), ['ip 2001:db8::1']);
});

test('every network of a span is held by who the lookup names', async () => {
  for (const text of ['203.198', '17.', '2404:6800:']) {
    for (const { subject } of (await found(text)) as Exclude<Live, 'wide'>) {
      assert.ok('holder' in subject);
      assert.deepEqual(await holderAt(readAddress(subject.address)!, files.readTable), subject.holder, subject.address);
    }
  }
});

test('a span asks for few files', async () => {
  asked.length = 0;
  await found('203.198.7');
  assert.ok(asked.length <= 3, asked.join(' '));
});

test('an unfinished part counts as it stands, and then not at all', () => {
  const ranges = (text: string) => readSpans(text).map(({ first, last }) => [first, last]);
  assert.deepEqual(ranges('10.'), [['0a000000', '0affffff']]);
  assert.deepEqual(ranges('10.2'), [
    ['0a020000', '0a02ffff'],
    ['0a000000', '0affffff'],
  ]);
  assert.deepEqual(ranges('10.0.200'), [
    ['0a00c800', '0a00c8ff'],
    ['0a000000', '0a00ffff'],
  ]);
  assert.deepEqual(
    ranges('2001:db8:').map(([first]) => first.slice(0, 10)),
    ['20010db800'],
  );
  for (const text of ['10', '10.256', '300.1', '1.2.3.4.', 'a.b', 'abcde:', '10.1.1.1.1', '.1', '1..2'])
    assert.deepEqual(readSpans(text), [], text);
});

test('what is listed starts with what was typed', async () => {
  for (const text of ['8.8', '203.198.7', '1.1.', '2404:6800:']) {
    for (const { to } of (await found(text)) as Exclude<Live, 'wide'>)
      assert.ok(to.ip!.startsWith(text.replace(/[.:]$/, '')), `${text} ${to.ip}`);
  }
});

test('a SWIFT code is looked up from its place on, without the ones of brands', async () => {
  assert.equal(live('BKCH'), undefined);
  const hits = (await found('BKCHHK')) as Exclude<Live, 'wide'>;
  assert.ok(hits.every(({ to }) => to.bic?.startsWith('BKCHHK')));
  assert.ok(!(await keys('HSBCHKHH')).includes('bic HSBCHKHH'));
});

test('a phone number tells where it was given out and to whom, in every way people write it', async () => {
  for (const text of ['+86 130 1668 1234', '0086 13016681234', '13016681234']) {
    const [hit] = (await found(text)) as Hit[];
    assert.equal(hit.key, 'number 8613016681234', text);
    assert.ok('number' in hit.subject);
    assert.equal(hit.subject.origin.place?.city, 'cn-shantou');
    assert.equal(hit.subject.origin.carrier?.brand, 'china-unicom');
  }
  assert.deepEqual(await keys('13016681234'), ['number 8613016681234', 'number 13016681234']);
});

test('an unfinished number has an answer from its first digits on, and a short code asks for none', async () => {
  const typed = '+8613016681234';
  for (let length = 7; length <= typed.length; length++)
    assert.equal((await keys(typed.slice(0, length))).length, 1, typed.slice(0, length));
  for (const text of ['95580', '10086', '46000', '454 00', '+86']) assert.equal(live(text), undefined, text);
});
