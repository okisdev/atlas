import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { callerNumbers, spaced } from '../src/facets/phones.mjs';
import { loadSource } from '../src/load.mjs';
import { buildArtifacts } from '../src/manifest.mjs';

const source = fileURLToPath(new URL('../source', import.meta.url));
let files;
before(() => { files = buildArtifacts(loadSource(source)); });

const copy = mkdtempSync(join(tmpdir(), 'brands-'));
// Comparing every pattern with every name takes most of a load, so only the statement cases keep the patterns.
before(() => {
  cpSync(source, copy, { recursive: true });
  writeFileSync(join(copy, 'statements.json'), '{}');
});
after(() => rmSync(copy, { recursive: true, force: true }));

function broken(path, change) {
  return () => {
    const file = join(copy, path);
    const previous = readFileSync(file);
    if (path.endsWith('.json')) {
      const value = JSON.parse(readFileSync(join(source, path)));
      change(value);
      writeFileSync(file, JSON.stringify(value));
    } else writeFileSync(file, change);
    try {
      loadSource(copy);
    } finally {
      writeFileSync(file, previous);
    }
  };
}
function pngOf(side) {
  const png = Buffer.alloc(24);
  Buffer.from('89504e470d0a1a0a', 'hex').copy(png);
  png.writeUInt32BE(side, 16);
  png.writeUInt32BE(side, 20);
  return png;
}
const phone = (number, rest = {}) => ({ number, use: ['support'], source: 'https://example.com/', checked: '2026-12-22', ...rest });

test('the service catalog keeps its shape and lists only services with a domain', () => {
  const { owners, services } = JSON.parse(files.get('catalog/services.json'));
  const keys = new Set(['id', 'name', 'zh', 'icon', 'owner', 'category', 'subcategory', 'region', 'domains']);
  for (const service of services) {
    assert.ok(service.domains.length, service.id);
    for (const name of Object.keys(service)) assert.ok(keys.has(name), `${service.id} ${name}`);
  }
  assert.ok(!services.some(({ id }) => id === 'wechat-pay-hk'));
  for (const { id, icon } of [...owners, ...services]) if (icon !== undefined) assert.ok(files.has(icon), id);
  assert.equal(services.find(({ id }) => id === 'icbc-asia').icon, 'icons/icbc.svg');
  assert.equal(services.find(({ id }) => id === 'gmail').icon, undefined);
});

test('the brand directory joins every facet by id', () => {
  const { brands, types } = JSON.parse(files.get('catalog/brands.json'));
  const icbc = brands.find(({ id }) => id === 'icbc-asia');
  assert.equal(icbc.type, 'bank');
  assert.equal(icbc.owner, 'icbc');
  assert.equal(icbc.icon, 'icons/icbc.svg');
  assert.equal(icbc.phones[0].number, '21895588');
  assert.deepEqual(brands.find(({ id }) => id === 'wechat-pay-hk').domains, []);
  const known = new Set(types.map(({ id }) => id));
  for (const { id, type, icon } of brands) {
    if (type !== undefined) assert.ok(known.has(type), id);
    if (icon !== undefined) assert.ok(files.has(icon), id);
  }
});

test('every brand, owner and type has a name in each language', () => {
  const { brands, owners, types } = JSON.parse(files.get('catalog/brands.json'));
  for (const { id, name, zh, zhHant } of [...brands, ...owners, ...types]) {
    assert.ok(name && zh && zhHant, id);
    assert.doesNotMatch(name, /\p{Script=Han}/u, id);
  }
  const { name, zh, zhHant } = brands.find(({ id }) => id === 'hsbc-hk');
  assert.deepEqual([name, zh, zhHant], ['HSBC Hong Kong', '汇丰香港', '滙豐香港']);
});

test('a brand never borrows the icon of its owner', () => {
  const { brands } = JSON.parse(files.get('catalog/brands.json'));
  assert.equal(brands.find(({ id }) => id === 'apple-notarization').icon, undefined);
});

test('a png icon is published byte for byte', () => {
  const { brands } = JSON.parse(files.get('catalog/brands.json'));
  const { icon } = brands.find(({ id }) => id === 'keeta');
  assert.equal(icon, 'icons/keeta.png');
  assert.deepEqual(files.get(icon), readFileSync(join(source, icon)));
});

