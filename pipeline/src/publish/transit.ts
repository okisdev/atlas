import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type {
  Station,
  StationPlan,
  StationAccess,
  IndoorGraph,
  Interchange,
  TransitNetwork,
  HongKongFares,
  TransitExit,
  TransitShapes,
  TransitVolume,
  TransitTimes,
  TransitWalks,
} from '../formats.ts';
import { isDate, isTimezone } from '../directory/validation.ts';
import { hash } from 'node:crypto';
import { streets } from '../tile-archive.ts';
import { data } from '../paths.ts';

export function transitFiles(stations: Station[]) {
  const files = new Map<string, string | Buffer>();
  const region = 'sg';
  function read<T>(key: string): T {
    const text = gunzipSync(readFileSync(join(data, 'generated/transit', region, key + '.json.gz')), {
      maxOutputLength: 14 * 1024 * 1024,
    }).toString();
    files.set('catalog/transit/' + region + '/' + key + '.json', text);
    return JSON.parse(text);
  }
  const network = read<TransitNetwork>('network');
  const times = read<TransitTimes>('times');
  const { points, patterns } = network;
  const exists = (id: string) => Object.hasOwn(points, id);
  const stationIds = new Set(stations.filter((s) => s.region === region).map((s) => s.id));
  const inside = ([lng, lat]: number[]) => lng >= 103.4 && lng <= 104.3 && lat >= 1.1 && lat <= 1.7;
  if (
    network.region !== region ||
    !isTimezone(network.timezone) ||
    !isDate(network.version) ||
    !isDate(network.start) ||
    !isDate(network.end) ||
    network.start > network.version ||
    network.end < network.version ||
    network.version !== times.version ||
    !patterns.length ||
    !times.holidays.every(isDate)
  )
    throw new Error('Invalid transit release');
  const codes = new Set<string>();
  for (const [id, p] of Object.entries(points)) {
    if (!p.name || !p.codes.length || !inside(p.position) || (p.station && !stationIds.has(p.station)))
      throw new Error('Invalid boarding point ' + id);
    for (const code of p.codes) {
      if (!code || codes.has(code)) throw new Error('Conflicting transport code ' + code);
      codes.add(code);
    }
  }
  const allowList = JSON.parse(readFileSync(join(data, 'generated/transit', region, 'bus-codes.json'), 'utf8'));
  const busIds = Object.keys(points)
    .filter((id) => points[id].road)
    .sort();
  if (
    !busIds.length ||
    busIds.some((id) => !/^\d{5}$/.test(id)) ||
    JSON.stringify(busIds) !== JSON.stringify(allowList)
  )
    throw new Error('Inconsistent bus stop list');
  for (const c of times.calendars)
    if (
      !isDate(c.start) ||
      !isDate(c.end) ||
      c.start > c.end ||
      c.days.length !== 7 ||
      c.days.some((v) => v !== 0 && v !== 1) ||
      Object.entries(c.exceptions).some(([day, value]) => !isDate(day) || ![1, 2].includes(value))
    )
      throw new Error('Invalid service calendar');
  const keys = new Set<string>();
  for (const p of patterns) {
    if (!p.line || !p.direction || !p.operator || keys.has(p.id) || p.stops.length < 2 || !p.stops.every(exists))
      throw new Error('Invalid transit pattern ' + p.id);
    keys.add(p.id);
    const size = p.stops.length;
    if (p.mode === 'bus') {
      const rows = times.windows[p.id];
      if (
        p.distance?.length !== size ||
        p.distance.some((d, i, a) => !Number.isFinite(d) || d < (a[i - 1] ?? 0)) ||
        rows?.length !== size ||
        rows.some(
          (r) =>
            r.length !== 6 ||
            r.some(
              (t, i) =>
                !Number.isInteger(t) ||
                t < -1 ||
                t > 2880 ||
                (i % 2 === 1 && (t < r[i - 1] || (r[i - 1] < 0 && t >= 0))),
            ),
        )
      )
        throw new Error('Invalid service hours ' + p.id);
    } else {
      const service = times.scheduled[p.id];
      if (
        !service?.runs.length ||
        service.profiles.some(
          (r) => r.length !== 2 * size || r.some((t, i) => !Number.isFinite(t) || (i > 0 && t < r[i - 1])),
        ) ||
        service.runs.some(
          ([time, index, day]) => !service.profiles[index] || !times.calendars[day] || time < 0 || time > 172800,
        )
      )
        throw new Error('Invalid timetable ' + p.id);
    }
  }
  for (const [pair, shape] of Object.entries(read<TransitShapes>('rail'))) {
    const [line, a, b] = pair.split('/');
    if (
      shape.length < 2 ||
      !shape.every(inside) ||
      !patterns.some((p) => p.line === line && p.stops.some((key, i) => key === a && p.stops[i + 1] === b))
    )
      throw new Error('Invalid track segment ' + pair);
  }
  for (const [id, shape] of Object.entries(read<TransitShapes>('shapes')))
    if (!keys.has(id) || shape.length < 2 || !shape.every(inside)) throw new Error('Invalid transit shape ' + id);
  for (const [id, ref, position] of read<TransitExit[]>('exits'))
    if (!exists(id) || !ref || !inside(position)) throw new Error('Invalid exit ' + id);
  for (const [a, b, m] of read<TransitWalks>('walk').links)
    if (!exists(a) || !exists(b) || a === b || !(m > 0 && m <= 550)) throw new Error('Invalid footpath ' + a);
  const volume = read<TransitVolume>('volume');
  for (const [key, bins] of Object.entries(volume.counts))
    if (!exists(key) || bins.length !== 48 || bins.some((n) => !Number.isSafeInteger(n) || n < 0))
      throw new Error('Invalid passenger totals ' + key);
  const status = join(data, 'generated/transit', region, 'status.json');
  files.set('catalog/transit/' + region + '/status.json', existsSync(status) ? readFileSync(status, 'utf8') : 'null');
  const archive = readFileSync(join(data, 'generated/transit', region, 'streets.pmtiles'));
  if (archive.length !== streets.bytes || hash('sha256', archive) !== streets.digest)
    throw new Error('Unexpected Singapore street map');
  for (let start = 0; start < archive.length; start += streets.chunk)
    files.set(streets.file(start / streets.chunk), archive.subarray(start, start + streets.chunk));
  hongKong(stations, files);
  return files;
}

