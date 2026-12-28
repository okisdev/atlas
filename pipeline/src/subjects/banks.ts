import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDate, isList, isOfficialSource } from '../directory/validation.ts';
import type { Bank } from '../formats.ts';
import { bicCode } from './bics.ts';
import type { Subject } from './subject.ts';

/** The SWIFT codes of the brands that have one. A code missing from the table needs the page of the bank that states it. */
export const banks: Subject<Bank> = {
  brand: { of: ({ id }) => id },
  load(directory, { fail, keys }, { institutions }) {
    const banks: Bank[] = [];
    for (const [id, entry] of Object.entries<{ bics: string[]; source?: string; checked?: string }>(
      JSON.parse(readFileSync(join(directory, 'banks.json'), 'utf8')),
    )) {
      const where = `banks ${id}`;
      if (!keys(entry, ['bics', 'source', 'checked'], where)) continue;
      const { bics, source, checked } = entry;
      if (!isList(bics, (code) => bicCode.test(code))) {
        fail(`${where}: bics must be distinct codes of eight characters`);
        continue;
      }
      const regionOf = (code: string) => bicCode.exec(code)![1].toLowerCase();
      const absent = bics.filter((code) => !institutions.get(regionOf(code))?.has(code));
      if (absent.length && !(isOfficialSource(source) && isDate(checked)))
        fail(
          `${where}: ${absent.join(', ')} is not in data/generated/bics and needs a source and the date it was checked`,
        );
      if (!absent.length && source !== undefined)
        fail(`${where}: data/generated/bics already holds its codes, so it needs no source`);
      for (const region of new Set(bics.map(regionOf)))
        banks.push({ id, region, bics: bics.filter((code) => regionOf(code) === region) });
    }
    return banks;
  },
};