test('a statement line leads to one brand', () => {
  const { brands } = JSON.parse(files.get('catalog/brands.json'));
  const read = (line) => brands
    .filter(({ statements = [] }) => statements.some((pattern) => new RegExp(pattern, 'iu').test(line)))
    .map(({ id }) => id);
  assert.deepEqual(read('Kangaroo Limited'), ['keeta']);
  assert.deepEqual(read('UBER *EATS'), ['uber-eats']);
  assert.deepEqual(read('uber *trip'), ['uber']);
  assert.deepEqual(read('APPLE.COM/BILL'), ['app-store']);
  assert.deepEqual(read('美团App麦当劳麦乐送'), ['meituan']);
  assert.deepEqual(read('Kangaroo Cafe'), []);
  assert.deepEqual(read("WATSON'S HONG KONG"), ['watsons']);
  assert.deepEqual(read('屈臣氏(中国)'), ['watsons']);
  assert.deepEqual(read('屈臣氏蒸馏水'), ['watsons-water']);
  assert.deepEqual(read('THE DAIRY FARM MANNINGS'), ['mannings']);
  assert.deepEqual(read('万宁市人民医院'), []);
  assert.deepEqual(read('京东养车'), ['jd-auto']);
  assert.deepEqual(read('深圳湾万象城'), ['mixc']);
  assert.deepEqual(read('深圳湾万象城停车场'), []);
  assert.deepEqual(read('大悦城停车场'), []);
  assert.deepEqual(read('HONEYWELL INTERNATIONAL'), ['honeywell']);
  assert.deepEqual(read('上海丽晶酒店'), ['regent']);
  assert.deepEqual(read('JW MARRIOTT HOTEL'), ['jw-marriott']);
  assert.deepEqual(read('北京喜来登大酒店停车场'), []);
  assert.deepEqual(read('美团App喜来登'), ['meituan']);
  assert.deepEqual(read('京东大药房'), ['jd-health']);
  assert.deepEqual(read('清华大学出版社'), []);
  assert.deepEqual(read('HENNESSY ROAD CAFE'), []);
  assert.deepEqual(read('上海半岛酒店'), ['peninsula']);
  for (const line of ['阳光假日酒店', '丽笙美容美发', '奔驰加盟店', '茅台镇酒业']) assert.deepEqual(read(line), [], line);
});

test('mainland numbers are dialled both ways and Hong Kong numbers only in full', () => {
  assert.deepEqual(callerNumbers({ region: 'cn', number: '95588' }), ['95588', '+8695588']);
  assert.deepEqual(callerNumbers({ region: 'cn', number: '02153395288' }), ['02153395288', '+862153395288']);
  assert.deepEqual(callerNumbers({ region: 'hk', number: '22333000' }), ['+85222333000']);
});

test('other numbers lose their trunk prefix abroad and short codes stay as they are', () => {
  assert.deepEqual(callerNumbers({ region: 'de', number: '08003301000' }), ['+498003301000']);
  assert.deepEqual(callerNumbers({ region: 'us', number: '8009220204' }), ['+18009220204']);
  for (const number of ['1033', '1833123']) assert.deepEqual(callerNumbers({ region: 'hk', number }), [number]);
});

test('a number is published with its calling code unless it only works at home', () => {
  const { brands } = JSON.parse(files.get('catalog/brands.json'));
  const { callingCodes } = JSON.parse(files.get('catalog/calling-codes.json'));
  const codes = new Map(callingCodes.map(({ region, code }) => [region, code]));
  const phones = brands.flatMap(({ phones = [] }) => phones);
  for (const { region, number, international } of phones) {
    if (international) assert.ok(international.startsWith(`+${codes.get(region)}`), `${region} ${number}`);
    else assert.ok(number.length < 7 || (region === 'hk' && /^1\d{6}$/.test(number)), `${region} ${number}`);
    if (international) assert.equal(spaced(international).replace(/[^+\d]/g, ''), international);
  }
  assert.equal(phones.find(({ region, number }) => region === 'cn' && number === '95588').international, '+8695588');
  assert.equal(spaced('+85222333000'), '+852 2233 3000');
  assert.equal(spaced('+8695588'), '+86 95588');
});

