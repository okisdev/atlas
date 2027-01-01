import type { Hotel, PageCity, Station } from 'atlas-pipeline/formats';
import type { Route } from './route.ts';

export interface Viewport {
  west: number;
  south: number;
  east: number;
  north: number;
  zoom: number;
}

export interface MapPoint extends Pick<Hotel, 'id' | 'region' | 'position' | 'name' | 'zh' | 'zhHant'> {
  type: Station['type'] | 'hotel' | 'store' | 'hospital' | 'university';
  brand?: string;
  near?: true;
}

export function pointRoute({ type, region, brand, id }: MapPoint): Route {
  if (type === 'hotel' || type === 'store') return { place: region, id: brand, [type]: id };
  if (type === 'hospital' || type === 'university') return { place: region, [type]: id };
  return { place: region, station: id };
}

export const pointKey = ({ type, region, brand, id }: MapPoint) => [type, region, brand, id].join('/');

export function locationsOf(points: MapPoint[]): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: 'FeatureCollection',
    features: points
      .filter((point) => !point.near)
      .map((point) => {
        const { type, name, zh, zhHant, position } = point;
        return {
          type: 'Feature',
          properties: { code: pointKey(point), type, name, zh, zhHant },
          geometry: { type: 'Point', coordinates: position },
        };
      }),
  };
}

export function citiesOf(cities: PageCity[]): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: 'FeatureCollection',
    features: cities.map(({ id, name, zh, zhHant, population = 0, position }) => ({
      type: 'Feature',
      properties: { code: id, name, zh, zhHant, population },
      geometry: { type: 'Point', coordinates: position },
    })),
  };
}
