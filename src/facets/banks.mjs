import { readFileSync } from 'node:fs';
import { isDate, isList, isOfficialSource } from '../validation.mjs';
import { bicCode } from './bics.mjs';

/** The SWIFT codes of the brands that have one. A code missing from the table needs the page of the bank that states it. */
export function loadBanks(file, territories, { fail, keys }) {
  const banks = new Map();
  for (const [id, entry] of Object.entries(JSON.parse(readFileSync(file, 'utf8')))) {
    const where = `banks ${id}`;
    if (!keys(entry, ['bics', 'source', 'checked'], where)) continue;
    const { bics, source, checked } = entry;
    if (!isList(bics, (code) => bicCode.test(code))) {
      fail(`${where}: bics must be distinct codes of eight characters`);
      continue;
    }
    const regionOf = (code) => bicCode.exec(code)[1].toLowerCase();
    const absent = bics.filter((code) => !territories.get(regionOf(code))?.has(code));
    if (absent.length && !(isOfficialSource(source) && isDate(checked))) fail(`${where}: ${absent.join(', ')} is not in source/bics and needs a source and the date it was checked`);
    if (!absent.length && source !== undefined) fail(`${where}: source/bics already holds its codes, so it needs no source`);
    banks.set(id, [...new Set(bics.map(regionOf))].map((region) => ({ region, bics: bics.filter((code) => regionOf(code) === region) })));
  }
  return banks;
}