function hongKong(stations: Station[], files: Map<string, string | Buffer>) {
  const dir = join(data, 'generated/transit/hk');
  const read = <T>(key: string): T =>
    JSON.parse(gunzipSync(readFileSync(join(dir, key + '.json.gz')), { maxOutputLength: 14 * 1024 * 1024 }).toString());
  const save = (key: string, value: unknown) => files.set('catalog/transit/hk/' + key + '.json', JSON.stringify(value));
  const points = read<TransitNetwork['points']>('points');
  const patterns = read<TransitNetwork['patterns']>('patterns');
  const { version, facilities, sources, fares, timetable } = read<{
    version: string;
    facilities: StationAccess;
    sources: Record<string, string>;
    fares?: HongKongFares;
    timetable?: Required<Pick<TransitTimes, 'calendars' | 'frequencies'>>;
  }>('release');
  if (
    Object.keys(sources).length !== 10 ||
    Object.values(sources).some((value) => !/^[a-f0-9]{64}$/.test(value)) ||
    Object.keys(facilities.stations).length < 95
  )
    throw new Error('Invalid Hong Kong release');
  save('facilities', facilities);
  save('sources', { version, sources });

  if (!isDate(version)) throw new Error('Invalid MTR edition');
  const surface = read<
    Pick<TransitNetwork, 'points' | 'patterns'> & Required<Pick<TransitTimes, 'calendars' | 'frequencies'>>
  >('surface');
  if (timetable) Object.assign(surface, { calendars: timetable.calendars, frequencies: timetable.frequencies });
  if (surface.patterns.length !== 14 || Object.keys(surface.points).length !== 123)
    throw new Error('Incomplete tram release');
  for (const pattern of surface.patterns) {
    const rows = surface.frequencies[pattern.id];
    if (
      !rows?.length ||
      rows.some(
        ([i, start, end, seconds]) => !surface.calendars[i] || start < 0 || end <= start || end > 2880 || seconds <= 0,
      )
    )
      throw new Error('Invalid frequency ' + pattern.id);
  }
  Object.assign(points, surface.points);
  patterns.push(...surface.patterns);
  save('times', {
    version,
    windows: {},
    scheduled: {},
    holidays: [],
    calendars: surface.calendars,
    frequencies: surface.frequencies,
  } satisfies TransitTimes);
  const net: TransitNetwork = {
    region: 'hk',
    timezone: 'Asia/Hong_Kong',
    version,
    start: version,
    end: version,
    points,
    patterns,
  };
  const ids = new Set(stations.filter((s) => s.region === 'hk').map((s) => s.id));
  const codes = new Map<string, string>();
  const served = new Set<string>();
  for (const [id, p] of Object.entries(points)) {
    if (!p.name || !p.codes.length || (p.station && !ids.has(p.station)) || !insideHK(p.position))
      throw new Error('Invalid Hong Kong stop ' + id);
    for (const code of p.codes) {
      if (!code || codes.has(code)) throw new Error('Duplicate transit code ' + code);
      codes.set(code, id);
    }
  }
  const keys = new Set<string>();
  for (const p of patterns) {
    if (
      !p.id ||
      keys.has(p.id) ||
      p.stops.length < 2 ||
      !p.direction ||
      !p.line ||
      !p.operator ||
      !/^#[0-9a-f]{6}$/i.test(p.color)
    )
      throw new Error('Invalid service ' + p.id);
    keys.add(p.id);
    for (const [i, key] of p.stops.entries()) {
      if (
        !Object.hasOwn(points, key) ||
        key === p.stops[i - 1] ||
        (p.mode !== 'tram' && p.mode !== 'funicular' && !points[key].fareIds?.[p.line])
      )
        throw new Error('Invalid call ' + p.id + ' ' + key);
      served.add(key);
    }
  }
  if (Object.entries(points).some(([id, p]) => !p.special && !served.has(id)))
    throw new Error('Unserved Hong Kong stop');
  const pairs = new Set(patterns.flatMap((p) => p.stops.slice(1).map((b, i) => p.line + '/' + p.stops[i] + '/' + b)));
  const rail = read<TransitShapes>('rail');
  for (const [pair, shape] of Object.entries(rail))
    if (!pairs.has(pair) || shape.length < 2 || !shape.every(insideHK))
      throw new Error('Invalid Hong Kong track ' + pair);
  if (Object.keys(rail).length < 971) throw new Error('Review Hong Kong track coverage');
  const prices = fares ?? read<HongKongFares>('fares');
  for (const group of ['airport', 'light', 'rail'] as const) {
    const { pairs, rates } = prices[group];
    const count = Object.keys(pairs).length;
    if (
      count < { rail: 9116, light: 4556, airport: 14 }[group] ||
      Object.values(pairs).some((i) => !Number.isSafeInteger(i) || !rates[i]) ||
      rates.some((row) => row.length !== 9 || row.some((n) => n !== null && (!Number.isSafeInteger(n) || n < 0)))
    )
      throw new Error('Incomplete fare matrix ' + group);
  }
  const plans = read<Record<string, StationPlan>>('indoor');
  if (Object.keys(plans).length !== 98) throw new Error('Incomplete floor plans');
  for (const [key, plan] of Object.entries(plans)) {
    if (!/^hk-[a-z]{3}$/.test(key) || !points[key] || plan.station !== key || !plan.floors.length)
      throw new Error('Invalid plan ' + key);
    for (const f of plan.floors) {
      if (
        !Number.isInteger(f.ordinal) ||
        !f.rings.length ||
        [...f.units, ...f.rings].some((r) => r.length < 4 || !r.every(insideHK)) ||
        f.facilities.some((a) => !insideHK(a.point) || !Number.isFinite(a.point[2]))
      )
        throw new Error('Invalid floor ' + key);
    }
    save('indoor/' + key, plan);
  }
  const exits = read<TransitExit[]>('exits');
  for (const [id, ref, pos] of exits)
    if (!Object.hasOwn(plans, id) || !ref || !insideHK(pos)) throw new Error('Unknown exit ' + ref);
  const graphs = read<Record<string, IndoorGraph>>('pedestrian');
  for (const [key, plan] of Object.entries(plans)) {
    const g = graphs[key];
    const node = (i: number) => Number.isInteger(i) && i >= 0 && i < g.nodes.length;
    if (
      !g ||
      !g.links.length ||
      !g.nodes.every((p) => insideHK(p) && Number.isFinite(p[2])) ||
      !g.gates.every(node) ||
      g.links.some(
        ([a, b, d, k, w, r]) =>
          !node(a) || !node(b) || d <= 0 || k < 0 || k > 6 || ![0, 1].includes(w) || ![0, 1].includes(r),
      )
    )
      throw new Error('Invalid indoor link ' + key);
    for (const [id, i] of Object.entries(g.anchors)) {
      const [f, j] = id.split('/').map(Number);
      if (!node(i) || !plan.floors[f]?.facilities[j]) throw new Error('Unknown facility ' + key);
    }
    save('walk/' + key, g);
  }
  const links = read<Interchange[]>('links');
  const exists = (id: string) => Object.hasOwn(points, id) || id === 'hk-wek';
  for (const [a, b, m] of links)
    if (!exists(a) || !exists(b) || a === b || m <= 0 || m > 750) throw new Error('Bad pedestrian connection ' + a);
  save('walk', { links: links.filter(([a, b]) => a !== 'hk-wek' && b !== 'hk-wek') });
  save(
    'west-kowloon',
    links.filter(([a, b]) => a === 'hk-wek' || b === 'hk-wek'),
  );
  save('exits', exits);
  save('fares', prices);
  save('rail', rail);
  save('network', net);
}
function insideHK([x, y]: number[]) {
  return x > 113.8 && x < 114.5 && y > 22.1 && y < 22.6;
}
