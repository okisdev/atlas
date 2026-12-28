import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { loadSource } from './load.ts';
import { openTable, type Snapshot } from './networks/snapshot.ts';
import { data, dist } from './paths.ts';
import { buildArtifacts } from './publish/artifacts.ts';
import { buildNetworks } from './publish/networks.ts';

type Files = Map<string, string | Buffer>;

const pathsIn = (directory: string) => (existsSync(directory) ? readdirSync(directory, { recursive: true, withFileTypes: true }) : [])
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
  const snapshot: Snapshot = JSON.parse(readFileSync(join(data, 'networks/snapshot.json'), 'utf8'));
  const [country, network] = await Promise.all([openTable(snapshot, 'country'), openTable(snapshot, 'network')]);
  const files: Files = new Map([...buildArtifacts(source), ...buildNetworks(source, { country, network })]);
  if (check) {
    const stale = staleFiles(dist, files);
    for (const path of stale) console.error(`out of date: dist/${path}`);
    if (stale.length) throw new Error('Rebuild dist/ with pnpm build.');
  } else writeFiles(dist, files);

  if (source.unclassified.length) {
    console.log(`Names in service lists that no service claims (${source.unclassified.length}):`);
    for (const name of source.unclassified) console.log(`  ${name}`);
  }
  const { owners, services } = source.catalog;
  console.log(`${source.lists.length} lists, ${services.length} services, ${owners.length} owners, ${source.domainCount} domains, ${files.size} files.`);
}

if (import.meta.main) {
  try {
    await build(process.argv.includes('--check'));
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
