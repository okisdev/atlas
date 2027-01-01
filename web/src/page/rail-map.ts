import type {
  RailTrack,
  RailStation,
  RailPoint,
  RailOverview,
  RailFacility,
  RailPath,
  Viewport,
} from 'atlas-pipeline/formats';
import { useMemo } from 'react';
import type { LayerSpecification } from 'maplibre-gl';
import { railFile, readRail, readPath, isRail, type RailView } from '../search/rail.ts';
import { useAsked } from './address.tsx';
import type { Route } from './route.ts';
import type { Words } from './words/en.ts';
import type { MapPoint } from './points.ts';

type Frame = [number, number, number, number];
export interface RailDrawing {
  data: GeoJSON.FeatureCollection;
  bounds?: Frame;
}

export function railLayers(dark: boolean, words: Words): LayerSpecification[] {
  const colors = dark ? ['#f49566', '#61c9a2', '#c9a6fb', '#86a8d1'] : ['#c64420', '#007f63', '#7c46ae', '#416b9c'];
  return [
    {
      id: 'rail-tracks',
      filter: ['all', ['==', ['geometry-type'], 'LineString'], ['!=', ['get', 'sketch'], true]],
      type: 'line',
      source: 'railways',
      paint: {
        'line-offset': ['coalesce', ['get', 'offset'], 0],
        'line-color': [
          'case',
          ['has', 'color'],
          ['to-color', ['get', 'color']],
          ['match', ['get', 'kind'], 'high-speed', colors[0], 'intercity', colors[1], 'suburban', colors[2], colors[3]],
        ],
        'line-width': ['interpolate', ['linear'], ['zoom'], 2, 0.65, 6, 1.35, 12, 2.4, 16, 4],
        'line-opacity': ['case', ['==', ['get', 'service'], true], 0.4, 0.85],
      },
    },
    {
      id: 'transit-sketch',
      source: 'railways',
      type: 'line',
      filter: ['==', ['get', 'sketch'], true],
      paint: {
        'line-color': ['to-color', ['get', 'color']],
        'line-opacity': 0.9,
        'line-width': 2.4,
        'line-dasharray': [2, 2],
      },
    },
    {
      id: 'urban-stop',
      source: 'railways',
      type: 'circle',
      filter: ['==', ['get', 'urban'], true],
      paint: {
        'circle-color': dark ? '#131c2c' : '#fff',
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, ['case', ['==', ['get', 'rank'], 0], 3, 1.3], 14, 4],
        'circle-stroke-color': ['to-color', ['get', 'color']],
        'circle-stroke-width': 1.6,
      },
    },
    {
      id: 'urban-name',
      source: 'railways',
      type: 'symbol',
      filter: ['==', ['get', 'urban'], true],
      minzoom: 9,
      layout: {
        'text-field': ['get', words.field],
        'text-font': words.stack,
        'text-size': 12,
        'text-variable-anchor': ['right', 'left', 'top', 'bottom'],
        'text-radial-offset': 0.65,
        'symbol-sort-key': ['get', 'rank'],
        'text-padding': 6,
      },
      paint: {
        'text-color': dark ? '#efeff1' : '#1c2438',
        'text-halo-color': dark ? '#15191c' : '#ffffff',
        'text-halo-width': 1.5,
      },
    },
    {
      id: 'tap-volume',
      source: 'railways',
      type: 'circle',
      filter: ['==', ['get', 'volume'], true],
      paint: {
        'circle-color': [
          'interpolate',
          ['linear'],
          ['get', 'count'],
          0,
          '#3485bc',
          20000,
          '#169688',
          100000,
          '#df891f',
          300000,
          '#d4403e',
        ],
        'circle-radius': ['interpolate', ['linear'], ['get', 'count'], 0, 1, 20000, 3, 100000, 6, 350000, 10],
        'circle-opacity': 0.72,
      },
    },
    {
      id: 'rail-hub',
      source: 'railways',
      type: 'circle',
      maxzoom: 6,
      filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-color': dark ? '#101012' : '#fff',
        'circle-stroke-color': dark ? '#9fbeff' : '#2448a2',
        'circle-radius': 3,
        'circle-stroke-width': 1.5,
      },
    },
    {
      id: 'rail-hub-name',
      source: 'railways',
      type: 'symbol',
      maxzoom: 6,
      filter: ['==', ['geometry-type'], 'Point'],
      layout: {
        'text-field': ['get', words.field],
        'text-font': words.stack,
        'text-variable-anchor': ['right', 'left', 'top', 'bottom'],
        'text-radial-offset': 0.55,
        'text-size': 11,
        'text-padding': 5,
        'symbol-sort-key': ['get', 'rank'],
      },
      paint: {
        'text-color': dark ? '#f5f5f7' : '#1a2845',
        'text-halo-color': dark ? '#191a20' : '#ffffff',
        'text-halo-width': 1.6,
      },
    },
    {
      id: 'rail-trip',
      filter: ['==', ['geometry-type'], 'LineString'],
      source: 'journey',
      type: 'line',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': dark ? '#86afff' : '#1d4ed8', 'line-width': 4, 'line-opacity': 0.93 },
    },
    {
      id: 'rail-call',
      source: 'journey',
      type: 'circle',
      filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-color': dark ? '#131c2c' : '#ffffff',
        'circle-radius': 5,
        'circle-stroke-color': dark ? '#86afff' : '#1d4ed8',
        'circle-stroke-width': 2,
      },
    },
    {
      id: 'rail-call-name',
      source: 'journey',
      type: 'symbol',
      filter: ['==', ['geometry-type'], 'Point'],
      layout: {
        'text-field': ['get', words.field],
        'text-font': words.stack,
        'text-size': 13,
        'text-variable-anchor': ['right', 'left', 'top', 'bottom'],
        'text-radial-offset': 0.8,
        'symbol-sort-key': ['get', 'rank'],
      },
      paint: {
        'text-color': dark ? '#efeff1' : '#102041',
        'text-halo-color': dark ? '#101012' : '#ffffff',
        'text-halo-width': 1.5,
      },
    },
  ];
}

