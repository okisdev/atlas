import { createHash } from 'node:crypto';
import { streets } from '../tile-archive.ts';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { published } from '../paths.ts';
import type { JpRailIndex, RailIndex, RailNetwork, RailWindow } from '../formats.ts';

const root = fileURLToPath(new URL('../../../web/.cloudflare/output/v1/workers/default/assets/', import.meta.url));
const assets = readdirSync(root, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
const dir = join(published, 'catalog/rail');
const read = <T>(path: string): T => JSON.parse(readFileSync(join(dir, path + '.json'), 'utf8'));
if (assets.length > 20000) throw new Error('Review the public file budget before deployment');
const assembled = createHash('sha256');
for (let off = 0; off < streets.bytes; off += streets.chunk)
  assembled.update(readFileSync(join(root, 'latest', streets.file(off / streets.chunk))));
if (assembled.digest('hex') !== streets.digest) throw new Error('Incomplete street map');
const index = read<RailIndex>('editions');
const net = read<RailNetwork>('network');
const check = (path: string, base = 'rail') => {
  const file = 'catalog/' + base + '/' + path + '.json';
  const dest = join(root, 'latest', file);
  const bytes = statSync(dest).size;
  if (!bytes || bytes > 14 * 1024 * 1024 || !readFileSync(join(published, file)).equals(readFileSync(dest)))
    throw new Error('Incomplete or oversized rail asset: ' + file);
};
for (const region of ['sg', 'hk']) {
  for (const entry of readdirSync(join(published, 'catalog/transit', region), {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile()) continue;
    const file = relative(join(published, 'catalog/transit', region), join(entry.parentPath, entry.name));
    check(file.replace(/\.json$/, ''), 'transit/' + region);
  }
}
const jpIndex = JSON.parse(readFileSync(join(published, 'catalog/jp-rail/index.json'), 'utf8')) as JpRailIndex;
if (
  jpIndex.counts.operators < 150 ||
  jpIndex.counts.stations < 9000 ||
  Object.keys(jpIndex.prefectures).length !== 47 ||
  (jpIndex.counts.tracks ?? 0) < 80000 ||
  (jpIndex.counts.services ?? 0) < 400 ||
  (jpIndex.counts.scheduledFeeds ?? 0) < 10 ||
  (jpIndex.counts.scheduledTrips ?? 0) < 8000 ||
  (jpIndex.counts.farePairs ?? 0) < 12000 ||
  (jpIndex.counts.exits ?? 0) < 4000 ||
  (jpIndex.counts.walks ?? 0) < 400 ||
  (jpIndex.counts.indoorHubs ?? 0) < 20
)
  throw new Error('Incomplete Japan rail catalog');
for (const entry of readdirSync(join(published, 'catalog/jp-rail'), { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const file = relative(join(published, 'catalog/jp-rail'), join(entry.parentPath, entry.name));
  check(file.replace(/\.json$/, ''), 'jp-rail');
}
for (const file of ['editions', 'network', 'overview', 'locations', 'relations', ...net.cells.map((c) => c.file)])
  check(file);
if (!net.lines.length || !net.cells.length || net.tracks !== net.cells.reduce((a, c) => a + c.total, 0))
  throw new Error('Incomplete physical network');
for (const { version, trips, calls } of index.editions) {
  const dir = version + '/';
  const coverage = read<Record<string, number>>(dir + 'coverage');
  if ((coverage.inferred ?? 0) + (coverage.relation ?? 0) + (coverage.missing ?? 0) !== calls - trips)
    throw new Error('Unaccounted railway intervals');
  const windows = read<RailWindow[]>(dir + 'traffic');
  if (
    new Set(windows.map((window) => window.hour)).size !== 12 ||
    windows.some((window) => window.count < 1 || window.hour % 2 || window.hour < 0 || window.hour >= 24)
  )
    throw new Error('Missing rail replay data');
  if (!coverage.complete || coverage.complete < trips * 0.65 || coverage.missing > (calls - trips) * 0.12)
    throw new Error('Review path coverage before publishing');
  for (const file of ['schedule', 'stations', 'traffic', 'coverage', ...windows.map((w) => w.file)]) check(dir + file);
  for (let i = 0; i < 32; i++) for (const group of ['train', 'paths', 'board']) check(dir + group + '-' + i);
  console.log(
    version,
    trips,
    'trips',
    coverage.complete,
    'complete paths',
    coverage.missing,
    'missing intervals',
    windows.length,
    'replay windows',
  );
}
console.log(assets.length, 'public files,', net.tracks, 'rail tracks.');
