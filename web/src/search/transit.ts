import type {
  BoardingPoint,
  FareGroup,
  HongKongFares,
  TransitNetwork,
  TransitRegion,
  TransitPattern,
  TransitTimes,
  TransitExit,
  TransitWalks,
  TransitShapes,
  TransitVolume,
} from 'atlas-pipeline/formats';
import { catalog } from '../catalog.ts';
import type { Route } from '../page/route.ts';
import type { Hit } from './hit.ts';

type Files = {
  fares: HongKongFares;
  network: TransitNetwork;
  times: TransitTimes;
  walk: TransitWalks;
  shapes: TransitShapes;
  rail: TransitShapes;
  exits: TransitExit[];
  volume: TransitVolume;
};
function file<K extends keyof Files>(region: TransitRegion, name: K) {
  let cached: Promise<Files[K]> | undefined;
  return () => {
    cached ??= catalog<Files[K]>(location.origin, 'catalog/transit/' + region + '/' + name + '.json')
      .then((value) => {
        if (
          !value ||
          typeof value !== 'object' ||
          (name === 'network' &&
            (!('region' in value) ||
              value.region !== region ||
              !('patterns' in value) ||
              !Array.isArray(value.patterns))) ||
          (name === 'times' && !('windows' in value))
        )
          throw new Error('Invalid transit data');
        return value;
      })
      .catch((e) => {
        cached = undefined;
        throw e;
      });
    return cached;
  };
}
function directory(region: TransitRegion) {
  return {
    network: file(region, 'network'),
    fares: file(region, 'fares'),
    times: file(region, 'times'),
    exits: file(region, 'exits'),
    walk: file(region, 'walk'),
    shapes: file(region, 'shapes'),
    rail: file(region, 'rail'),
    volume: file(region, 'volume'),
  };
}

export const cityFiles = { sg: directory('sg'), hk: directory('hk') };
export const transitRegion = (value?: string): TransitRegion | undefined =>
  value === 'sg' || value === 'hk' ? value : undefined;
export const networkRoute = (region: TransitRegion): Route => ({ place: region, transit: region });
const base = (r?: Route) => ({ ...networkRoute(transitRegion(r?.transit) ?? 'sg'), day: r?.day, at: r?.at });
export const stopRoute = (stop: string, r?: Route): Route => ({ ...base(r), stop });
export const patternRoute = (pattern: string, r?: Route): Route => ({ ...base(r), pattern });
export function tripStops(net: TransitNetwork | undefined, route: Route) {
  const point = (id?: string) => (id && net && Object.hasOwn(net.points, id) ? net.points[id] : undefined);
  const stop = point(route.stop);
  return { stop, to: stop && point(route.to) };
}
export const titles = (p: BoardingPoint) => ({ name: p.name, zh: p.zh ?? p.name, zhHant: p.zhHant ?? p.name });
const hkTerm =
  /^(?:hk\s|hong kong (?:rail|transit|mtr|tram)|mtr(?:\s|$)|港[铁鐵]|香港(?:交通|公共交通|[轻輕][鐵铁])|(?:AEL|TML|TKL|EAL|KTL|TWL|DRL|SIL|TCL|ISL|EXC|SUW|TKW|HOK|CEN|ADM|TKO|TST|ETS|614P|615P|761P|705|706|5001|400[1-57]|peak tram|山頂纜車|山顶缆车)$)/i;
export const transitQuery = (text: string) =>
  hkTerm.test(text.trim()) ||
  /^(?:sg\s+|(?:bus|mrt|lrt)(?=\s|\d|$)|singapore (?:bus|transit|mrt)|新加坡(?:公交|巴士|地铁|地鐵|交通)|乌节|烏節|樟宜|orchard\b|changi airport\b|(?:ns|ew|cg|cc|ce|dt|te|ne|bp|se|sw|pe|pw)\d{1,2}$|\d{5}$|\d{1,3}[a-z]?$)/i.test(
    text.trim(),
  );
