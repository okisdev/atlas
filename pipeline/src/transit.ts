import type { TransitNetwork, TransitPattern, TransitTimes, TransitWalks } from './formats.ts';
import { serviceDay } from './service-day.ts';
import { kilometers } from './distance.ts';
import { fareFor } from './transit-fares.ts';

export interface Ride {
  pattern: TransitPattern;
  from: number;
  to: number;
  board: number;
  alight: number;
  km: number;
}
export interface Walk {
  from: string;
  to: string;
  metres: number;
}
export interface Itinerary {
  legs: (Ride | Walk)[];
  end: number;
  walking: number;
  rides: number;
  fare?: number;
}

export function serviceWindow(times: TransitTimes, id: string, index: number, day: string) {
  return interval(times, id, index, times.holidays.includes(day) ? 0 : new Date(day).getUTCDay());
}

function interval(times: TransitTimes, id: string, index: number, weekday: number) {
  const row = times.windows[id]?.[index];
  const offset = weekday === 0 ? 4 : weekday === 6 ? 2 : 0;
  if (!row || row[offset] === -1) return;
  return { first: row[offset], last: row[offset + 1] };
}

function operating(times: TransitTimes, day: string, offsets = [-1, 0, 1]) {
  return offsets.map((n) => {
    const origin = serviceDay(day, n);
    const weekday = times.holidays.includes(origin) ? 0 : new Date(origin).getUTCDay();
    return {
      n,
      weekday,
      active: times.calendars.map(
        (c) =>
          c.exceptions[origin] === 1 ||
          (c.exceptions[origin] !== 2 && origin >= c.start && origin <= c.end && c.days[weekday]),
      ),
    };
  });
}
export function departures(
  times: TransitTimes,
  id: string,
  index: number,
  day: string,
  dates = operating(times, day),
  until = 1440,
) {
  const data = times.scheduled[id];
  if (!data) return [];
  const list: { minute: number; profile: number[]; start: number }[] = [];
  for (const { n, active } of dates) {
    for (const [seconds, k, calendar] of data.runs) {
      if (!active[calendar]) continue;
      const profile = data.profiles[k],
        start = n * 1440 + seconds / 60;
      const minute = start + profile[index * 2 + 1] / 60;
      if (minute >= 0 && minute < until) list.push({ minute, profile, start });
    }
  }
  return list.sort((a, b) => a.minute - b.minute);
}

export function serviceDepartures(times: TransitTimes, id: string, index: number, day: string) {
  const table = times.scheduled[id];
  if (!table) return [];
  const [{ active }] = operating(times, day, [0]);
  return table.runs.flatMap(([s, profile, k]) =>
    active[k] ? [(s + table.profiles[profile][index * 2 + 1]) / 60] : [],
  );
}

export function callsAt(net: TransitNetwork, stop: string) {
  return net.patterns.flatMap((pattern) =>
    pattern.stops.flatMap((id, index) => (id === stop ? [{ pattern, index }] : [])),
  );
}

function boarding(
  times: TransitTimes,
  p: TransitPattern,
  i: number,
  day: string,
  ready: number,
  dates: ReturnType<typeof operating>,
) {
  if (p.mode !== 'bus') {
    const train = departures(times, p.id, i, day, dates, ready + 240).find((t) => t.minute >= ready);
    if (train) return { board: train.minute, arrive: (j: number) => train.start + train.profile[2 * j] / 60 };
    return;
  }
  for (const { n, weekday } of dates) {
    const span = interval(times, p.id, i, weekday);
    if (!span) continue;
    const first = span.first + 1440 * n,
      last = span.last + 1440 * n;
    if (ready > last || first > ready + 240) continue;
    const local = ready % 1440;
    const range = p.frequency?.[local < 570 ? 0 : local < 1020 ? 1 : local < 1200 ? 2 : 3]?.split('-').map(Number);
    const wait = range?.length === 2 && range.every((v) => Number.isFinite(v) && v > 0) ? (range[0] + range[1]) / 4 : 8;
    const board = Math.max(first, Math.min(last, ready + wait));

    return {
      board,
      arrive: (j: number) => {
        const dest = interval(times, p.id, j, weekday);
        if (!dest) return NaN;
        // First buses can originate mid-route. Differences between first departures are not running times.
        const km = p.distance![j] - p.distance![i];
        const estimate = Math.ceil(km * (p.category === 'EXPRESS' ? 1.6 : 2.3) + (j - i) * 0.35);
        return board + Math.max(1, estimate);
      },
    };
  }
}