function frameOf(paths: RailPoint[][]) {
  const frame: Frame = [180, 90, -180, -90];
  for (const path of paths)
    for (const [x, y] of path) {
      frame[0] = Math.min(x, frame[0]);
      frame[1] = Math.min(y, frame[1]);
      frame[2] = Math.max(x, frame[2]);
      frame[3] = Math.max(y, frame[3]);
    }
  return frame[0] === 180 ? undefined : frame;
}
function getOverview() {
  return railFile<RailOverview>('overview');
}
function getFacilities() {
  return railFile<RailFacility[]>('locations');
}
async function getTracks(key: string) {
  const parts = key.split(',');
  const tracks: RailTrack[] = [];
  let next = 0;
  async function load() {
    while (next < parts.length) tracks.push(...(await railFile<RailTrack[]>(parts[next++])));
  }
  await Promise.all(Array.from({ length: Math.min(parts.length, 3) }, load));
  return tracks;
}

function journeyOf(view: RailView, path?: RailPath): RailDrawing | undefined {
  if (!view.train) return;
  const paths = path?.segments.flatMap((s) => (s ? [s.path] : [])) ?? [];
  const positions = view.train.stops.flatMap(([code]) => {
    const position = view.codes.get(code)?.position;
    return position ? [position] : [];
  });
  const stops: GeoJSON.Feature<GeoJSON.Point>[] = [];
  for (const [index, [code]] of view.train.stops.entries()) {
    const s = view.codes.get(code);
    if (s?.position)
      stops.push({
        type: 'Feature',
        properties: {
          name: s.name,
          zh: s.zh,
          zhHant: s.zhHant,
          rank: index === 0 || index === view.train.stops.length - 1 ? 0 : 1,
        },
        geometry: { type: 'Point', coordinates: s.position },
      });
  }
  return {
    bounds: frameOf([...paths, positions]),
    data: {
      type: 'FeatureCollection',
      features: [
        ...stops,
        ...paths.map((coordinates): GeoJSON.Feature<GeoJSON.LineString> => ({
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates },
        })),
      ],
    },
  };
}

