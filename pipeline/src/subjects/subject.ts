import type { Checks } from '../directory/validation.ts';
import type { City, Institution } from '../formats.ts';

/** The institutions of each territory by their SWIFT code. */
export type Institutions = Map<string, Map<string, Institution>>;

/** What a subject may refer to. */
export interface Known {
  institutions: Institutions;
  cities: Map<string, City>;
}

/** A kind of thing the directory lists. Its entries are published as `catalog/<name>.json`. */
export interface Subject<Entry> {
  load: (directory: string, checks: Checks, known: Known) => Entry[];
  /** The brand behind an entry, and the merchant types it may have. */
  brand: { of: (entry: Entry) => string | undefined; types?: string[] };
}

const isDegree = (value: unknown, most: number) =>
  typeof value === 'number' && Math.abs(value) <= most && Math.round(value * 1e4) / 1e4 === value;
export const positionError = (position: unknown) =>
  Array.isArray(position) && position.length === 2 && isDegree(position[0], 180) && isDegree(position[1], 90)
    ? undefined
    : 'position is a longitude and a latitude with up to four decimals';

/** Puts the entries of one brand in several territories next to each other. */
export const byBrand = <Entry extends { id: string }>(entries: Entry[]) =>
  [...Map.groupBy(entries, ({ id }) => id).values()].flat();
