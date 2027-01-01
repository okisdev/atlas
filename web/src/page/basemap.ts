import { request } from '@okisdev/foundation';
import { addProtocol, type ExpressionSpecification, type LayerSpecification } from 'maplibre-gl';
import { tileAt } from '../tiles.ts';
import type { Palette } from './style.ts';
import type { Words } from './words/en.ts';

export function registerBasemap() {
  addProtocol('atlas', async ({ url }, { signal }) => {
    const path = url.slice('atlas://map'.length);
    if (!tileAt(path)) return { data: new ArrayBuffer(0) };
    const { body } = await request(new URL(path, location.origin), {
      within: 10_000,
      signal,
      attempts: 2,
      redirects: 'refuse',
      limit: 1024 * 1024,
    });
    return { data: body.slice().buffer };
  });
}

export function localName({ field }: Pick<Words, 'field'>): ExpressionSpecification {
  const language = field === 'zhHant' ? 'zh-Hant' : field === 'zh' ? 'zh-Hans' : 'en';
  return ['coalesce', ['get', 'name:' + language], ['get', field === 'name' ? 'name' : 'name:zh'], ['get', 'name'], ''];
}

export function localLayers(colors: Palette, words: Words): LayerSpecification[] {
  const night = colors.land === '#1f1f22';
  const source = 'detail';
  const road = night ? '#52555c' : '#ffffff';
  const paving = night ? '#2c2e33' : '#eeeff1';
  const edge = night ? '#3c4049' : '#d7dadd';
  const green = night ? '#203a35' : '#dcebe2';
  const water = night ? '#142b40' : '#c6deec';
  const kind: ExpressionSpecification = ['get', 'kind'];
  const detail: ExpressionSpecification = ['get', 'kind_detail'];
  const text = { 'text-font': words.stack, 'text-field': localName(words), 'text-size': 11, 'text-padding': 4 };
  const paint = { 'text-color': colors.quiet, 'text-halo-color': colors.land, 'text-halo-width': 1.3 };
  const fade: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], 6, 0, 9, 1];
  return [
    {
      id: 'terrain',
      source,
      'source-layer': 'earth',
      type: 'fill',
      paint: { 'fill-color': paving, 'fill-opacity': fade, 'fill-antialias': false },
    },
    {
      id: 'parks',
      source,
      'source-layer': 'landuse',
      type: 'fill',
      minzoom: 8,
      filter: [
        'in',
        kind,
        [
          'literal',
          [
            'park',
            'forest',
            'wood',
            'nature_reserve',
            'grass',
            'recreation_ground',
            'garden',
            'golf_course',
            'aerodrome',
            'hospital',
            'university',
          ],
        ],
      ],
      paint: {
        'fill-color': ['match', kind, 'aerodrome', colors.few, ['hospital', 'university'], edge, green],
        'fill-opacity': 0.8,
      },
    },
    {
      id: 'shore',
      source,
      'source-layer': 'water',
      type: 'fill',
      filter: ['==', ['geometry-type'], 'Polygon'],
      paint: { 'fill-color': water, 'fill-opacity': fade, 'fill-antialias': false },
    },
    {
      id: 'river',
      source,
      'source-layer': 'water',
      type: 'line',
      minzoom: 10,
      filter: ['==', ['geometry-type'], 'LineString'],
      paint: { 'line-color': water, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.7, 16, 3] },
    },
    {
      id: 'blocks',
      source,
      'source-layer': 'buildings',
      type: 'fill',
      minzoom: 13,
      paint: {
        'fill-color': night ? '#45494f' : '#dcdfe4',
        'fill-outline-color': edge,
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 15, 0.95],
      },
    },
    {
      id: 'minor-streets',
      source,
      'source-layer': 'roads',
      type: 'line',
      minzoom: 12,
      filter: ['match', kind, 'minor_road', true, 'path', ['>=', ['zoom'], 15], false],
      paint: {
        'line-color': road,
        'line-opacity': 0.85,
        'line-width': [
          'interpolate',
          ['exponential', 1.5],
          ['zoom'],
          12,
          0.6,
          16,
          ['case', ['==', kind, 'path'], 1.4, 5],
        ],
      },
    },
    ...[true, false].map((outline): LayerSpecification => ({
      id: outline ? 'street-edge' : 'streets',
      source,
      'source-layer': 'roads',
      type: 'line',
      minzoom: 8,
      filter: ['in', kind, ['literal', ['major_road', 'highway', 'aeroway']]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': outline
          ? edge
          : ['match', kind, 'highway', night ? '#777368' : '#fff3cf', 'aeroway', night ? '#666b75' : '#b5bcc7', road],
        'line-width': [
          'interpolate',
          ['exponential', 1.4],
          ['zoom'],
          8,
          outline ? 1 : 0.6,
          12,
          outline ? 3 : 2,
          16,
          ['+', outline ? 2 : 0, ['match', kind, 'highway', 12, 'aeroway', 5, 8]],
        ],
        'line-opacity': ['case', ['==', ['get', 'is_tunnel'], true], 0.45, 1],
      },
    })),
    {
      id: 'tracks',
      source,
      'source-layer': 'roads',
      type: 'line',
      minzoom: 10,
      filter: [
        'all',
        ['==', kind, 'rail'],
        ['in', detail, ['literal', ['rail', 'subway', 'light_rail', 'monorail', 'tram', 'funicular']]],
        ['!', ['has', 'service']],
      ],
      paint: {
        'line-color': ['case', ['==', detail, 'rail'], colors.quiet, colors.accent],
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 16, 2.3],
        'line-opacity': 0.65,
      },
    },
    {
      id: 'street-name',
      source,
      'source-layer': 'roads',
      type: 'symbol',
      minzoom: 13,
      filter: ['all', ['has', 'name'], ['in', kind, ['literal', ['highway', 'major_road', 'minor_road']]]],
      layout: { ...text, 'symbol-placement': 'line', 'symbol-spacing': 320, 'text-max-angle': 25 },
      paint,
    },
    {
      id: 'neighbourhood',
      source,
      'source-layer': 'places',
      type: 'symbol',
      minzoom: 10,
      filter: [
        'all',
        ['in', kind, ['literal', ['neighbourhood', 'macrohood', 'locality']]],
        ['!', ['in', detail, ['literal', ['city', 'country']]]],
        ['>=', ['zoom'], ['coalesce', ['get', 'min_zoom'], 10]],
      ],
      layout: { ...text, 'symbol-sort-key': ['coalesce', ['get', 'sort_key'], 0], 'text-padding': 12, 'text-size': 12 },
      paint: { ...paint, 'text-color': colors.ink },
    },
  ];
}
