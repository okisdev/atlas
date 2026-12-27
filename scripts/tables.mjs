import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isCarrierRegion } from '../src/facets/carriers.mjs';
import { loadSource } from '../src/load.mjs';
import { lookupFiles, networkFiles } from '../src/tables.mjs';
import { openSnapshot, rangesOf, readNames, readTable } from './networks.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, '.networks', 'latest');

const { brands: { carriers }, networks: published } = loadSource(join(root, 'source'));
const snapshot = await openSnapshot();
const [countries, networks] = [snapshot.country, snapshot.network].map(readTable);
const files = networkFiles(countries, networks, carriers, isCarrierRegion);
if (files.get('countries/cn.txt') !== readFileSync(join(root, 'source/networks/countries/cn.txt'), 'utf8')) {
  throw new Error('source/networks/countries/cn.txt does not come from the snapshot. Run node scripts/networks.mjs.');
}

const services = [...published].filter(([path]) => path.startsWith('services/')).flatMap(([path, values]) =>
  rangesOf(values, path).map((range) => ({ ...range, value: path.slice('services/'.length) })));
const territories = countries.filter(({ value }) => isCarrierRegion(value.toLowerCase())).map((range) => ({ ...range, value: range.value.toLowerCase() }));
for (const [path, content] of lookupFiles([territories, networks, services], readNames(snapshot.network), carriers)) files.set(path, content);

rmSync(output, { recursive: true, force: true });
for (const [path, content] of files) {
  mkdirSync(dirname(join(output, path)), { recursive: true });
  writeFileSync(join(output, path), content);
}
console.log(`${files.size} files of networks.`);