export type Preference = 'fast' | 'changes' | 'walk' | 'direct';
export function plan(
  net: TransitNetwork,
  times: TransitTimes,
  walks: TransitWalks,
  from: string,
  to: string,
  day: string,
  minute: number,
  sort: Preference = 'fast',
) {
  if (
    !Object.hasOwn(net.points, from) ||
    !Object.hasOwn(net.points, to) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    !Number.isFinite(Date.parse(day)) ||
    serviceDay(day, 0) !== day ||
    day < net.start ||
    day > net.end ||
    from === to ||
    !Number.isFinite(minute) ||
    minute < 0 ||
    minute >= 1440
  )
    return [];
  const dates = operating(times, day);
  const edges = Map.groupBy(walks.links, ([a]) => a);
  const start: Itinerary = { legs: [], end: minute, walking: 0, rides: 0 };
  let frontier = new Map([[from, start]]);
  const best = new Map(frontier);
  const results: Itinerary[] = [];
  const rank = (r: Itinerary) =>
    r.end + (sort === 'changes' ? 300 : 0) * r.rides + (sort === 'walk' ? 300 : 0) * r.walking;
  const offer = (target: string, row: Itinerary, next: Map<string, Itinerary>) => {
    if (target === to) results.push(row);
    const current = best.get(target);
    if (current && rank(current) <= rank(row)) return;
    best.set(target, row);
    next.set(target, row);
  };
  function connect(set: Map<string, Itinerary>) {
    if (sort === 'direct') return;
    for (const [id, prev] of new Map(set))
      for (const [, target, metres] of edges.get(id) ?? []) {
        if (prev.walking + metres > 900) continue;
        offer(
          target,
          {
            ...prev,
            walking: prev.walking + metres,
            end: prev.end + Math.ceil(metres / 72),
            legs: [...prev.legs, { from: id, to: target, metres }],
          },
          set,
        );
      }
  }
  connect(frontier);
  for (let round = 0; round < (sort === 'direct' ? 1 : 4) && frontier.size; round++) {
    const next = new Map<string, Itinerary>();
    for (const pattern of net.patterns) {
      const stops = pattern.stops;

      for (let i = 0; i < stops.length - 1; i++) {
        const prev = frontier.get(stops[i]);
        if (!prev || prev.end > minute + 240 || stops[i] === to) continue;
        const last = prev.legs.at(-1);
        if (last && 'pattern' in last && last.pattern.id === pattern.id) continue;
        const vehicle = boarding(times, pattern, i, day, prev.end + (round ? 4 : 0), dates);
        if (!vehicle) continue;
        let distance = 0;
        for (let j = i + 1; j < stops.length; j++) {
          distance += kilometers(net.points[stops[j - 1]].position, net.points[stops[j]].position);
          const alight = vehicle.arrive(j);

          if (!Number.isFinite(alight) || alight <= vehicle.board || alight > minute + 240) continue;
          const leg: Ride = {
            pattern,
            from: i,
            to: j,
            board: vehicle.board,
            alight,
            km: pattern.distance ? pattern.distance[j] - pattern.distance[i] : distance,
          };
          if (stops[j] === from) break;
          if (
            stops[j] !== to &&
            best.get(stops[j])?.end !== undefined &&
            sort === 'fast' &&
            best.get(stops[j])!.end <= alight
          )
            continue;
          offer(stops[j], { end: alight, rides: round + 1, walking: prev.walking, legs: [...prev.legs, leg] }, next);
        }
      }
    }
    connect(next);
    frontier = next;
  }
  const distinct = new Set<string>();
  return results
    .sort((a, b) => rank(a) - rank(b))
    .filter((r) => {
      const rides = r.legs.filter((l): l is Ride => 'pattern' in l);
      const key = rides.map((l) => l.pattern.line).join('/');
      if (distinct.has(key)) return false;
      distinct.add(key);
      r.fare = rides.length
        ? fareFor(
            rides.map((l) => ({
              mode: l.pattern.mode,
              line: l.pattern.line,
              km: l.km,
              board: l.board,
              alight: l.alight,
              express: l.pattern.category === 'EXPRESS',
              feeder: l.pattern.category === 'FEEDER',
            })),
            day,
          )
        : 0;
      return true;
    })
    .slice(0, 4);
}

