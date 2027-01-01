import { program, replace } from '@okisdev/foundation/node';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { RailFeed } from '../formats.ts';
import { data } from '../paths.ts';
import { isDate } from '../directory/validation.ts';
import { railFeeds } from '../publish/rail.ts';
import { importRail } from './rail.ts';
import { railStations } from '../rail-stations.ts';
import { loadSource } from '../load.ts';
const repo = 'wensimehrp/chinese-railway-gtfs';

interface Release {
  tag_name: string;
  assets: { name: string; digest: string; size: number }[];
}
export function candidate({ tag_name: tag, assets }: Release, previous: RailFeed, today: string) {
  if (!/^gtfs-\d{8}-\d{6}$/.test(tag)) throw new Error('Unrecognized GTFS release');
  const version = tag.slice(5, 13).replace(/^(....)(..)(..)$/, '$1-$2-$3');
  if (!isDate(version) || version < previous.version || version > today) throw new Error('Invalid GTFS release date');
  const file = assets.find((f) => f.name === 'output_gtfs.zip');
  if (
    !file ||
    !/^sha256:[a-f0-9]{64}$/.test(file.digest) ||
    !Number.isSafeInteger(file.size) ||
    file.size < 100000 ||
    file.size > 256 * 1024 * 1024
  )
    throw new Error('Missing or invalid railway digest');
  if (version === previous.version) {
    if (file.digest !== 'sha256:' + previous.digest || tag !== previous.tag)
      throw new Error('A published railway release changed');
    return;
  }
  return { tag, version, file };
}
export function checkCoverage(feed: RailFeed, prior: RailFeed) {
  const codes = new Set(feed.stops.map((s) => s.code));
  const active = feed.trips.filter((t) => feed.days[t.service].includes(feed.version)).length;
  if (
    prior.stops.filter((s) => codes.has(s.code)).length < prior.stops.length * 0.9 ||
    feed.trips.length < prior.trips.length * 0.8 ||
    active < 8000 ||
    feed.stops.filter((s) => s.position).length < feed.stops.length * 0.9
  )
    throw new Error('Review the new timetable before publishing it');
}
async function update() {
  const prior = railFeeds()[0];
  const release: Release = JSON.parse(
    (
      await program('gh', ['api', `repos/${repo}/releases/latest`], {
        grants: ['GH_TOKEN'],
        within: 30000,
        limit: 1024 * 1024,
      })
    ).text(),
  );
  const change = candidate(release, prior, new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10));
  if (!change) {
    console.log('The pinned rail timetable is current.');
    return;
  }
  const { tag, version, file } = change;
  const output = join(data, 'generated', 'rail', version + '.json.gz');
  const pathDir = join(data, 'generated', 'rail-paths', version);
  if (existsSync(output) || existsSync(pathDir)) throw new Error('Rail edition already exists');
  const tmp = mkdtempSync(join(tmpdir(), 'atlas-rail-'));
  try {
    await program('gh', ['release', 'download', tag, '--repo', repo, '--pattern', file.name, '--dir', tmp], {
      grants: ['GH_TOKEN'],
      within: 180000,
      limit: 1024 * 1024,
    });
    const bytes = readFileSync(join(tmp, file.name));
    if (bytes.length !== file.size || 'sha256:' + createHash('sha256').update(bytes).digest('hex') !== file.digest)
      throw new Error('Invalid railway archive');
    const coordinates = await program(
      'gh',
      ['api', `repos/${repo}/contents/coordinates.csv?ref=${tag}`, '-H', 'Accept: application/vnd.github.raw+json'],
      { grants: ['GH_TOKEN'], within: 45000, limit: 2 * 1024 * 1024 },
    );
    await replace(join(tmp, 'coordinates.csv'), coordinates.stdout);
    await importRail(tag, tmp);
    const feed: RailFeed = JSON.parse(gunzipSync(readFileSync(output)).toString());
    checkCoverage(feed, prior);
    const source = loadSource(data);
    const stations = railStations(feed.stops, source.stations.all, source.subjects.cities);
    const list = join(tmp, 'stations.json');
    await replace(list, JSON.stringify(stations));
    await program('uv', ['run', 'web/rail-paths.py', version, '--stations', list], {
      within: 1200000,
      limit: 1024 * 1024,
    });
    if (!existsSync(join(pathDir, 'coverage.json.gz'))) throw new Error('Rail route matching did not finish');
    console.log(`Verified railway release ${tag}.`);
  } catch (error) {
    rmSync(output, { force: true });
    rmSync(pathDir, { force: true, recursive: true });
    throw error;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
if (import.meta.main) await update();
