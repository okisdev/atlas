import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { download } from '../download.ts';
import { cache } from '../paths.ts';
import { parseAddress, type Range } from './ranges.ts';

export interface Row extends Range {
  value: string;
}
/** Names the release of this repository that holds the tables, and their digests. */
export interface Snapshot {
  release: string;
  files: Record<'country' | 'network' | 'holder', string>;
}

/** Names the release that holds the table of places, which changes once a month. */
export interface PlaceSnapshot {
  release: string;
  /** How many stretches each family has, to notice a table that lost a part. */
  rows: Record<4 | 6, number>;
  files: Record<'place', string>;
}

/** Names the release that holds the table of stores, and the crawls that they come from. */
export interface StoreSnapshot {
  release: string;
  crawls: Record<string, string>;
  /** How many stores each brand has, to notice one that lost a part. */
  totals: Record<string, number>;
  files: Record<'store', string>;
}

const extensions = { country: 'csv', network: 'csv', holder: 'csv', place: 'jsonl', store: 'jsonl' };
type Table = keyof typeof extensions;

const release = 'https://github.com/okisdev/atlas/releases/download';

export const digest = (content: Buffer) => createHash('sha256').update(content).digest('hex');
export const cacheFile = (name: Table, sha256: string) => join(cache, `${name}-${sha256}.${extensions[name]}.gz`);

/** Reads the first columns of a table as ranges with the value of the third. */
export function readTable(text: string) {
  const rows: Row[] = [];
  for (const line of text.split('\n')) {
    if (!line) continue;
    const [start, end, value] = line.split(',', 3);
    const [first, last] = [parseAddress(start), parseAddress(end)];
    if (!first || first.family !== last?.family || first.value > last.value || !value)
      throw new Error(`Not a range: ${line}`);
    rows.push({ family: first.family, first: first.value, last: last.value, value });
  }
  return rows;
}

/** The name behind each AS number of the network table. */
export function readNames(text: string) {
  const names = new Map<string, string>();
  for (const line of text.split('\n')) {
    const [, , asn] = line.split(',', 3);
    if (!asn || names.has(asn)) continue;
    const name = line.split(',').slice(3).join(',');
    names.set(asn, name.startsWith('"') ? name.slice(1, -1).replaceAll('""', '"') : name);
  }
  return names;
}

/** A pinned table, from the cache or the release that holds it. */
export async function openTable<Name extends Table>(
  { release: tag, files }: { release: string; files: Record<Name, string> },
  name: Name,
) {
  const file = cacheFile(name, files[name]);
  let content = existsSync(file) ? readFileSync(file) : undefined;
  if (!content || digest(content) !== files[name]) {
    content = await download(`${release}/${tag}/${name}.${extensions[name]}.gz`);
    if (digest(content) !== files[name]) throw new Error(`${tag}: ${name} does not match its digest`);
    mkdirSync(cache, { recursive: true });
    writeFileSync(file, content);
  }
  return gunzipSync(content).toString('utf8');
}
