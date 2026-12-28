import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Checks, isOfficialSource, isText } from './directory/validation.ts';

/** Someone else's data that the published files or a review build on. */
export interface Upstream {
  name: string;
  url: string;
  license: string;
  use: string;
  /** What the addresses that the commands read start with. Empty when it was read by hand. */
  reads: string[];
}

export function loadUpstreams(directory: string, { fail, keys }: Checks): Upstream[] {
  const upstreams: Upstream[] = JSON.parse(readFileSync(join(directory, 'sources.json'), 'utf8'));
  for (const [index, upstream] of upstreams.entries()) {
    const where = `sources ${upstream?.name ?? index}`;
    if (!keys(upstream, ['name', 'url', 'license', 'use', 'reads'], where)) continue;
    const { name, url, license, use, reads } = upstream;
    if (![name, license, use].every(isText)) fail(`${where}: name, license and use are each required as one line`);
    if (!isOfficialSource(url)) fail(`${where}: url must be an https address`);
    if (!Array.isArray(reads) || !reads.every(isOfficialSource)) fail(`${where}: reads must list https addresses`);
  }
  return upstreams;
}
