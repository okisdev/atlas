import { serviceTime } from 'atlas-pipeline/service-day';
import type {
  RailEdition,
  RailIndex,
  RailLine,
  RailNetwork,
  RailSchedule,
  RailStation,
  RailTrip,
  RailPathBook,
  RailPath,
  RailFacility,
} from 'atlas-pipeline/formats';
import { editionOn, railDay, railShard, railBoards } from 'atlas-pipeline/rail-calendar';
import { catalog } from '../catalog.ts';
import type { Route } from '../page/route.ts';
import type { Hit } from './hit.ts';

const cache = new Map<string, Promise<unknown>>();
export function railFile<T>(path: string) {
  const previous = cache.get(path);
  if (previous) {
    cache.delete(path);
    cache.set(path, previous);
    return previous as Promise<T>;
  }
  const read = catalog<T>(location.origin, 'catalog/rail/' + path + '.json');
  cache.set(path, read);
  if (cache.size > 24) cache.delete(cache.keys().next().value!);
  read.catch(() => {
    if (cache.get(path) === read) cache.delete(path);
  });
  return read;
}
export const railToday = () => serviceTime('Asia/Shanghai').day;

export const national: Route = { rail: 'cn', place: 'cn' };
export const lineLink = (line: string, day?: string): Route => ({ ...national, line, day });
export const boardLink = (from: string, day?: string, to?: string): Route => ({ ...national, from, day, to });
export const trainLink = (t: RailTrip, day: string): Route => ({ ...national, train: t.numbers[0], run: t.id, day });
export const isRail = (route: Route) => !route.transit && !!(route.rail === 'cn' || route.train || route.line);

const normalize = (text: string) =>
  text
    .toUpperCase()
    .replaceAll(/\s/g, '')
    .replace(/(RAILWAYSTATION|STATION|站)$/, '');
const lineName = (text: string) =>
  normalize(text).replace(/高速铁路|高速鐵路|高速线|高速線|高速綫|高速$|高鐵/g, '高铁');
export function stationMatches(stations: RailStation[], query: string) {
  const target = normalize(query);
  if (!target) return [];
  const found = (station: RailStation) =>
    [station.zh, station.zhHant, station.name, station.id.slice(3), ...station.codes].map(normalize);
  const matches = stations
    .map((s) => ({ s, names: found(s) }))
    .filter(({ names }) => names.some((v) => v.includes(target)));
  return matches.sort((a, b) => Number(b.names.includes(target)) - Number(a.names.includes(target))).map(({ s }) => s);
}
export function lineMatches(lines: RailLine[], query: string) {
  const target = lineName(query);
  return lines
    .filter((l) => [l.name, l.zh, l.zhHant, l.ref ?? ''].some((v) => lineName(v).includes(target)))
    .sort((a, b) => b.distance - a.distance);
}
export const trainPattern = /^[GCDZTKVNSY]\d{1,5}$/i;

export async function railHits(text: string): Promise<Hit[]> {
  const q = text.trim();
  const key = normalize(q);
  const hit = (
    label: { name: string; zh: string; zhHant: string },
    rail: 'network' | 'train' | 'line' | 'station',
    key: string,
    to: Route,
    weight: number,
    code?: string,
    fit = 0,
  ): Hit => ({ key, to, fit, weight, subject: { rail, label, code } });
  if (
    ['国铁', '國鐵', '中国铁路', '中國鐵路', '中国高铁', '中國高鐵', 'CHINARAILWAY', 'CHINARAILWAYS', '12306'].includes(
      key,
    )
  )
    return [hit({ name: 'China Railway', zh: '中国铁路', zhHant: '中國鐵路' }, 'network', 'rail cn', national, 20000)];
  const train = trainPattern.test(q);
  const han = /[\p{Script=Han}]/u.test(q);
  const named = (han && key.length >= 2) || /^[a-z]{3}$/i.test(q) || /railway|station|high.speed/i.test(q);
  if (!train && !named) return [];
  const { editions } = await railFile<RailIndex>('editions');
  const version = (editionOn(editions, railToday()) ?? editions[0]).version;
  if (train) {
    const { numbers } = await railFile<RailSchedule>(version + '/schedule');
    if (numbers[key])
      return [hit({ name: key, zh: key, zhHant: key }, 'train', 'train ' + key, { ...national, train: key }, 20000)];
    return [];
  }
  const stations = await railFile<RailStation[]>(version + '/stations');
  const hits = stationMatches(stations, q)
    .slice(0, 8)
    .flatMap((s) => {
      if (s.links.length && !s.codes.slice(1).includes(key)) return [];
      return [
        hit(
          s,
          'station',
          'station ' + s.id,
          boardLink(s.id),
          300,
          s.codes[0],
          [s.zh, s.zhHant, s.name, ...s.codes].some((v) => normalize(v) === key) ? 0 : 1,
        ),
      ];
    });
  if (han || /railway|high.speed/i.test(q)) {
    const network = await railFile<RailNetwork>('network');
    for (const line of lineMatches(network.lines, q).slice(0, 6)) {
      const exact = [line.name, line.zh, line.zhHant].some((v) => lineName(v) === lineName(q));
      hits.push(hit(line, 'line', 'line ' + line.id, lineLink(line.id), exact ? 10000 : 130, line.ref, exact ? 0 : 1));
    }
  }
  return hits;
}

