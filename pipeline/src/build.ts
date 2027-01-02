import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { isTerritory } from './directory/territories.ts';
import { loadSource } from './load.ts';
import { openTable, type PlaceSnapshot, type Snapshot, type StoreSnapshot } from './networks/snapshot.ts';
import { data, page, published } from './paths.ts';
import { organizationFiles } from './organizations.ts';
import { buildArtifacts } from './publish/artifacts.ts';
import { mapFiles } from './publish/map.ts';
import { buildNetworks } from './publish/networks.ts';
import { buildNumbers } from './publish/numbers.ts';
import { buildPage } from './publish/page.ts';
import { transitFiles } from './publish/transit.ts';
import { railFiles } from './publish/rail.ts';
import { jpRailFiles } from './publish/jp-rail.ts';
import { stationFiles } from './stations.ts';
import { readStores, storeFiles } from './stores.ts';

type Files = Map<string, string | Buffer>;

const pathsIn = (directory: string) =>
  (existsSync(directory) ? readdirSync(directory, { recursive: true, withFileTypes: true }) : [])
    .filter((entry) => !entry.isDirectory())
    .map((entry) => relative(directory, join(entry.parentPath, entry.name)).split(sep).join('/'));

/** Makes the directory hold exactly these files. */
export function writeFiles(directory: string, files: Files) {
  for (const path of pathsIn(directory)) if (!files.has(path)) rmSync(join(directory, path));
  for (const [path, content] of files) {
    const file = join(directory, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
}

/** The files that are missing, different or not part of the build. */
export function staleFiles(directory: string, files: Files) {
  const strays = pathsIn(directory).filter((path) => !files.has(path));
  const stale = [...files].filter(([path, content]) => {
    const file = join(directory, path);
    return !existsSync(file) || !readFileSync(file).equals(Buffer.from(content));
  });
  return [...stale.map(([path]) => path), ...strays];
}

async function build(check: boolean) {
  const source = loadSource(data);
  const pinned = (name: string) => JSON.parse(readFileSync(join(data, `generated/networks/${name}.json`), 'utf8'));
  const snapshot: Snapshot = pinned('snapshot');
  const placed: PlaceSnapshot = pinned('places');
  const chains: StoreSnapshot = JSON.parse(readFileSync(join(data, 'generated/stores.json'), 'utf8'));
  const [country, network, holder, place, store] = await Promise.all([
    openTable(snapshot, 'country'),
    openTable(snapshot, 'network'),
    openTable(snapshot, 'holder'),
    openTable(placed, 'place'),
    openTable(chains, 'store'),
  ]);
  const stores = readStores(store, source.directory.brands, isTerritory);
  const files: Files = new Map([
    ...mapFiles(source, stores),
    ...transitFiles(source.stations.all),
    ...railFiles(source.stations.all, source.subjects.cities),
    ...jpRailFiles(source.stations.all),
    ...storeFiles(stores),
    ...buildArtifacts(source),
    ...buildNumbers(source),
    ...Object.entries(source.organizations).flatMap(([name, entries]) => [...organizationFiles(name, entries)]),
    ...stationFiles(source.stations),
    ...buildNetworks(source, { country, network, holder, place }),
  ]);
  const pageText = JSON.stringify(buildPage(source, stores, files));
  if (check) {
    const stale = staleFiles(published, files).map((path) => `latest/${path}`);
    if (!existsSync(page) || readFileSync(page, 'utf8') !== pageText) stale.push('page.json');
    for (const path of stale) console.error(`out of date: dist/${path}`);
    if (stale.length) throw new Error('Rebuild dist/ with pnpm build.');
  } else {
    writeFiles(published, files);
    writeFileSync(page, pageText);
  }

  const { lists, unclassified } = source.routing;
  if (unclassified.length) {
    console.log(`Names in service lists that no brand claims (${unclassified.length}):`);
    for (const name of unclassified) console.log(`  ${name}`);
  }
  const { owners, brands } = source.directory;
  console.log(
    `${lists.length} lists, ${brands.length} brands, ${owners.length} owners, ${brands.flatMap(({ domains }) => domains).length} domains, ${files.size} files.`,
  );
}

if (import.meta.main) {
  try {
    await build(process.argv.includes('--check'));
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
