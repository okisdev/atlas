import { useEffect, useMemo, useState } from 'react';
import type { TransitStatus, TransitNetwork, Viewport, TransitPattern, TransitShapes } from 'atlas-pipeline/formats';
import { serviceTime } from 'atlas-pipeline/service-day';
import type { Itinerary, NetworkJourney } from 'atlas-pipeline/transit';
import { request } from '@okisdev/foundation';
import type { ArrivalBoard } from '../arrivals.ts';
import { arrivalPattern, cityFiles, titles, transitRegion, tripStops } from '../search/transit.ts';
import { catalog } from '../catalog.ts';
import { useAsked } from './address.tsx';
import type { Route } from './route.ts';
import type { MapPoint } from './points.ts';

function usePlans<T>(query?: string) {
  const [attempt, retry] = useState(0);
  const [state, set] = useState<{ query: string; result: T[] | null }>();
  useEffect(() => {
    if (!query) return;
    let worker: Worker | undefined;
    let active = true;
    const finish = (result: T[] | null) => {
      if (!active) return;
      active = false;
      clearTimeout(timeout);
      worker?.terminate();
      set({ query, result });
    };
    const timeout = setTimeout(() => finish(null), 20000);
    set(undefined);
    try {
      worker = new Worker(new URL('./transit-plan.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e) => finish(e.data);
      worker.onerror = () => finish(null);
      worker.postMessage(JSON.parse(query));
    } catch {
      finish(null);
    }
    return () => {
      active = false;
      clearTimeout(timeout);
      worker?.terminate();
    };
  }, [query, attempt]);
  const value = state?.query === query ? state?.result : undefined;
  return { value: value ?? undefined, failed: value === null, retry: () => retry((i) => i + 1) };
}
export function useFeed<T>(path: string | undefined, interval: number) {
  const [attempt, retry] = useState(0);
  const [state, set] = useState<{ path: string; value?: T }>();
  useEffect(() => {
    if (!path) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let current: AbortController | undefined;
    const refresh = async () => {
      clearTimeout(timer);
      current?.abort();
      if (document.hidden) return;
      const control = new AbortController();
      current = control;
      try {
        const r = await request(new URL(path, location.origin), {
          signal: control.signal,
          within: 8000,
          redirects: 'refuse',
          limit: 256 * 1024,
        });
        const value = r.json() as ArrivalBoard;
        if (r.status !== 200) throw new Error('Feed unavailable');
        if (path.endsWith('/notices')) {
          if (!Array.isArray(value)) throw new Error('Unexpected notices');
        } else if (
          (path.includes('/sg/') && value.stop !== path.split('/').at(-1)) ||
          !Array.isArray(value.rows) ||
          !Number.isFinite(value.updated) ||
          Math.abs(Date.now() - value.updated) > 45000
        )
          throw new Error('Stale board');
        if (!control.signal.aborted) set({ path, value: value as T });
      } catch {
        if (!control.signal.aborted) set({ path });
      }
      if (!control.signal.aborted) timer = setTimeout(() => void refresh(), interval);
    };
    const change = () => {
      set(undefined);
      void refresh();
    };
    change();
    document.addEventListener('visibilitychange', change);
    return () => {
      clearTimeout(timer);
      current?.abort();
      document.removeEventListener('visibilitychange', change);
    };
  }, [path, interval, attempt]);
  const result = path && state?.path === path ? state : undefined;
  return { value: result?.value, failed: !!result && !result.value, retry: () => retry((i) => i + 1) };
}

function useOperations(enabled: boolean) {
  const [info, set] = useState<TransitStatus>();
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const refresh = async () => {
      if (document.hidden) return;
      const result = await catalog<TransitStatus | null>(location.origin, 'catalog/transit/sg/status.json').catch(
        () => null,
      );
      if (!active) return;
      const age = Date.now() - (result?.updated ?? 0);
      set(
        result && age >= 0 && age < 600000 && [result.lifts, result.alerts, result.crowds].every(Array.isArray)
          ? result
          : undefined,
      );
    };
    const update = () => void refresh();
    update();
    const timer = setInterval(update, 60000);
    document.addEventListener('visibilitychange', update);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [enabled]);
  return info;
}
function busPart(p: TransitPattern, shape: [number, number][] | undefined, start: number, end: number) {
  const distance = p.distance;
  if (!shape || !distance || !distance.at(-1)) return;
  if (start === 0 && end === distance.length - 1) return shape;
  const index = [0];
  for (let i = 1; i < shape.length; i++)
    index.push(index[i - 1] + Math.hypot(shape[i][0] - shape[i - 1][0], shape[i][1] - shape[i - 1][1]));
  const vertex = (i: number) => index.findIndex((m) => m >= (distance[i] / distance.at(-1)!) * index.at(-1)!);
  const from = vertex(start),
    to = vertex(end);
  if (from < 0 || to <= from) return;
  return shape.slice(from, to + 1);
}
const colors = ['#097b77', '#c6512c', '#8951c8', '#216ad0', '#b53678', '#997419'];
function draw(
  network: TransitNetwork,
  patterns: TransitPattern[],
  shapes: TransitShapes | undefined,
  rail: TransitShapes | undefined,
  trip?: Itinerary | NetworkJourney,
) {
  const features: GeoJSON.Feature[] = [];
  const coords: [number, number][] = [];
  const add = (stops: string[], id: string, color: string, shape?: [number, number][], offset = 0) => {
    const positions = stops.map((k) => network.points[k].position);
    const path =
      shape &&
      [0, -1].every(
        (i) =>
          Math.hypot(shape.at(i)![0] - positions.at(i)![0], shape.at(i)![1] - positions.at(i)![1]) <
          (network.region === 'hk' ? 0.003 : 0.0025),
      )
        ? shape
        : positions;
    coords.push(...path);
    features.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: path },
      properties: { line: id, color, offset, sketch: path === positions },
    });
  };
  const pins = new Map<string, { color: string; rank: number }>();
  const segment = (p: TransitPattern, i: number, start = 0, end = p.stops.length - 1) => {
    const color = p.mode === 'bus' ? colors[i % colors.length] : p.color;
    const offset = patterns.length > 1 && patterns.length <= 6 ? (i - (patterns.length - 1) / 2) * 3 : 0;
    const stops = p.stops.slice(start, end + 1);
    for (const [n, id] of stops.entries()) {
      const rank = n === 0 || n === stops.length - 1 ? 0 : network.points[id].codes.length > 1 ? 1 : 2;
      if ((pins.get(id)?.rank ?? 3) > rank) pins.set(id, { rank, color });
    }
    if (p.mode === 'bus') {
      add(stops, p.id, color, busPart(p, shapes?.[p.id], start, end), offset);
    } else {
      for (let j = 1; j < stops.length; j++)
        add([stops[j - 1], stops[j]], p.id, color, rail?.[[p.line, stops[j - 1], stops[j]].join('/')], offset);
    }
  };
  if (trip) {
    for (const [i, leg] of trip.legs.entries()) {
      if ('pattern' in leg) segment(leg.pattern, i, leg.from, leg.to);
      else add([leg.from, leg.to], '', '#888888');
    }
  } else patterns.forEach((p, i) => segment(p, i));
  for (const [code, props] of pins) {
    const point = network.points[code];
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: point.position },
      properties: { ...props, ...titles(point), code, urban: true },
    });
  }
  const bounds: [number, number, number, number] = [180, 90, -180, -90];
  for (const [x, y] of coords) {
    bounds[0] = Math.min(bounds[0], x);
    bounds[1] = Math.min(bounds[1], y);
    bounds[2] = Math.max(bounds[2], x);
    bounds[3] = Math.max(bounds[3], y);
  }
  return { bounds: coords.length ? bounds : undefined, data: { type: 'FeatureCollection' as const, features } };
}
export function useCityTransit(r: Route, view?: Viewport) {
  const active = !!transitRegion(r.transit);
  const region = active ? transitRegion(r.transit) : undefined;
  const files = cityFiles[region ?? 'sg'];
  const network = useAsked(region, files.network);
  const net = network.value;
  const pattern = net?.patterns.find((p) => p.id === r.pattern);
  const { stop, to } = tripStops(net, r);
  const exits = useAsked(stop && !stop.road ? region : undefined, files.exits);
  const entry = r.exit && exits.value?.find(([id, ref]) => id === r.stop && ref === r.exit);
  const surface = !!pattern?.baseFare || !!r.stop?.startsWith('td-');
  const times = useAsked((region === 'sg' || surface) && (stop || pattern) ? region : undefined, files.times);
  const volume = useAsked(region === 'sg' && r.layer === 'volume' ? region : undefined, files.volume);
  const walks = useAsked(stop ? region : undefined, files.walk);
  const observations = useOperations(region === 'sg');
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    const refresh = () => tick(Date.now());
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => clearInterval(timer);
  }, [active]);
  const operations = observations && now - observations.updated < 600000 ? observations : undefined;
  const clock = useMemo(() => serviceTime(net?.timezone ?? 'Asia/Singapore', new Date(now)), [net, now]);
  const day = r.day && /^\d{4}-\d\d-\d\d$/.test(r.day) && Number.isFinite(Date.parse(r.day)) ? r.day : clock.day;
  const outside =
    (!!r.day && (day !== r.day || new Date(day).toISOString().slice(0, 10) !== day)) ||
    (net?.region === 'sg' && !!(r.stop || r.pattern) && (day < net.start || day > net.end));
  const minute =
    r.at && /^([01]\d|2[0-3]):[0-5]\d$/.test(r.at)
      ? Number(r.at.slice(0, 2)) * 60 + Number(r.at.slice(3))
      : clock.minute;
  const liveStop =
    !outside && stop?.road && day === clock.day && !r.to && !r.at && r.layer !== 'volume' ? r.stop : undefined;
  const live = useFeed<ArrivalBoard>(liveStop ? '/transit/sg/arrivals/' + liveStop : undefined, 22000);
  const plans = usePlans<Itinerary>(
    region === 'sg' && !outside && stop && to
      ? JSON.stringify({ region, from: r.stop, to: r.to, day, minute, sort: r.sort })
      : undefined,
  );
  const journeys = usePlans<NetworkJourney>(
    region === 'hk' && !outside && stop && to
      ? JSON.stringify({ region, from: r.stop, to: r.to, sort: r.sort })
      : undefined,
  );
  const selected = (region === 'hk' ? journeys : plans).value;
  const trip = selected?.[Number(r.run) || 0] ?? selected?.[0];
  const patterns = useMemo(() => {
    if (!net || stop) return [];
    if (pattern) return [pattern];
    if (r.lines)
      return r.lines
        .split(',')
        .slice(0, 6)
        .flatMap((id) => net.patterns.filter((p) => p.id === id));
    if (net.region === 'sg' && (r.layer === 'volume' || r.layer === 'bus')) return [];
    if (net.region === 'hk')
      return net.patterns.filter((p) =>
        r.layer === 'light'
          ? p.mode === 'light-rail'
          : r.layer === 'tram'
            ? p.mode === 'tram' || p.mode === 'funicular'
            : p.mode === 'metro',
      );
    const seen = new Set<string>();
    return net.patterns
      .filter((p) => p.mode !== 'bus')
      .sort((a, b) => b.stops.length - a.stops.length)
      .filter((p) => {
        if (p.line === 'EW' && p.stops.includes('sg-q3268527'))
          return p.stops.length === 3 && p.direction === 'Changi Airport';
        if (seen.has(p.line)) return false;
        seen.add(p.line);
        return true;
      });
  }, [net, stop, pattern, r.lines, r.layer]);
  const shapes = useAsked(
    patterns.some((p) => p.mode === 'bus') || trip?.legs.some((leg) => 'pattern' in leg && leg.pattern.mode === 'bus')
      ? region
      : undefined,
    files.shapes,
  );
  const rail = useAsked(patterns.some((p) => p.mode !== 'bus') || trip ? region : undefined, files.rail);
  const drawing = useMemo(
    () => (net ? draw(net, patterns, shapes.value, rail.value, trip) : undefined),
    [net, patterns, shapes.value, rail.value, trip],
  );
  const hour = Math.floor(minute / 60);
  const tracks = useMemo(() => {
    if (!volume.value || !net || stop) return drawing?.data;
    const features: GeoJSON.Feature<GeoJSON.Point>[] = [];
    for (const [id, bins] of Object.entries(volume.value.counts)) {
      const p = net.points[id],
        count = bins[hour * 2] + bins[hour * 2 + 1];
      if (!p || !count) continue;
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: p.position },
        properties: { code: id, count, volume: true },
      });
    }
    return { type: 'FeatureCollection' as const, features };
  }, [volume.value, net, stop, hour, drawing]);
  const pins = useMemo(() => {
    const list: MapPoint[] = [];
    if (!net || trip || pattern || r.lines || (!stop && (r.layer === 'volume' || r.layer === 'metro'))) return list;
    for (const [id, p] of Object.entries(net.points)) {
      const [x, y] = p.position;
      if (!stop && r.layer !== 'bus' && (!p.road || (view?.zoom ?? 0) < 13)) continue;
      if (r.layer === 'bus' && !p.road) continue;
      if (view && (x < view.west || x > view.east || y < view.south || y > view.north)) continue;
      list.push({ ...titles(p), id, position: p.position, region: net.region, type: p.road ? 'bus' : 'metro' });
    }
    for (const [id, ref, position] of exits.value ?? [])
      if (id === r.stop)
        list.push({ id: ref, position, region: net.region, type: 'entrance', name: ref, zh: ref, zhHant: ref });
    return list;
  }, [net, stop, r.stop, trip, pattern, r.lines, view, r.layer, exits.value]);
  const spot = useMemo(
    () => (entry ? { name: entry[1], position: entry[2] } : trip ? undefined : stop),
    [entry, trip, stop],
  );
  const playback = useMemo(() => {
    if (!live.value || !net || !liveStop) return;
    const features: GeoJSON.Feature<GeoJSON.Point>[] = [];
    for (const row of live.value.rows)
      if (row.position)
        features.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: row.position },
          properties: {
            id: arrivalPattern(net, liveStop, row)?.pattern.id ?? '',
            number: row.line,
            solo: true,
            stopped: true,
            bearing: 0,
          },
        });
    return { data: { type: 'FeatureCollection' as const, features } };
  }, [live.value, net, liveStop]);
  return {
    active,
    outside,
    now,
    liveStop,
    network,
    stop,
    pattern,
    patterns,
    day,
    minute,
    live,
    exits,
    entry,
    shapes,
    times,
    surface,
    walks,
    to,
    plans,
    journeys,
    journey: journeys.value?.[Number(r.run) || 0] ?? journeys.value?.[0],
    trip: plans.value?.[Number(r.run) || 0] ?? plans.value?.[0],
    volume,
    operations,
    drawing,
    tracks,
    rail,
    pins,
    spot,
    playback,
  };
}
export type CityTransit = ReturnType<typeof useCityTransit>;
