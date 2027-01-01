import { program, replace } from '@okisdev/foundation/node';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { isDate } from '../directory/validation.ts';
import type { RailCall, RailFeed, RailStop, RailTrip } from '../formats.ts';
import { data } from '../paths.ts';
import { readTable } from './airports.ts';

const digest = (file: Buffer) => createHash('sha256').update(file).digest('hex');

function date(value: string) {
  const day = value.replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3');
  if (!isDate(day)) throw new Error('Invalid railway service date');
  return day;
}

function minutes(time: string) {
  const match = /^(\d{1,2}):([0-5]\d):00$/.exec(time);
  if (!match) throw new Error('Invalid railway time');
  return Number(match[1]) * 60 + Number(match[2]);
}

export function railFeed(tag: string, files: Record<string, string>, coordinates: Buffer, hash: string): RailFeed {
  if (!/^gtfs-\d{8}-\d{6}$/.test(tag)) throw new Error('Invalid GTFS release');
  function table(key: string) {
    const text = files[key].replace(/^\uFEFF/, '').trimEnd();
    const rows = readTable(text);
    if (!rows.length || rows.length !== text.split('\n').length - 1) throw new Error(`Invalid rail table: ${key}`);
    return rows;
  }
  const info = table('feed_info')[0];
  const version = date(info.feed_version);
  const start = date(info.feed_start_date);
  const end = date(info.feed_end_date);
  if (
    version !== date(tag.slice(5, 13)) ||
    start > version ||
    end < version ||
    table('agency')[0].agency_timezone !== 'Asia/Shanghai'
  )
    throw new Error('Inconsistent railway feed dates or time zone');
  const days: Record<string, string[]> = {};
  for (const { service_id: service, date: raw, exception_type: kind } of table('calendar_dates')) {
    const day = date(raw);
    if (kind !== '1' || day < start || day > end || !/^S\d+$/.test(service)) throw new Error('Invalid rail service');
    const dates = (days[service] ??= []);
    if (dates.includes(day)) throw new Error('Duplicate service day');
    dates.push(day);
  }
  for (const values of Object.values(days)) values.sort();
  const positions = new Map<string, number[][]>();
  for (const { station_name: name, lon, lat } of readTable(coordinates.toString().replace(/^\uFEFF/, ''))) {
    if (!name || !lon || !lat) continue;
    const list = positions.get(name) ?? [];
    list.push([Number(lon), Number(lat)]);
    positions.set(name, list);
  }
  const pinyin = new Map(
    table('translations')
      .filter((r) => r.table_name === 'stops' && r.language === 'zh-Latn-pinyin')
      .map((r) => [r.record_id, r.translation]),
  );
  const codes = new Set<string>();
  const stops: RailStop[] = table('stops').map(({ stop_id: code, stop_name: name, stop_lon, stop_lat }) => {
    if (!name || !(/^[A-Z]{3}$/.test(code) || (code === 'UUH/' && name === '徐州东')) || codes.has(code))
      throw new Error(`Invalid or repeated rail stop: ${code}`);
    codes.add(code);
    const lon = Number(stop_lon),
      lat = Number(stop_lat);
    // The upstream feed also contains interpolated positions without a source coordinate.
    const known = positions.get(name)?.some(([x, y]) => Math.abs(x - lon) < 0.000002 && Math.abs(y - lat) < 0.000002);
    const stop: RailStop = { code, name, pinyin: pinyin.get(code) };
    if (known && Math.abs(lon) <= 180 && Math.abs(lat) <= 90) stop.position = [lon, lat];
    return stop;
  });
  const byId = new Map<string, RailCall[]>();
  for (const {
    trip_id: id,
    stop_sequence: sequence,
    stop_id: code,
    arrival_time: arrival,
    departure_time: departure,
  } of table('stop_times')) {
    const list = byId.get(id) ?? [];
    if (!codes.has(code) || String(list.length + 1) !== sequence) throw new Error(`Invalid stop sequence: ${id}`);
    list.push([code, minutes(arrival), minutes(departure)]);
    byId.set(id, list);
  }
  const trips: RailTrip[] = [];
  const rejected: string[] = [];
  for (const { trip_id: id, service_id: service, route_id: route, trip_short_name: short } of table('trips')) {
    const calls = byId.get(id);
    const numbers = route.split('/');
    if (
      !/^[a-zA-Z0-9]+$/.test(id) ||
      !Object.hasOwn(days, service) ||
      !calls ||
      calls.length < 2 ||
      !numbers.includes(short) ||
      numbers.some((n) => !/^[A-Z0-9]+$/.test(n))
    )
      throw new Error(`Invalid train: ${id}`);
    byId.delete(id);
    if (calls.some(([, a, d], i) => a > d || (i > 0 && a < calls[i - 1][2]))) {
      rejected.push(id);
      continue;
    }
    trips.push({ id, numbers, service, stops: calls });
  }
  if (byId.size || !trips.length) throw new Error('Rail timetable is incomplete');
  return {
    version,
    tag,
    digest: hash,
    coordinatesDigest: digest(coordinates),
    start,
    end,
    stops,
    days,
    trips,
    rejected,
  };
}

export async function importRail(tag: string, folder: string) {
  const archive = resolve(folder, 'output_gtfs.zip');
  const coords = resolve(folder, 'coordinates.csv');
  if (statSync(archive).size > 256 * 1024 * 1024 || statSync(coords).size > 2 * 1024 * 1024)
    throw new Error('Oversized railway input');
  const files: Record<string, string> = {};
  for (const key of ['agency', 'feed_info', 'stops', 'translations', 'trips', 'calendar_dates', 'stop_times']) {
    files[key] = (
      await program('unzip', ['-p', archive, key + '.txt'], { within: 30_000, limit: 16 * 1024 * 1024 })
    ).text();
  }
  const feed = railFeed(tag, files, readFileSync(coords), digest(readFileSync(archive)));
  const { trips, stops, rejected, version } = feed;
  if (
    trips.length < 10000 ||
    stops.length < 3000 ||
    stops.filter((s) => s.position).length < 2800 ||
    rejected.length > trips.length * 0.02
  )
    throw new Error('Review railway coverage before replacing the feed');
  const output = join(data, 'generated', 'rail');
  mkdirSync(output, { recursive: true });
  const file = join(output, version + '.json.gz');
  const bytes = Buffer.from(JSON.stringify(feed));
  if (existsSync(file)) {
    if (!gunzipSync(readFileSync(file)).equals(bytes)) throw new Error('Conflicting railway edition');
  } else await replace(file, gzipSync(bytes, { level: 9 }));
  console.log(
    `${version}: ${stops.length} stop codes, ${trips.length} trips, ${rejected.length} excluded for time order.`,
  );
}

if (import.meta.main) {
  const [tag, folder] = process.argv.slice(2);
  if (!tag || !folder)
    throw new Error('Specify the GTFS tag and the folder containing output_gtfs.zip and coordinates.csv.');
  await importRail(tag, folder);
}
