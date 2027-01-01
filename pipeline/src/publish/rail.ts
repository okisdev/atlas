import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { isDate } from '../directory/validation.ts';
import { railStations } from '../rail-stations.ts';
import type { RailFeed, Station, PageCity } from '../formats.ts';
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

export function railFiles(directory: Station[], cities: PageCity[]) {
  const files = new Map<string, string>();
  const editions = railFeeds().map(({ trips, stops, days, rejected, ...source }) => {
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
    return {
      ...source,
      stops: stops.length,
      located: stops.filter((s) => s.position).length,
      trips: trips.length,
      calls: trips.reduce((sum, t) => sum + t.stops.length, 0),
      excluded: rejected.length,
    };
  });
  files.set('catalog/rail/editions.json', JSON.stringify({ agency: 'CR', timezone: 'Asia/Shanghai', editions }));
  return files;
}
