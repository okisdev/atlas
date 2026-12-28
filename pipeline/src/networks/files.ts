import { createHash } from 'node:crypto';
import type { LookupIndex } from '../formats.ts';
import type { Family } from './ranges.ts';

export const digits = { 4: 8, 6: 32 };
export const hex = (family: Family, value: bigint) => value.toString(16).padStart(digits[family], '0');

/**
 * An index of the first address of each chunk, and the chunks. Both carry one version, so a reader can tell when a chunk
 * was cut for another index. It covers only the cuts, so an edit inside a chunk leaves the other files as they are.
 */
export function tableFiles(
  folder: string,
  chunks: { family: Family; content: { rows: [string, ...unknown[]][] } }[],
  notice?: string,
) {
  const index: LookupIndex = { version: '', ...(notice ? { notice } : {}), 4: [], 6: [] };
  for (const { family, content } of chunks) index[family].push(content.rows[0][0]);
  index.version = createHash('sha256')
    .update(JSON.stringify([index[4], index[6]]))
    .digest('hex')
    .slice(0, 12);
  const files = new Map(
    chunks.map(({ family, content }) => [
      `${folder}/${family}-${content.rows[0][0]}.json`,
      JSON.stringify({ version: index.version, ...content }),
    ]),
  );
  files.set(`${folder}/index.json`, JSON.stringify(index));
  return files;
}
