import type { Airport } from 'atlas-pipeline/formats';

type Position = Airport['position'];
type Frame = [west: number, south: number, east: number, north: number];
const rad = Math.PI / 180;
const near = (longitude: number, origin: number) => longitude + 360 * Math.round((origin - longitude) / 360);

/** MapLibre wraps the tiles. Keep the arc continuous in the world copy where it starts. */
function arc([west, start]: Position, [east, end]: Position) {
  const a = start * rad;
  const b = end * rad;
  const delta = (east - west) * rad;
  const x = Math.cos(b) * Math.sin(delta);
  const y = Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(delta);
  const bearing = Math.atan2(x, y);
  const angle = Math.atan2(Math.hypot(x, y), Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(delta));
  const steps = Math.max(2, Math.ceil(angle / rad));
  const points: Position[] = [[west, start]];
  for (let i = 1; i < steps; i++) {
    const distance = (angle * i) / steps;
    const forward = Math.cos(distance);
    const north = Math.cos(bearing) * Math.sin(distance);
    const right = Math.sin(bearing) * Math.sin(distance);
    const horizontal = forward * Math.cos(a) - north * Math.sin(a);
    const vertical = forward * Math.sin(a) + north * Math.cos(a);
    const longitude = west + Math.atan2(right, horizontal) / rad;
    const latitude = Math.atan2(vertical, Math.hypot(horizontal, right)) / rad;
    points.push([near(longitude, points[i - 1][0]), Math.max(-85.051129, Math.min(85.051129, latitude))]);
  }
  points.push([near(east, points.at(-1)![0]), end]);
  return points;
}

/** Cut the world in the widest gap crossed by no route. */
function frameOf(routes: Frame[]): Frame | undefined {
  if (routes.length < 2) return routes[0];
  routes.sort(([a], [b]) => a - b);
  let south = 90;
  let north = -90;
  let east = -Infinity;
  for (const [, bottom, right, top] of routes) {
    south = Math.min(south, bottom);
    north = Math.max(north, top);
    east = Math.max(east, right - 360);
  }
  let west = -180;
  let gap = 0;
  for (const [left, , right] of routes) {
    if (left - east > gap) {
      gap = left - east;
      west = left;
    }
    east = Math.max(east, right);
  }
  return [west, south, west + 360 - gap, north];
}

export function flightsOf(airports: Pick<Airport, 'iata' | 'position'>[], codes: string[]) {
  const positions = new Map(airports.map(({ iata, position }) => [iata, position]));
  const stops = new Map<string, number>();
  const routes = new Map<string, Frame>();
  const data: GeoJSON.FeatureCollection<GeoJSON.LineString | GeoJSON.Point> = {
    type: 'FeatureCollection',
    features: [],
  };
  for (const code of codes) {
    const [from, to] = code.split('-');
    const start = positions.get(from);
    const end = positions.get(to);
    if (!start || !end || from === to || routes.has(code)) continue;
    const coordinates = arc(start, end);
    const longitudes = coordinates.map(([lng]) => lng);
    const latitudes = coordinates.map(([, lat]) => lat);
    const west = Math.min(...longitudes);
    const offset = west < -180 ? 360 : 0;
    routes.set(code, [west + offset, Math.min(...latitudes), Math.max(...longitudes) + offset, Math.max(...latitudes)]);
    data.features.push({ type: 'Feature', properties: { code }, geometry: { type: 'LineString', coordinates } });
    for (const stop of [from, to]) stops.set(stop, (stops.get(stop) ?? 0) + 1);
  }
  for (const [code, count] of stops)
    data.features.push({
      type: 'Feature',
      properties: { code, count },
      geometry: { type: 'Point', coordinates: positions.get(code)! },
    });
  const bounds = frameOf([...routes.values()]);
  if (bounds && routes.size > 1) {
    const latitudes = [...stops.keys()].map((code) => positions.get(code)![1]);
    bounds[1] = Math.min(...latitudes);
    bounds[3] = Math.max(...latitudes);
  }
  return { data, routes, stops, bounds };
}