test('every territory has one calling code and shared ones start with the territory they are named after', () => {
  const { callingCodes } = JSON.parse(files.get('catalog/calling-codes.json'));
  assert.equal(new Set(callingCodes.map(({ region }) => region)).size, callingCodes.length);
  assert.ok(callingCodes.length > 240);
  for (const { region, code } of callingCodes) assert.ok(/^[a-z]{2}$/.test(region) && /^[1-9]\d{0,2}$/.test(code), region);
  const of = (region) => callingCodes.find((entry) => entry.region === region);
  assert.deepEqual([of('hk').code, of('mo').code, of('tw').code, of('pn').code], ['852', '853', '886', '64']);
  assert.deepEqual(of('jm').areas, ['658', '876']);
  assert.deepEqual(of('do').areas, ['809', '829', '849']);
  for (const [code, region] of [['1', 'us'], ['7', 'ru'], ['44', 'gb'], ['39', 'it']]) {
    assert.deepEqual(callingCodes.find((entry) => entry.code === code), { region, code, areas: [] });
  }
});

test('carriers of one region may share a short code', () => {
  const { brands } = JSON.parse(files.get('catalog/brands.json'));
  const answering = brands.filter(({ phones = [] }) => phones.some(({ region, number }) => region === 'us' && number === '611'));
  assert.ok(answering.length > 1);
});

test('a brand with numbers only abroad has no contact card', () => {
  const { brands } = JSON.parse(files.get('catalog/brands.json'));
  const { cards } = JSON.parse(files.get('contacts/cards.json'));
  for (const { id, phones = [] } of brands) {
    assert.equal(Object.hasOwn(cards, id), phones.some(({ region }) => ['cn', 'hk'].includes(region)), id);
  }
});

test('contact cards are folded, unique and the same in every book', () => {
  const { books, cards } = JSON.parse(files.get('contacts/cards.json'));
  assert.deepEqual(Object.keys(books), ['all', 'cn', 'hk']);
  assert.deepEqual(books.all.ids, Object.keys(cards));
  for (const [name, { ids }] of Object.entries(books)) assert.equal(files.get(`contacts/${name}.vcf`), ids.map((id) => cards[id].card).join(''));
  for (const [id, { card }] of Object.entries(cards)) {
    assert.ok(card.includes(`\r\nUID:ruleset-${id}\r\n`), id);
    for (const line of card.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, id);
  }
  assert.ok(books.cn.ids.includes('cmb') && books.hk.ids.includes('cmb'));
});

test('a network code leads to one carrier and a virtual operator to its host', () => {
  const { carriers } = JSON.parse(files.get('catalog/carriers.json'));
  const { brands } = JSON.parse(files.get('catalog/brands.json'));
  const operator = (plmn) => carriers.filter(({ plmns }) => plmns.includes(plmn)).map(({ id }) => id);
  assert.deepEqual(operator('46000'), ['china-mobile']);
  assert.deepEqual(operator('45406'), ['smartone']);
  assert.deepEqual(carriers.filter(({ asns }) => asns.includes(9808)).map(({ id }) => id), ['china-mobile']);
  const known = new Set(brands.map(({ id }) => id));
  for (const { id, region, access, plmns, asns } of carriers) {
    assert.ok(known.has(id), id);
    assert.ok(region === null || /^[a-z]{2}$/.test(region), id);
    assert.ok(access.length && Array.isArray(plmns) && Array.isArray(asns), id);
  }
});

test('a flight code leads to the airline and its territory', () => {
  const { airlines } = JSON.parse(files.get('catalog/airlines.json'));
  const holders = (kind, code) => airlines.filter((airline) => airline[kind].includes(code)).map(({ id, region }) => `${region} ${id}`);
  assert.deepEqual(holders('iata', 'CX'), ['hk cathay-pacific']);
  assert.deepEqual(holders('icao', 'AIQ'), ['th airasia']);
  for (const { id, region, iata, icao } of airlines) assert.ok(/^[a-z]{2}$/.test(region) && iata.length + icao.length > 0, id);
});

