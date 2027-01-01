import type { AirportGuide, Station } from 'atlas-pipeline/formats';

type Connection = AirportGuide['connections'][number];
type Point = Station['position'];

export interface TransitPath {
  bounds: [number, number, number, number];
  stationIds: Set<string>;
  data: GeoJSON.FeatureCollection;
}

/** A missing station breaks the line so that gaps never look like direct connections. */
export function transitPath(line: Connection, positions: AirportGuide['stopPositions']): TransitPath | undefined {
  if (!positions || line.status === 'suspended') return;
  const stationIds = new Set<string>();
  const features: GeoJSON.Feature[] = [];
  const bounds: TransitPath['bounds'] = [180, 90, -180, -90];
  let previous: Point | undefined;
  for (const [index, stop] of line.stops.entries()) {
    const { station, name, zh, zhHant } = stop;
    const point = station && positions[station];
    if (!station || !point) {
      previous = undefined;
      continue;
    }
    stationIds.add(station);
    const [x, y] = point;
    bounds[0] = Math.min(bounds[0], x);
    bounds[1] = Math.min(bounds[1], y);
    bounds[2] = Math.max(bounds[2], x);
    bounds[3] = Math.max(bounds[3], y);
    if (previous)
      features.push({
        type: 'Feature',
        properties: { color: line.color },
        geometry: { type: 'LineString', coordinates: [previous, point] },
      });
    const transfer = Boolean(stop.interchange?.length);
    const rank = stop.airport ? 0 : transfer || index === 0 || index === line.stops.length - 1 ? 1 : 2;
    features.push({
      type: 'Feature',
      properties: { code: station, name, zh, zhHant, rank, transfer, color: line.color },
      geometry: { type: 'Point', coordinates: point },
    });
    previous = point;
  }
  if (stationIds.size < 2) return;
  return { stationIds, bounds, data: { type: 'FeatureCollection', features } };
}
