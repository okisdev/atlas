import type { Checks } from '../directory/validation.ts';
import type { Brand } from '../formats.ts';
import { airlines } from './airlines.ts';
import { airports } from './airports.ts';
import { banks } from './banks.ts';
import { loadBics } from './bics.ts';
import { carriers } from './carriers.ts';
import type { Subject } from './subject.ts';

const subjects = { carriers, airlines, airports, banks };

type EntryOf<S> = S extends Subject<infer Entry> ? Entry : never;
export type Entries = { [Name in keyof typeof subjects]: EntryOf<(typeof subjects)[Name]>[] };

/** Reads every subject and checks that its brands exist and have a fitting type. */
export function loadSubjects(directory: string, brands: Brand[], checks: Checks) {
  const types = new Map(brands.map(({ id, type }) => [id, type]));
  const bics = loadBics(directory, checks);
  function load<Entry>(name: string, { load, brand }: Subject<Entry>) {
    const entries = load(directory, checks, bics.territories);
    for (const id of new Set(entries.map(brand.of))) {
      if (id === undefined) continue;
      if (!types.has(id)) checks.fail(`${name}: no service is called ${id}`);
      else if (brand.types && !brand.types.includes(types.get(id) ?? '')) checks.fail(`${name} ${id}: needs a merchant entry of type ${brand.types.join(' or ')}`);
    }
    return entries;
  }
  const entries = Object.fromEntries(Object.entries(subjects).map(([name, subject]) => [name, load(name, subject as Subject<unknown>)])) as Entries;
  return { entries, bics };
}