export interface RailView {
  day: string;
  index: RailIndex;
  edition?: RailEdition;
  network: RailNetwork;
  stations: RailStation[];
  codes: Map<string, RailStation>;
  lines: RailLine[];
  line?: RailLine;
  station?: RailStation;
  to?: RailStation;
  facility?: RailFacility;
  train?: RailTrip;
  variants: RailTrip[];
  runs: boolean;
  board?: ReturnType<typeof railBoards>;
}

export async function readRail(key: string): Promise<RailView> {
  const route: Route = JSON.parse(key);
  const day = route.day ?? railToday();
  const [index, network] = await Promise.all([railFile<RailIndex>('editions'), railFile<RailNetwork>('network')]);
  const edition =
    /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day)) && railDay(day, 0) === day
      ? editionOn(index.editions, day)
      : undefined;
  const version = (edition ?? index.editions[0]).version;
  const stations = await railFile<RailStation[]>(version + '/stations');
  const codes = new Map(stations.flatMap((s) => s.codes.map((c) => [c, s] as const)));
  const find = (id?: string) =>
    (id && (stations.find((s) => s.id === id || s.links.includes(id)) ?? codes.get(id.toUpperCase()))) || undefined;
  const station = find(route.from);
  const to = find(route.to);
  const line = network.lines.find((l) => l.id === route.line);
  const selected = new Set(route.lines?.split(',').filter(Boolean));
  const lines = network.lines
    .filter(
      (l) =>
        (selected.size ? selected.has(l.id) : !route.tier || l.kind === route.tier) &&
        (!station || l.stops.includes(station.id)),
    )
    .sort((a, b) => b.distance - a.distance);
  const view: RailView = {
    day,
    index,
    edition,
    stations,
    codes,
    station,
    to,
    lines,
    line,
    network,
    variants: [],
    runs: false,
  };
  if (route.facility)
    view.facility = (await railFile<RailFacility[]>('locations')).find((s) => String(s.id) === route.facility);
  if (!edition) return view;
  if (route.train && trainPattern.test(route.train)) {
    const calendar = await railFile<RailSchedule>(version + '/schedule');
    const ids = calendar.numbers[route.train.toUpperCase()] ?? [];
    const buckets = await Promise.all(
      [...new Set(ids.map(railShard))].map((part) => railFile<RailTrip[]>(version + '/train-' + part)),
    );
    view.variants = buckets.flat().filter((t) => ids.includes(t.id));
    const runs = (trip: RailTrip) => calendar.days[trip.service]?.includes(day);
    view.train = route.run
      ? view.variants.find((t) => t.id === route.run)
      : (view.variants.find(runs) ?? view.variants[0]);
    view.runs = !!view.train && runs(view.train);
  }
  if (station && (!route.to || to)) {
    const sources = index.editions.filter((e) => e.from <= day && e.until >= railDay(day, -4));
    const boards = await Promise.all(
      sources.map(async (e) => {
        const [schedule, trips] = await Promise.all([
          railFile<RailSchedule>(e.version + '/schedule'),
          railFile<RailTrip[]>(e.version + '/board-' + railShard(station.id)),
        ]);
        return railBoards({ trips, days: schedule.days }, station.codes, day, to?.codes);
      }),
    );
    view.board = boards.flat();
  }
  return view;
}

export async function readPath(key: string): Promise<RailPath> {
  const [version, id] = key.split('/');
  const file = await railFile<RailPathBook>(version + '/paths-' + railShard(id));
  if (!file.trips[id]) throw new Error('Missing train path');
  return { id, segments: file.trips[id].map((i) => (i === null ? null : (file.segments[i] ?? null))) };
}
