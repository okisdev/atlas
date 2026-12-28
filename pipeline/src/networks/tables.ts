import type { Carrier } from '../subjects/carriers.ts';
import { type Family, mergeRanges, networkFile, toNetworks } from './ranges.ts';
import type { Row } from './snapshot.ts';

type Owner = Pick<Carrier, 'id' | 'asns'>;
/** Where a stretch of addresses starts, with its territory, its AS number and its service. */
export type LookupRow = [start: string, country: string | null, asn: string | null, service: string | null];
export interface LookupChunk {
  networks: Record<string, { name: string; carrier?: string }>;
  rows: LookupRow[];
}
/** The first address of each chunk. */
export type LookupIndex = Record<Family, string[]>;

const chunkSize = 2000;
const digits = { 4: 8, 6: 32 };
const hex = (family: Family, value: bigint) => value.toString(16).padStart(digits[family], '0');

const ownerOf = (carriers: Owner[]) => new Map(carriers.flatMap(({ id, asns }) => asns.map((asn) => [String(asn), id])));

function group(ranges: Row[], key: (range: Row) => string | undefined) {
  const groups = new Map<string, Row[]>();
  for (const range of ranges) {
    const name = key(range);
    if (name === undefined) continue;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)!.push(range);
  }
  return groups;
}

/** The networks in use in each territory and announced by each carrier, as a file each. */
export function networkFiles(countries: Row[], networks: Row[], carriers: Owner[], isTerritory: (region: string) => boolean) {
  const files = new Map<string, string>();
  const owner = ownerOf(carriers);
  for (const [kind, groups] of [
    ['countries', group(countries, ({ value }) => (isTerritory(value.toLowerCase()) ? value.toLowerCase() : undefined))],
    ['carriers', group(networks, ({ value }) => owner.get(value))],
  ] as const) {
    for (const [id, ranges] of groups) files.set(`${kind}/${id}.txt`, networkFile(toNetworks(mergeRanges(ranges))));
  }
  return files;
}

/** Cuts the layers into stretches that have one value in each. A stretch ends where the next one starts. */
export function stretches(family: Family, layers: [countries: Row[], networks: Row[], services: Row[]]) {
  const sorted = layers.map((ranges) => ranges.filter((range) => range.family === family).sort((a, b) => (a.first < b.first ? -1 : 1)));
  const end = 1n << BigInt(digits[family] * 4);
  /* A Set would hash a BigInt by its low 64 bits, which are zero in most IPv6 prefixes. */
  const edges = [0n, ...sorted.flatMap((ranges) => ranges.flatMap(({ first, last }) => [first, last + 1n]))]
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .filter((edge, index, all) => edge !== all[index - 1] && edge !== end);
  const at = sorted.map(() => 0);
  const rows: LookupRow[] = [];
  for (const start of edges) {
    const values = sorted.map((ranges, layer) => {
      while (at[layer] < ranges.length && ranges[at[layer]].last < start) at[layer] += 1;
      const range = ranges[at[layer]];
      return range && range.first <= start ? range.value : null;
    });
    if (!rows.length || values.some((value, layer) => value !== rows.at(-1)![layer + 1])) rows.push([hex(family, start), ...values] as LookupRow);
  }
  return rows;
}

/**
 * An index of the first address of each chunk, and the chunks. A reader needs the index and one chunk for any address.
 * A chunk names the networks in it, so that its rows only carry their AS numbers.
 */
export function lookupFiles(layers: [countries: Row[], networks: Row[], services: Row[]], networkNames: Map<string, string>, carriers: Owner[]) {
  const owner = ownerOf(carriers);
  const files = new Map<string, string>();
  const index: LookupIndex = { 4: [], 6: [] };
  for (const family of [4, 6] as const) {
    const rows = stretches(family, layers);
    for (let start = 0; start < rows.length; start += chunkSize) {
      const chunk = rows.slice(start, start + chunkSize);
      index[family].push(chunk[0][0]);
      const networks = Object.fromEntries(chunk.flatMap(([, , asn]) => (asn ? [[asn, { name: networkNames.get(asn)!, carrier: owner.get(asn) }]] : [])));
      files.set(`lookup/${family}-${chunk[0][0]}.json`, JSON.stringify({ networks, rows: chunk } satisfies LookupChunk));
    }
  }
  files.set('lookup/index.json', JSON.stringify(index));
  return files;
}
