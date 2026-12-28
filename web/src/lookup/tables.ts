import type { LookupChunk, LookupIndex, LookupRow, NetworkKind, Place, PlaceChunk } from 'atlas-pipeline/formats';
import type { Address, Span } from './address.ts';

/** Reads a file of the address tables by its name, or gives nothing when it is missing. */
export type ReadTable = <T>(name: string) => Promise<T | undefined>;

/** Who has an address. */
export interface Holder {
  country: string | null;
  asn: number | null;
  network: string | null;
  kind: NetworkKind | null;
  carrier: string | null;
  service: string | null;
}

/** The position of the last entry that starts at or before the key. The first entry of a table starts at zero. */
function lastBefore<T>(entries: T[], start: (entry: T) => string, key: string): number {
  let low = 0;
  let high = entries.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (start(entries[middle]) <= key) low = middle;
    else high = middle - 1;
  }
  return low;
}
const itself = (start: string) => start;
const startOf = ([start]: LookupRow) => start;

function holderOf([, country, asn, service]: LookupRow, { networks }: LookupChunk): Holder {
  const network = asn ? networks[asn] : undefined;
  return {
    country,
    asn: asn ? Number(asn) : null,
    network: network?.name ?? null,
    kind: network?.kind ?? null,
    carrier: network?.carrier ?? null,
    service,
  };
}

async function chunkAt<Chunk>({ family, key }: Address, read: ReadTable): Promise<Chunk | undefined> {
  const index = await read<LookupIndex>('index');
  return index && read<Chunk>(`${family}-${index[family][lastBefore(index[family], itself, key)]}`);
}

/**
 * Where an address is thought to be. The table of places is wrong about the country of many networks that span several,
 * so a place counts only in the country that the address tables name.
 */
export async function placeAt(address: Address, country: string | null, read: ReadTable): Promise<Place | undefined> {
  const chunk = country ? await chunkAt<PlaceChunk>(address, read) : undefined;
  const at = chunk?.rows[lastBefore(chunk.rows, ([start]) => start, address.key)][1];
  const place = typeof at === 'number' ? chunk!.places[at] : undefined;
  return place?.country === country ? place : undefined;
}

export async function holderAt(address: Address, read: ReadTable): Promise<Holder | undefined> {
  const { key } = address;
  const chunk = await chunkAt<LookupChunk>(address, read);
  return chunk && holderOf(chunk.rows[lastBefore(chunk.rows, startOf, key)], chunk);
}

/** A holder within a span, with the first of its addresses there and how many it has. */
export interface Share extends Holder {
  first: string;
  size: number;
}
/** Files that one unfinished address may ask for. */
const MOST = 14;

/** Who has the addresses of a span, from the most to the fewest. A span over too many files is `wide`. */
export async function holdersIn({ family, first, last }: Span, read: ReadTable): Promise<Share[] | 'wide' | undefined> {
  const index = await read<LookupIndex>('index');
  if (!index) return;
  const starts = index[family].slice(
    lastBefore(index[family], itself, first),
    lastBefore(index[family], itself, last) + 1,
  );
  if (starts.length > MOST) return 'wide';
  const chunks = await Promise.all(starts.map((start) => read<LookupChunk>(`${family}-${start}`)));
  if (chunks.includes(undefined)) return;
  const value = (key: string) => Number(`0x${key}`);
  const shares = new Map<string, Share>();
  const rows = (chunks as LookupChunk[]).flatMap((chunk) => chunk.rows.map((row) => ({ row, chunk })));
  for (let at = lastBefore(rows, ({ row }) => row[0], first); at < rows.length && rows[at].row[0] <= last; at++) {
    const { row, chunk } = rows[at];
    if (!row[1] && !row[2]) continue;
    const start = row[0] < first ? first : row[0];
    const next = rows[at + 1]?.row[0];
    const end = next === undefined || next > last ? value(last) + 1 : value(next);
    const name = row.slice(1).join(' ');
    const share = shares.get(name) ?? { ...holderOf(row, chunk), first: start, size: 0 };
    share.size += end - value(start);
    shares.set(name, share);
  }
  return [...shares.values()].sort((a, b) => b.size - a.size);
}

/** Writes a key of the tables as an address. */
export function addressOf(key: string): string {
  if (key.length === 8)
    return key
      .match(/../g)!
      .map((part) => Number.parseInt(part, 16))
      .join('.');
  return new URL(`http://[${key.match(/.{4}/g)!.join(':')}]`).hostname.slice(1, -1);
}