function tracksOf(view: RailView, overview: RailOverview, tracks?: RailTrack[]) {
  const data: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
  const lines = new Map(view.lines.map((l) => [l.id, l]));
  const active = (id: string) => (view.line ? view.line.id === id : lines.has(id));
  if (tracks) {
    for (const track of tracks) {
      const line = track.lines.find(active);
      if ((view.line || (!view.station && view.lines.length !== view.network.lines.length)) && !line) continue;
      data.features.push({
        type: 'Feature',
        properties: { line: line ?? '', kind: track.kind, service: !!track.service },
        geometry: { type: 'LineString', coordinates: track.path },
      });
    }
  } else if (!view.train) {
    for (const [id, coordinates] of overview) {
      if (!active(id)) continue;
      data.features.push({
        type: 'Feature',
        properties: { line: id, kind: lines.get(id)?.kind ?? 'conventional', service: false },
        geometry: { type: 'MultiLineString', coordinates },
      });
    }
  }
  if (!view.train && !tracks) {
    const counts = new Map<string, number>();
    for (const l of lines.values())
      if (active(l.id)) for (const id of l.stops) counts.set(id, (counts.get(id) ?? 0) + 1);
    for (const station of view.stations) {
      const count = counts.get(station.id) ?? 0;
      if (!station.position || count < (view.line ? 1 : view.lines.length < view.network.lines.length ? 2 : 5))
        continue;
      data.features.push({
        type: 'Feature',
        properties: {
          ...station,
          code: station.id,
          rank: -count,
          name: station.name.replace(/ Railway Station$/i, ''),
        },
        geometry: { type: 'Point', coordinates: station.position },
      });
    }
  }
  return data;
}

function pins(view: RailView, facilities?: RailFacility[], viewport?: Viewport): MapPoint[] {
  if (!view.train && (!viewport || viewport.zoom < 6)) return [];
  const stops = view.train
    ? view.train.stops.map(([code]) => view.codes.get(code)).filter((s): s is RailStation => !!s)
    : view.line
      ? view.stations.filter((s) => view.line!.stops.includes(s.id))
      : view.stations;
  const unique = new Map(stops.map((s) => [s.id, s]));
  if (!view.train && !view.line && !view.station) {
    const served = new Map<string, number>();
    for (const l of view.lines) for (const id of l.stops) served.set(id, (served.get(id) ?? 0) + 1);
    for (const id of unique.keys())
      if (!served.has(id) && view.lines.length !== view.network.lines.length) unique.delete(id);
  }
  const points: MapPoint[] = [];
  for (const s of unique.values())
    if (s.position) points.push({ ...s, type: 'railway', region: 'cn', position: s.position });
  if (viewport && facilities && !view.train)
    for (const s of facilities) {
      const [x, y] = s.position;
      if (s.type === 'station' || x < viewport.west || x > viewport.east || y < viewport.south || y > viewport.north)
        continue;
      points.push({ ...s, id: 'osm-' + s.id, type: 'railway', region: 'cn' });
    }
  return points;
}

export function useRail(route: Route, viewport?: Viewport) {
  const active = isRail(route);
  const asked = useAsked(active ? JSON.stringify(route) : undefined, readRail);
  const view = asked.value;
  const overview = useAsked(active && !route.train ? 'cn' : undefined, getOverview);
  const path = useAsked(view?.train && view.runs ? view.edition!.version + '/' + view.train.id : undefined, readPath);
  const cells =
    view && viewport && viewport.zoom >= 8
      ? view.network.cells.filter(
          ({ frame: [w, s, e, n] }) =>
            viewport.west <= e && viewport.east >= w && viewport.north >= s && viewport.south <= n,
        )
      : [];
  const detail = useAsked(
    cells.length && cells.length <= 12 ? cells.map((c) => c.file).join(',') : undefined,
    getTracks,
  );
  const facilities = useAsked(active && viewport && viewport.zoom >= 11 ? 'cn' : undefined, getFacilities);
  const tracks = useMemo(
    () => (view && (overview.value || detail.value) ? tracksOf(view, overview.value ?? [], detail.value) : undefined),
    [view, overview.value, detail.value],
  );
  const points = useMemo(
    () => (view ? pins(view, facilities.value, viewport) : []),
    [view, facilities.value, viewport],
  );
  const journey = useMemo(() => view && journeyOf(view, path.value), [view, path.value]);
  const bounds = useMemo(
    () =>
      view?.line && overview.value
        ? frameOf(overview.value.find(([id]) => id === view.line?.id)?.[1] ?? [])
        : undefined,
    [view, overview.value],
  );
  const spot = useMemo(() => {
    const s = view?.facility ?? view?.station;
    return s?.position ? { ...s, position: s.position } : undefined;
  }, [view]);
  const failed = [overview, detail, facilities].find((s) => s.failed);
  return { active, asked, path, tracks, points, journey, bounds, spot, failed };
}