export interface NetworkJourney {
  legs: (Pick<Ride, 'pattern' | 'from' | 'to'> | (Walk & { exit?: string; entry?: string }))[];
  walking: number;
  rides: number;
  stops: number;
}
export function networkJourneys(
  net: TransitNetwork,
  walks: TransitWalks,
  from: string,
  to: string,
  sort: Preference = 'fast',
) {
  if (from === to || ![from, to].every((x) => Object.hasOwn(net.points, x) && !net.points[x].special)) return [];
  const empty: NetworkJourney = { legs: [], walking: 0, rides: 0, stops: 0 };
  const score = (r: NetworkJourney) =>
    r.stops + r.rides * (sort === 'changes' ? 1000 : 3) + r.walking * (sort === 'walk' ? 100 : 1 / 120);
  let frontier = new Map([[from, empty]]);
  const best = new Map(frontier);
  const choices: NetworkJourney[] = [];
  function put(at: string, route: NetworkJourney, next: Map<string, NetworkJourney>) {
    if (at === to) {
      choices.push(route);
      return;
    }
    const current = best.get(at);
    if (current && score(current) <= score(route)) return;
    best.set(at, route);
    next.set(at, route);
  }
  function walk(layer: Map<string, NetworkJourney>) {
    if (sort === 'direct') return;
    const seeds = new Map(layer);
    for (const [a, b, metres, exit, entry] of walks.links) {
      const last = seeds.get(a);
      if (!last || last.walking + metres > 1000 || !Object.hasOwn(net.points, b)) continue;
      put(
        b,
        { ...last, walking: last.walking + metres, legs: [...last.legs, { from: a, to: b, metres, exit, entry }] },
        layer,
      );
    }
  }
  walk(frontier);
  for (let round = 0; round < (sort === 'direct' ? 1 : 5) && frontier.size; round++) {
    const next = new Map<string, NetworkJourney>();
    for (const p of net.patterns) {
      const loop = p.stops[0] === p.stops.at(-1);
      const pattern = loop ? { ...p, stops: [...p.stops, ...p.stops.slice(1)] } : p;
      for (let i = 0; i < p.stops.length - 1; i++) {
        const prev = frontier.get(p.stops[i]);
        if (!prev) continue;
        const last = prev.legs.at(-1);
        if (last && 'pattern' in last && last.pattern.id === p.id) continue;
        const limit = loop ? i + p.stops.length - 1 : pattern.stops.length;
        for (let j = i + 1; j < limit; j++) {
          const target = pattern.stops[j];
          if (target === from) break;
          if (p.line === 'AEL' && ![p.stops[i], target].some((k) => k === 'hk-air' || k === 'hk-awe')) continue;
          put(
            target,
            {
              legs: [...prev.legs, { pattern, from: i, to: j }],
              stops: prev.stops + j - i,
              walking: prev.walking,
              rides: prev.rides + 1,
            },
            next,
          );
        }
      }
    }
    walk(next);
    frontier = next;
  }
  const keys = new Set<string>();
  return choices
    .sort((a, b) => score(a) - score(b))
    .filter((r) => {
      const key = r.legs.map((l) => ('pattern' in l ? l.pattern.line : 'walk')).join('/');
      if (keys.has(key)) return false;
      keys.add(key);
      return true;
    })
    .slice(0, 4);
}

export function serviceBands(times: TransitTimes, pattern: string, day: string) {
  const [{ active }] = operating(times, day, [0]);
  return (times.frequencies?.[pattern] ?? []).filter(([i]) => active[i]).sort((a, b) => a[1] - b[1]);
}
