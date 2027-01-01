import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import regions from './area-regions.json' with { type: 'json' };

export const areaRegions = new Set<string>(regions);

export interface Area {
  id: string;
  region: string;
  level: 'region' | 'district';
  name: string;
  zh: string;
  zhHant: string;
  subdivision?: string;
  city?: string;
  center: [number, number];
  frame: [number, number, number, number];
}

export type AreaFeature = Feature<Polygon | MultiPolygon, Area>;
export type AreaFile = FeatureCollection<Polygon | MultiPolygon, Area> & { notice: string };