test('an airport code leads to one airport with a position', () => {
  const { airports } = JSON.parse(files.get('catalog/airports.json'));
  const { brands } = JSON.parse(files.get('catalog/brands.json'));
  const hongKong = airports.find(({ iata }) => iata === 'HKG');
  assert.deepEqual([hongKong.icao, hongKong.region, hongKong.zh, hongKong.zhHant, hongKong.brand], ['VHHH', 'hk', '香港国际机场', '香港國際機場', 'hkia']);
  assert.equal(new Set(airports.map(({ iata }) => iata)).size, airports.length);
  const linked = new Set(airports.map(({ brand }) => brand));
  for (const id of ['hkia', 'bcia', 'haneda']) assert.ok(linked.has(id) && brands.some((brand) => brand.id === id), id);
});

test('a SWIFT code leads to one institution and keeps the notice of its table', () => {
  const { notice, bics } = JSON.parse(files.get('catalog/bics/hk.json'));
  assert.match(notice, /^SWIFT © and database rights [A-Z][a-z]+ 20\d\d\. All rights reserved\./);
  assert.equal(new Set(bics.map(({ bic }) => bic)).size, bics.length);
  const hangSeng = bics.find(({ bic }) => bic === 'HASEHKHH');
  assert.deepEqual([hangSeng.name, hangSeng.local], ['HANG SENG BANK LIMITED', '恒生銀行有限公司']);
});

test('a bank has its SWIFT codes by territory', () => {
  const { banks } = JSON.parse(files.get('catalog/banks.json'));
  const holders = (bic) => banks.filter(({ bics }) => bics.includes(bic)).map(({ id, region }) => `${region} ${id}`);
  assert.deepEqual(holders('HSBCHKHH'), ['hk hsbc-hk']);
  assert.deepEqual(holders('WFBIUS6S'), ['us wells-fargo']);
  assert.deepEqual(banks.filter(({ id }) => id === 'ing').map(({ region }) => region), ['nl', 'de', 'be']);
});

const airline = (rest) => ({ iata: ['ZZ'], sources: ['https://example.com/'], checked: '2026-12-27', ...rest });
const carrier = (rest) => ({ access: ['mobile'], sources: ['https://example.com/'], checked: '2026-12-27', ...rest });

