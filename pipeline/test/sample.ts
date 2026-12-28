import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { loadSource } from '../src/load.ts';

/** Every file of a data folder by its path. Text and buffers are written as they are, anything else as JSON. */
export type Files = Record<string, any>;

export const empty = (): Files => ({
  'lists.json': [],
  'protected.json': [],
  'merchants.json': { types: [], brands: {} },
  'statements.json': {},
  'banks.json': {},
  'icons/shared.json': {},
  'icons/sources.json': {},
});

export function load(files: Files) {
  const directory = mkdtempSync(join(tmpdir(), 'atlas-'));
  try {
    for (const folder of ['services', 'phones', 'carriers', 'airlines', 'airports', 'bics', 'icons', 'networks/countries', 'networks/services']) mkdirSync(join(directory, folder), { recursive: true });
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(directory, path)), { recursive: true });
      writeFileSync(join(directory, path), typeof content === 'string' || Buffer.isBuffer(content) ? content : JSON.stringify(content));
    }
    return loadSource(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

export function pngOf(side: number) {
  const png = Buffer.alloc(24);
  Buffer.from('89504e470d0a1a0a', 'hex').copy(png);
  png.writeUInt32BE(side, 16);
  png.writeUInt32BE(side, 20);
  return png;
}

const evidence = { sources: ['https://example.com/'], checked: '2026-12-27' };
export const phone = (number: string, rest = {}) => ({ number, use: ['support'], source: 'https://example.com/', checked: '2026-12-22', ...rest });
export const airline = (rest = {}) => ({ iata: ['ZZ'], ...evidence, ...rest });
export const carrier = (rest = {}) => ({ access: ['mobile'], ...evidence, ...rest });

const service = (id: string, category: string, name: string, zh = name, zhHant = zh) => ({ id, name, zh, zhHant, category, names: [`${id}.example`] });

/** A small data folder with something of every kind, which loads without an error. */
export const sample = (): Files => ({
  ...empty(),
  'services/shopping.json': { services: [service('ikea', 'shopping', 'IKEA', '宜家'), service('muji', 'shopping', 'MUJI', '无印良品', '無印良品'), service('luckin', 'shopping', 'Luckin Coffee', '瑞幸咖啡')] },
  'services/lifestyle.json': { services: ['smartone', 'csl', 'hkbn', 'china-mobile', 'cathay-pacific', 'hk-express', 'hkia', 'keeta', 'uber', 'uber-eats'].map((id) => service(id, 'lifestyle', id.replace('-', ' '))) },
  'services/finance.json': { services: [service('icbc', 'finance', 'ICBC', '工商银行', '工商銀行'), service('hsbc-hk', 'finance', 'HSBC Hong Kong', '汇丰香港', '滙豐香港')] },
  'services/platform.json': { services: [service('apple', 'platform', 'Apple', '苹果', '蘋果')] },
  'merchants.json': {
    types: ['shop', 'telecom', 'airline', 'airport', 'bank'].map((id) => ({ id, name: id, zh: id, zhHant: id })),
    brands: {
      ikea: { type: 'shop' }, muji: { type: 'shop' }, luckin: { type: 'shop', aliases: ['luckin'] },
      smartone: { type: 'telecom' }, csl: { type: 'telecom' }, hkbn: { type: 'telecom' }, 'china-mobile': { type: 'telecom' },
      'cathay-pacific': { type: 'airline' }, 'hk-express': { type: 'airline' }, hkia: { type: 'airport' }, icbc: { type: 'bank' }, 'hsbc-hk': { type: 'bank' },
    },
  },
  'statements.json': { uber: ['^UBER(?! eats)'] },
  'phones/cn.json': { icbc: [phone('95588')], apple: [phone('4006668800')] },
  'phones/hk.json': { 'hsbc-hk': [phone('22333000')] },
  'carriers/cn.json': { 'china-mobile': carrier({ plmns: ['46000'], asns: [9808] }) },
  'carriers/hk.json': { smartone: carrier({ plmns: ['45406'] }), csl: carrier({ plmns: ['45400'] }), hkbn: carrier({ virtual: true, hosts: ['csl'] }) },
  'airlines/hk.json': { 'cathay-pacific': airline({ iata: ['CX'], icao: ['CPA'] }), 'hk-express': airline({ iata: ['UO'], icao: ['HKE'] }) },
  'airports/hk.json': { HKG: { icao: 'VHHH', type: 'hub', name: 'Hong Kong', zh: '香港', zhHant: '香港', city: { name: 'Hong Kong', zh: '香港', zhHant: '香港' }, position: [113.9145, 22.3089], brand: 'hkia' } },
  'bics.json': { date: '2026-12-25' },
  'bics/hk.json': { HSBCHKHH: { name: 'HSBC', lei: '2HI3YI5320L3RW6NJ957' } },
  'banks.json': { 'hsbc-hk': { bics: ['HSBCHKHH'] } },
  'icons/icbc.svg': '<svg viewBox="0 0 1 1"/>',
  'icons/keeta.png': pngOf(128),
  'icons/sources.json': { keeta: 'https://example.com/' },
});
