import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isCarrierRegion } from '../src/facets/carriers.mjs';
import { loadSource } from '../src/load.mjs';
import { networkFiles } from '../src/tables.mjs';
import { openSnapshot, readTable } from './networks.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, '.networks', 'latest');

const { brands: { carriers } } = loadSource(join(root, 'source'));
const snapshot = await openSnapshot();
const [countries, networks] = [snapshot.country, snapshot.network].map(readTable);
const files = networkFiles(countries, networks, carriers, isCarrierRegion);
if (files.get('countries/cn.txt') !== readFileSync(join(root, 'source/networks/countries/cn.txt'), 'utf8')) {
  throw new Error('source/networks/countries/cn.txt does not come from the snapshot. Run node scripts/networks.mjs.');
}

rmSync(output, { recursive: true, force: true });
for (const [path, content] of files) {
  mkdirSync(dirname(join(output, path)), { recursive: true });
  writeFileSync(join(output, path), content);
}
console.log(`${files.size} files of networks.`);
