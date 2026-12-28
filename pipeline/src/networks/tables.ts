import type { Carrier, LookupChunk, LookupRow } from '../formats.ts';
import { digits, hex, tableFiles } from './files.ts';
import type { AsHolder } from './holders.ts';
import { type Family, mergeRanges, networkFile, toNetworks } from './ranges.ts';
import type { Row } from './snapshot.ts';

type Owner = Pick<Carrier, 'id' | 'asns'>;

const chunkSize = 2000;

const ownerOf = (carriers: Owner[]) =>
  new Map(carriers.flatMap(({ id, asns }) => asns.map((asn) => [String(asn), id])));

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
export function networkFiles(
  countries: Row[],
  networks: Row[],
  carriers: Owner[],
  isTerritory: (region: string) => boolean,
) {
  const files = new Map<string, string>();
  const owner = ownerOf(carriers);
  for (const [kind, groups] of [
    [
      'countries',
      group(countries, ({ value }) => (isTerritory(value.toLowerCase()) ? value.toLowerCase() : undefined)),
    ],
    ['carriers', group(networks, ({ value }) => owner.get(value))],
  ] as const) {
    for (const [id, ranges] of groups) files.set(`${kind}/${id}.txt`, networkFile(toNetworks(mergeRanges(ranges))));
  }
  return files;
}

/** Cuts the layers into stretches that have one value in each. A stretch ends where the next one starts. */
export function stretches(family: Family, layers: [countries: Row[], networks: Row[], services: Row[]]) {
  const sorted = layers.map((ranges) =>
    ranges.filter((range) => range.family === family).sort((a, b) => (a.first < b.first ? -1 : 1)),
  );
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
    if (!rows.length || values.some((value, layer) => value !== rows.at(-1)![layer + 1]))
      rows.push([hex(family, start), ...values] as LookupRow);
  }
  return rows;
}

/** The chunks behind `/ip/`. A chunk names the networks in it, so that its rows only carry their AS numbers. */
export function lookupFiles(
  layers: [countries: Row[], networks: Row[], services: Row[]],
  holders: Map<string, AsHolder>,
  carriers: Owner[],
) {
  const owner = ownerOf(carriers);
  /* A listed carrier sells connections, whatever else its company does. */
  const holderOf = (asn: string) => {
    const { name, kind } = holders.get(asn)!;
    const carrier = owner.get(asn);
    return { name, kind: carrier ? 'isp' : kind, carrier } satisfies LookupChunk['networks'][string];
  };
  const chunks = ([4, 6] as const).flatMap((family) => {
    const rows = stretches(family, layers);
    return Array.from({ length: Math.ceil(rows.length / chunkSize) }, (_, index) => {
      const chunk = rows.slice(index * chunkSize, (index + 1) * chunkSize);
      const networks = Object.fromEntries(chunk.flatMap(([, , asn]) => (asn ? [[asn, holderOf(asn)]] : [])));
      return { family, content: { networks, rows: chunk } satisfies Omit<LookupChunk, 'version'> };
    });
  });
  return tableFiles('lookup', chunks);
}