for (const [name, path, change, message] of [
  ['an unknown id', 'phones/cn.json', (value) => { value.nobody = [phone('95001')]; }, /no service is called nobody/],
  ['a number of two brands', 'phones/cn.json', (value) => { value.apple.push(phone('95588')); }, /95588 already belongs to/],
  ['a malformed number', 'phones/hk.json', (value) => { value['hsbc-hk'].push(phone('+85222333001')); }, /not a national number/],
  ['a number written in the international form', 'phones/hk.json', (value) => { value['hsbc-hk'].push(phone('85222333001')); }, /not a national number/],
  ['a number without a source', 'phones/cn.json', (value) => { value.apple.push(phone('95001', { source: undefined })); }, /needs an https source/],
  ['an impossible date', 'phones/cn.json', (value) => { value.apple.push(phone('95001', { checked: '2026-02-30' })); }, /needs the date/],
  ['an unknown merchant type', 'merchants.json', (value) => { value.brands.ikea.type = 'castle'; }, /unknown type castle/],
  ['a missing Traditional Chinese name', 'services/shopping.json', (value) => { delete value.services[0].zhHant; }, /zhHant are each required/],
  ['a Chinese word in the English name', 'services/shopping.json', (value) => { value.services[0].name = 'IKEA 宜家'; }, /name is in English/],
  ['an alias that repeats a name', 'merchants.json', (value) => { value.brands.muji.aliases = ['無印良品']; }, /already its name/],
  ['an alias of two brands', 'merchants.json', (value) => { value.brands.ikea.aliases = ['luckin']; }, /luckin already belongs to|already belongs to ikea/],
  ['a scripted icon', 'icons/icbc.svg', '<svg viewBox="0 0 1 1"><script>1</script></svg>', /not allowed/],
  ['an icon that loads a file', 'icons/icbc.svg', '<svg viewBox="0 0 1 1"><use href="https://example.com/a.svg#a"/></svg>', /not allowed/],
  ['a png that is something else', 'icons/keeta.png', '<svg/>', /must be a png/],
  ['an oversized png', 'icons/keeta.png', pngOf(512), /at most 256 pixels/],
  ['a png without a source', 'icons/sources.json', (value) => { delete value.keeta; }, /keeta needs an https source/],
  ['a source of no png', 'icons/sources.json', (value) => { value.icbc = 'https://example.com/'; }, /icbc has no png/],
  ['statements of an unknown id', 'statements.json', (value) => { value.nobody = ['^NOBODY']; }, /no service is called nobody/],
  ['a broken pattern', 'statements.json', (value) => { value.ikea = ['^IKEA(']; }, /not a regular expression/],
  ['a pattern that matches anything', 'statements.json', (value) => { value.ikea = ['IKEA|']; }, /matches anything/],
  ['a pattern that takes the name of another brand', 'statements.json', (value) => { value.uber = ['^UBER']; }, /a name of uber-eats/],
  ['a carrier of an unknown id', 'carriers/hk.json', (value) => { value.nobody = carrier(); }, /no service is called nobody/],
  ['a carrier that is no telecom brand', 'carriers/hk.json', (value) => { value.ikea = carrier(); }, /ikea: needs a merchant entry of type telecom/],
  ['a network code of two carriers', 'carriers/hk.json', (value) => { value.hkbn.plmns = ['45406']; }, /PLMN 45406 already belongs to/],
  ['an AS number of two carriers', 'carriers/hk.json', (value) => { value.smartone.asns = [9808]; }, /AS9808 already belongs to/],
  ['a network code written as a number', 'carriers/hk.json', (value) => { value.smartone.plmns = [45406]; }, /plmns must be distinct strings/],
  ['a network code of another territory', 'carriers/hk.json', (value) => { value.smartone.plmns = ['46099']; }, /46099 has a country code of another territory/],
  ['hosts of a network operator', 'carriers/hk.json', (value) => { value.smartone.hosts = ['csl']; }, /only a virtual operator has hosts/],
  ['a host without a network', 'carriers/hk.json', (value) => { value.hkbn = carrier({ virtual: true, hosts: ['ikea'] }); }, /ikea runs no network there/],
  ['a carrier without a source', 'carriers/hk.json', (value) => { delete value.smartone.sources; }, /needs https sources/],
  ['an airline of another type', 'airlines/hk.json', (value) => { value.ikea = airline(); }, /ikea: needs a merchant entry of type airline/],
  ['an airline without a code', 'airlines/hk.json', (value) => { value['hk-express'] = airline({ iata: undefined }); }, /needs a code/],
  ['a flight code of digits', 'airlines/hk.json', (value) => { value['hk-express'].iata = ['99']; }, /codes of two characters/],
  ['an ICAO code of two airlines', 'airlines/hk.json', (value) => { value['hk-express'].icao = ['CPA']; }, /CPA already belongs to/],
  ['an airport of a brand that runs none', 'airports/hk.json', (value) => { value.HKG.brand = 'ikea'; }, /ikea is not a brand of type airport/],
  ['an airport code of two territories', 'airports/hk.json', (value) => { value.PEK = value.HKG; }, /already belongs to/],
  ['an airport at an impossible place', 'airports/hk.json', (value) => { value.HKG.position = [22.3, 113.9]; }, /position is a longitude and a latitude/],
  ['an airport without a city', 'airports/hk.json', (value) => { delete value.HKG.city; }, /city: must be an object/],
  ['a SWIFT code of another territory', 'bics/hk.json', (value) => { value.BKCHCNBJ = value.HSBCHKHH; }, /is not a code of hk/],
  ['a SWIFT code without an LEI', 'bics/hk.json', (value) => { delete value.HSBCHKHH.lei; }, /is not an LEI/],
  ['a SWIFT code of an unknown id', 'banks.json', (value) => { value.nobody = { bics: ['HSBCHKHH'] }; }, /no service is called nobody/],
  ['a SWIFT code outside the table without a source', 'banks.json', (value) => { value['hsbc-hk'].bics = ['ZZZZHKHH']; }, /ZZZZHKHH is not in source\/bics/],
  ['a SWIFT code with a branch', 'banks.json', (value) => { value['hsbc-hk'].bics = ['HSBCHKHHXXX']; }, /codes of eight characters/],
  ['a service nothing identifies', 'services/lifestyle.json', (value) => { value.services.push({ id: 'nobody', name: 'Nobody', zh: 'Nobody', zhHant: 'Nobody', category: 'lifestyle' }); }, /nobody: needs a domain/],
]) {
  test(`rejects ${name}`, () => assert.throws(broken(path, change), message));
}
