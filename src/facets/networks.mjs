import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { mergeRanges, networkFile, parseNetwork, toNetworks } from '../networks.mjs';

/** Reads the networks of countries and services, keyed by the path of their file. */
export function loadNetworks(directory, { fail }) {
  const networks = new Map();
  if (!existsSync(directory)) return networks;
  for (const file of ['countries', 'services'].flatMap((kind) => readdirSync(join(directory, kind)).sort().map((name) => `${kind}/${name}`))) {
    const where = `source/networks/${file}`;
    if (!file.endsWith('.txt')) {
      fail(`${where}: only .txt files belong here`);
      continue;
    }
    const text = readFileSync(join(directory, file), 'utf8');
    const values = text.split('\n').slice(0, -1);
    const ranges = values.map(parseNetwork);
    if (!values.length || ranges.includes(undefined)) fail(`${where}: needs one canonical network on each line`);
    else if (networkFile(toNetworks(mergeRanges(ranges))) !== text) fail(`${where}: must be sorted and hold the fewest networks`);
    networks.set(file.slice(0, -'.txt'.length), values);
  }
  return networks;
}
