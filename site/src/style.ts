import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';
import type { Words } from './words/en.ts';

export interface Palette {
  water: string;
  land: string;
  line: string;
  ink: string;
  quiet: string;
  accent: string;
  /** How full a territory is, from a few to the most. */
  few: string;
  most: string;
}
export const LIGHT: Palette = { water: '#e9ecef', land: '#fdfdfd', line: '#ccd0d5', ink: '#1c1c1e', quiet: '#7a7d82', accent: '#1d4ed8', few: '#e6edfc', most: '#8fb1f4' };
export const DARK: Palette = { water: '#101012', land: '#1f1f22', line: '#46464a', ink: '#ececee', quiet: '#98989e', accent: '#7aa7ff', few: '#262d3d', most: '#3f63ad' };

const ground = { source: 'ground' };
const wide = (...stops: number[]): ExpressionSpecification => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops] as unknown as ExpressionSpecification;
const state = (name: string): ExpressionSpecification => ['boolean', ['feature-state', name], false];

/** What the language changes on the map. */
export function labelsOf({ field, stack }: Words): [layer: string, property: 'text-field' | 'text-font', value: any][] {
  const name = ['coalesce', ['get', field], ['get', 'name']];
  return [
    ['town', 'text-field', name],
    ['airport', 'text-field', ['step', ['zoom'], ['get', 'code'], 6, ['format', ['get', 'code'], {}, '\n', {}, name, { 'font-scale': 0.85 }]]],
    ['town', 'text-font', stack],
    ['airport', 'text-font', stack],
    ['place-name', 'text-font', stack],
  ];
}

/**
 * The base map comes from `ground.mjs`: land, lakes and borders, then provinces, towns, railways and airports as they fit.
 * Railways and airports stay hidden until a kind asks for them.
 */
export function styleOf(palette: Palette, places: GeoJSON.GeoJSON, words: Words): StyleSpecification {
  const label = (layer: string) => Object.fromEntries(labelsOf(words).filter(([id]) => id === layer).map(([, property, value]) => [property, value]));
  const halo = { 'text-halo-color': palette.land, 'text-halo-width': 1.5 };
  const counted: ExpressionSpecification = ['>', ['get', 'count'], 0];
  const layers: LayerSpecification[] = [
    { id: 'water', type: 'background', paint: { 'background-color': palette.water } },
    { ...ground, id: 'land', type: 'fill', 'source-layer': 'territory', paint: { 'fill-color': palette.land, 'fill-antialias': false } },
    ...(['a', 'b'] as const).map((turn): LayerSpecification => ({
      ...ground, id: `heat-${turn}`, type: 'fill', 'source-layer': 'territory',
      paint: { 'fill-color': ['interpolate', ['linear'], ['coalesce', ['feature-state', turn], 0], 0, palette.land, 0.01, palette.few, 1, palette.most], 'fill-opacity': 0, 'fill-opacity-transition': { duration: 420, delay: 0 }, 'fill-antialias': false },
    })),
    { ...ground, id: 'territory', type: 'fill', 'source-layer': 'territory', paint: { 'fill-color': palette.accent, 'fill-opacity': ['case', state('on'), 0.12, state('hover'), 0.06, 0], 'fill-antialias': false } },
    { ...ground, id: 'lake', type: 'fill', 'source-layer': 'lake', paint: { 'fill-color': palette.water } },
    { ...ground, id: 'province', type: 'line', 'source-layer': 'province', minzoom: 3.5, paint: { 'line-color': palette.line, 'line-width': 0.5, 'line-opacity': 0.7 } },
    { ...ground, id: 'border', type: 'line', 'source-layer': 'border', paint: { 'line-color': palette.line, 'line-width': wide(1, 0.6, 6, 1.4) } },
    { ...ground, id: 'rail', type: 'line', 'source-layer': 'rail', minzoom: 3, layout: { visibility: 'none' }, paint: { 'line-color': palette.accent, 'line-opacity': 0.55, 'line-width': wide(3, 0.5, 8, 1.6) } },
    { id: 'place-spot', type: 'circle', source: 'places', filter: ['all', counted, ['<', ['get', 'size'], 0.5]], paint: { 'circle-color': palette.accent, 'circle-opacity': 0.75, 'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, ['+', 1.25, ['*', 3.5, ['get', 'share']]], 6, ['+', 3, ['*', 6, ['get', 'share']]]] } },
    { id: 'place-dot', type: 'circle', source: 'places', minzoom: 3, maxzoom: 7, filter: ['all', ['!', counted], ['<', ['get', 'size'], 0.5]], paint: { 'circle-color': ['case', state('on'), palette.accent, palette.quiet], 'circle-radius': ['case', state('on'), 4, 1.75] } },
    {
      ...ground, id: 'town', type: 'symbol', 'source-layer': 'town', minzoom: 4,
      layout: { ...label('town'), 'text-size': 11.5, 'symbol-sort-key': ['get', 'rank'], 'text-padding': 10 },
      paint: { 'text-color': palette.quiet, ...halo },
    },
    {
      ...ground, id: 'airport', type: 'symbol', 'source-layer': 'airport', minzoom: 4,
      layout: { visibility: 'none', ...label('airport'), 'text-size': 12, 'symbol-sort-key': ['get', 'rank'] },
      paint: { 'text-color': palette.accent, ...halo },
    },
    {
      id: 'place-name', type: 'symbol', source: 'places', maxzoom: 7, filter: ['step', ['zoom'], ['get', 'major'], 3, true],
      layout: {
        'text-field': ['case', counted, ['format', ['get', 'name'], {}, '\n', {}, ['to-string', ['get', 'count']], { 'font-scale': 0.95, 'text-color': palette.accent }], ['get', 'name']],
        ...label('place-name'), 'text-size': ['interpolate', ['linear'], ['zoom'], 1, 11, 5, 14], 'text-padding': 4,
        'text-variable-anchor-offset': ['case', ['>=', ['get', 'size'], 0.5], ['literal', ['center', [0, 0]]], ['literal', ['top', [0, 0.6], 'bottom', [0, -0.6], 'left', [0.7, 0], 'right', [-0.7, 0]]]],
        'symbol-sort-key': ['-', 0, ['get', 'weight']],
      },
      paint: { 'text-color': palette.ink, ...halo },
    },
  ];
  return {
    version: 8,
    sources: {
      ground: { type: 'vector', tiles: [`${location.origin}/ground/{z}/{x}/{y}.pbf`], maxzoom: 5, promoteId: { territory: 'code' } },
      places: { type: 'geojson', data: places, promoteId: 'code' },
    },
    layers,
  };
}