const clean = (s: string) => s.trim().toLowerCase().replace(/\s+/g, '');
export function findStops(net: TransitNetwork, term: string) {
  const q = clean(term);
  if (!q) return [];
  const score = (p: BoardingPoint) =>
    p.codes.some((c) => clean(c) === q) ? 0 : [p.name, p.zh, p.zhHant].some((s) => s && clean(s) === q) ? 1 : 2;
  return Object.entries(net.points)
    .filter(([, p]) =>
      [...p.codes, ...(p.aliases ?? []), p.name, p.zh, p.zhHant, p.road].some((s) => s && clean(s).includes(q)),
    )
    .sort(([, a], [, b]) => score(a) - score(b) || Number(!!a.road) - Number(!!b.road))
    .slice(0, 12);
}
export function findLines(net: TransitNetwork, term: string) {
  const q = clean(term);
  const lines = new Map<string, TransitPattern>();
  for (const p of net.patterns)
    if (
      (!lines.has(p.line) || (p.mode !== 'bus' && p.stops.length > lines.get(p.line)!.stops.length)) &&
      (!q || clean(p.line).includes(q) || [p.name, p.zh, p.zhHant].some((name) => name && clean(name).includes(q)))
    )
      lines.set(p.line, p);
  return [...lines.values()].sort(
    (a, b) =>
      Number(clean(b.line) === q) - Number(clean(a.line) === q) ||
      a.line.localeCompare(b.line, 'en', { numeric: true }),
  );
}
export async function transitHits(text: string, local: boolean | TransitRegion = false): Promise<Hit[]> {
  const hk = hkTerm.test(text.trim()) || (local === 'hk' && !/^(?:sg\s|singapore |新加坡)/i.test(text));
  const region = hk ? 'hk' : 'sg';
  const home = networkRoute(region);
  const label = hk ? 'Hong Kong' : 'Singapore';
  const scoped =
    !!local ||
    /^(?:hk\s|hong kong (?:rail|transit)|mtr\b|港[鐵铁]|香港交通)/i.test(text) ||
    /^(?:sg\s|singapore\s|新加坡|(?:bus|mrt|lrt|巴士|公交)\s*\d)/i.test(text);
  const airport = !scoped && /^(?:changi airport|樟宜机[场場]|樟宜機場)$/i.test(text);
  const term = text
    .trim()
    .replace(/^(?:hong kong |hk\s+|香港(?=交通|公共交通|輕鐵|轻铁)|singapore |sg\s+|新加坡)/i, '')
    .replace(/^(?:mtr|mrt|lrt|bus|公交|巴士|地铁|地鐵|港鐵|港铁|公共交通|交通)\s*/i, '')
    .replace(/\s*(?:mrt|lrt|station|站)$/i, '');
  if (!term || clean(term) === 'transit')
    return [
      {
        key: 'transit ' + region,
        subject: { transit: 'network', name: label, region },
        to: home,
        fit: 0,
        weight: scoped ? 16000 : 200,
      },
    ];
  const net = await cityFiles[region].network();
  const stops = findStops(net, term).map(([id, p]): Hit => ({
    key: 'stop ' + region + ' ' + id,
    to: stopRoute(id, home),
    subject: { region, transit: p.road ? 'bus' : 'metro', ...titles(p), code: p.codes.join(' · ') },
    fit: airport
      ? 3
      : p.codes.some((c) => clean(c) === clean(term)) ||
          [p.name, p.zh, p.zhHant].some((s) => s && clean(s) === clean(term))
        ? 0
        : 2,
    weight: scoped ? 15000 : 300,
  }));
  const lines = findLines(net, term)
    .slice(0, 3)
    .map((p): Hit => ({
      key: 'service ' + region + ' ' + p.line,
      to: patternRoute(p.id, home),
      subject: {
        region,
        transit: 'line',
        name: p.name,
        zh: p.zh,
        zhHant: p.zhHant,
        code: p.line === p.name ? label : p.line,
      },
      fit: clean(p.line) === clean(term) ? 0 : 2,
      weight: scoped ? 17000 : 310,
    }));
  return [...lines, ...stops].slice(0, 9);
}

export function arrivalPattern(
  net: TransitNetwork,
  stop: string,
  row: { line: string; destination: string; visit: number },
) {
  const possible = net.patterns.filter(
    (p) => p.mode === 'bus' && p.line.toLowerCase() === row.line.toLowerCase() && p.stops.slice(0, -1).includes(stop),
  );
  const exact = possible.filter((p) => p.stops.at(-1) === row.destination);
  const matches = exact.length ? exact : possible;
  if (matches.length !== 1) return;
  const pattern = matches[0];
  const order = pattern.stops.flatMap((id, i) => (id === stop && i < pattern.stops.length - 1 ? [i] : []));
  const index = order[row.visit - 1];
  if (index === undefined) return;
  return { pattern, index };
}

export function hkPrices(fares: HongKongFares, a: BoardingPoint, b: BoardingPoint) {
  const ids = (p: BoardingPoint, group: FareGroup) => [
    ...new Set(
      Object.entries(p.fareIds ?? {})
        .filter(([line]) => (line === 'AEL' ? 'airport' : /^\d/.test(line) ? 'light' : 'rail') === group)
        .map(([, n]) => n),
    ),
  ];
  return (['rail', 'light', 'airport'] as const).flatMap((group) => {
    const table = fares[group];
    for (const from of ids(a, group))
      for (const to of ids(b, group)) {
        const key = from + ':' + to;
        if (Object.hasOwn(table.pairs, key)) return [{ group, prices: table.rates[table.pairs[key]] }];
      }
    return [];
  });
}
