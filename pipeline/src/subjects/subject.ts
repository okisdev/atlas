import type { Checks } from '../directory/validation.ts';
import type { Institution } from '../formats.ts';

/** The institutions of each territory by their SWIFT code. */
export type Institutions = Map<string, Map<string, Institution>>;

/** A kind of thing the directory lists. Its entries are published as `catalog/<name>.json`. */
export interface Subject<Entry> {
  load: (directory: string, checks: Checks, institutions: Institutions) => Entry[];
  /** The brand behind an entry, and the merchant types it may have. */
  brand: { of: (entry: Entry) => string | undefined; types?: string[] };
}

/** Puts the entries of one brand in several territories next to each other. */
export const byBrand = <Entry extends { id: string }>(entries: Entry[]) =>
  [...Map.groupBy(entries, ({ id }) => id).values()].flat();
