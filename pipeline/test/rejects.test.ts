import assert from 'node:assert/strict';
import test from 'node:test';
import { airline, carrier, load, phone, pngOf, sample } from './sample.ts';

test('the sample loads', () => {
  const { catalog, subjects } = load(sample());
  assert.equal(catalog.services.length, 16);
  for (const [name, entries] of Object.entries(subjects)) assert.ok(entries.length, name);
});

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
  ['an airport of a brand that runs none', 'airports/hk.json', (value) => { value.HKG.brand = 'ikea'; }, /ikea: needs a merchant entry of type airport/],
  ['an airport code of two territories', 'airports/hk.json', (value) => { value.PEK = value.HKG; }, /already belongs to/],
  ['an airport at an impossible place', 'airports/hk.json', (value) => { value.HKG.position = [22.3, 113.9]; }, /position is a longitude and a latitude/],
  ['an airport without a city', 'airports/hk.json', (value) => { delete value.HKG.city; }, /city: must be an object/],
  ['a SWIFT code of another territory', 'bics/hk.json', (value) => { value.BKCHCNBJ = value.HSBCHKHH; }, /is not a code of hk/],
  ['a SWIFT code without an LEI', 'bics/hk.json', (value) => { delete value.HSBCHKHH.lei; }, /is not an LEI/],
  ['a SWIFT code of an unknown id', 'banks.json', (value) => { value.nobody = { bics: ['HSBCHKHH'] }; }, /no service is called nobody/],
  ['a SWIFT code outside the table without a source', 'banks.json', (value) => { value['hsbc-hk'].bics = ['ZZZZHKHH']; }, /ZZZZHKHH is not in data\/bics/],
  ['a SWIFT code with a branch', 'banks.json', (value) => { value['hsbc-hk'].bics = ['HSBCHKHHXXX']; }, /codes of eight characters/],
  ['a service nothing identifies', 'services/lifestyle.json', (value) => { value.services.push({ id: 'nobody', name: 'Nobody', zh: 'Nobody', zhHant: 'Nobody', category: 'lifestyle' }); }, /nobody: needs a domain/],
]) {
  test(`rejects ${name}`, () => {
    const files = sample();
    if (typeof change === 'function') change(files[path]);
    else files[path] = change;
    assert.throws(() => load(files), message);
  });
}
