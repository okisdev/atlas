import { trafficFiles } from './rail-traffic.ts';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { isDate } from '../directory/validation.ts';
import { railStations } from '../rail-stations.ts';
import { railDay, railShard } from '../rail-calendar.ts';
import type { RailFeed, Station, PageCity, RailStation, RailTrip, RailSchedule, RailIndex } from '../formats.ts';
import { data } from '../paths.ts';

export function railFeeds() {
  const folder = join(data, 'generated', 'rail');
  const files = readdirSync(folder)
    .filter((name) => name.endsWith('.json.gz'))
    .sort()
    .reverse();
  if (!files.length) throw new Error('Missing railway editions');
  return files.map((file) => {
    const source: RailFeed = JSON.parse(
      gunzipSync(readFileSync(join(folder, file)), { maxOutputLength: 32 * 1024 * 1024 }).toString(),
    );
    if (
      file !== source.version + '.json.gz' ||
      !isDate(source.version) ||
      source.version < source.start ||
      source.version > source.end ||
      ![source.digest, source.coordinatesDigest].every((h) => /^[a-f0-9]{64}$/.test(h)) ||
      !source.trips.length ||
      !source.stops.length
    )
      throw new Error(`Invalid railway edition: ${file}`);
    return source;
  });
}

function timetable(files: Map<string, string>, feed: RailFeed, stations: RailStation[], from: string, until: string) {
  const dir = 'catalog/rail/' + feed.version + '/';
  const numbers: Record<string, string[]> = {};
  const days: RailFeed['days'] = {};
  for (const [service, values] of Object.entries(feed.days))
    days[service] = values.filter((d) => d >= from && d <= until);
  const stationIds = new Map(stations.flatMap((station) => station.codes.map((code) => [code, station.id] as const)));
  const boards = new Map<string, RailTrip[]>();
  for (const trip of feed.trips) {
    for (const name of new Set(trip.numbers)) (numbers[name] ??= []).push(trip.id);
    const shards = new Set(trip.stops.map(([code]) => railShard(stationIds.get(code)!)));
    for (const shard of shards) {
      const group = boards.get(shard) ?? [];
      group.push(trip);
      boards.set(shard, group);
    }
  }
  for (const [part, groups] of [
    ['board', boards],
    ['train', Map.groupBy(feed.trips, (t) => railShard(t.id))],
  ] as const) {
    for (const [name, trips] of groups) files.set(dir + part + '-' + name + '.json', JSON.stringify(trips));
  }
  files.set(dir + 'schedule.json', JSON.stringify({ version: feed.version, numbers, days } satisfies RailSchedule));
}

// The national renumbering took effect before the first January feed was published.
function begins(feed: RailFeed) {
  if (feed.version === '2026-12-20') return feed.start;
  if (feed.version === '2027-01-01') return '2026-12-28';
  return feed.version;
}

export function railFiles(directory: Station[], cities: PageCity[]) {
  const files = new Map<string, string>();
  const feeds = railFeeds();
  const editions = feeds.map((feed, index) => {
    const { trips, stops, days, rejected, ...source } = feed;
    const from = begins(feed);
    const limit = index ? railDay(begins(feeds[index - 1]), -1) : source.end;
    const until = limit < source.end ? limit : source.end;
    if (from > until || from < source.start) throw new Error('Overlapping railway editions');
    const codes = new Set(stops.map((s) => s.code));
    const stations = railStations(stops, directory, cities);
    const published = stations.flatMap((s) => s.codes);
    if (
      published.length !== codes.size ||
      new Set(published).size !== codes.size ||
      published.some((code) => !codes.has(code)) ||
      new Set(stations.map((s) => s.id)).size !== stations.length
    )
      throw new Error('Unresolved station identities');
    files.set(`catalog/rail/${source.version}/stations.json`, JSON.stringify(stations));
    for (const trip of trips) {
      if (
        !days[trip.service]?.length ||
        trip.stops.length < 2 ||
        trip.stops.some(
          ([code, a, d], i) =>
            !codes.has(code) ||
            !Number.isInteger(a) ||
            !Number.isInteger(d) ||
            a > d ||
            a < (trip.stops[i - 1]?.[2] ?? 0),
        )
      )
        throw new Error(`Invalid timetable for ${trip.id}`);
    }
    timetable(files, feed, stations, from, until);
    for (const prefix of ['coverage', ...Array.from({ length: 32 }, (_, i) => 'paths-' + i)]) {
      const file = prefix + '.json';
      const paths = gunzipSync(readFileSync(join(data, 'generated/rail-paths', source.version, file + '.gz')), {
        maxOutputLength: 14 * 1024 * 1024,
      });
      files.set('catalog/rail/' + source.version + '/' + file, paths.toString());
    }
    trafficFiles(feed, files);
    return {
      ...source,
      from,
      until,
      stops: stops.length,
      located: stops.filter((s) => s.position).length,
      trips: trips.length,
      calls: trips.reduce((sum, t) => sum + t.stops.length, 0),
      excluded: rejected.length,
    };
  });
  files.set(
    'catalog/rail/editions.json',
    JSON.stringify({ agency: 'CR', timezone: 'Asia/Shanghai', editions } satisfies RailIndex),
  );
  const folder = join(data, 'generated', 'rail-network');
  for (const file of readdirSync(folder).sort()) {
    if (!/^[a-z]+(-[0-9]+)?\.json\.gz$/.test(file)) throw new Error('Unexpected railway layer file: ' + file);
    const content = gunzipSync(readFileSync(join(folder, file)), { maxOutputLength: 14 * 1024 * 1024 });
    files.set('catalog/rail/' + file.slice(0, -3), content.toString());
  }
  if (!files.has('catalog/rail/network.json')) throw new Error('Missing railway network');
  return files;
}
