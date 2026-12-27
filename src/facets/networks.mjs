import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { mergeRanges, networkFile, parseNetwork, toNetworks } from '../networks.mjs';

/** Reads the networks each service publishes, keyed by the path of their file. */
export function loadNetworks(directory, { fail }) {
  const networks = new Map();
  if (!existsSync(directory)) return networks;
  for (const file of readdirSync(join(directory, 'services')).sort()) {
    const where = `source/networks/services/${file}`;
    if (!file.endsWith('.txt')) {
      fail(`${where}: only .txt files belong here`);
      continue;
    }
    const text = readFileSync(join(directory, 'services', file), 'utf8');
    const values = text.split('\n').slice(0, -1);
    const ranges = values.map(parseNetwork);
    if (!values.length || ranges.includes(undefined)) fail(`${where}: needs one canonical network on each line`);
    else if (networkFile(toNetworks(mergeRanges(ranges))) !== text) fail(`${where}: must be sorted and hold the fewest networks`);
    networks.set(`services/${file.slice(0, -'.txt'.length)}`, values);
  }
  return networks;
}
