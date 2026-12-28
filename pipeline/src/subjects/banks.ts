import { readFileSync } from 'node:fs';
import { type Checks, isDate, isList, isOfficialSource } from '../directory/validation.ts';
import { bicCode, type Institutions } from './bics.ts';

export interface Bank {
  id: string;
  region: string;
  bics: string[];
}

/** The SWIFT codes of the brands that have one. A code missing from the table needs the page of the bank that states it. */
export function loadBanks(file: string, territories: Institutions, { fail, keys }: Checks) {
  const banks = new Map<string, Omit<Bank, 'id'>[]>();
  for (const [id, entry] of Object.entries<{ bics: string[]; source?: string; checked?: string }>(JSON.parse(readFileSync(file, 'utf8')))) {
    const where = `banks ${id}`;
    if (!keys(entry, ['bics', 'source', 'checked'], where)) continue;
    const { bics, source, checked } = entry;
    if (!isList(bics, (code) => bicCode.test(code))) {
      fail(`${where}: bics must be distinct codes of eight characters`);
      continue;
    }
    const regionOf = (code: string) => bicCode.exec(code)![1].toLowerCase();
    const absent = bics.filter((code) => !territories.get(regionOf(code))?.has(code));
    if (absent.length && !(isOfficialSource(source) && isDate(checked))) fail(`${where}: ${absent.join(', ')} is not in data/bics and needs a source and the date it was checked`);
    if (!absent.length && source !== undefined) fail(`${where}: data/bics already holds its codes, so it needs no source`);
    banks.set(id, [...new Set(bics.map(regionOf))].map((region) => ({ region, bics: bics.filter((code) => regionOf(code) === region) })));
  }
  return banks;
}
