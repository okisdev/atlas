import 'maplibre-gl/dist/maplibre-gl.css';
import {
  Map as MapLibre,
  setWorkerUrl,
  type GeoJSONSource,
  type LngLatBoundsLike,
  type MapMouseEvent,
} from 'maplibre-gl';
import worker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { useEffect, useRef, useState } from 'react';
import type { Airport, Names } from 'atlas-pipeline/formats';
import { placeName, sizeOf } from './directory.ts';
import type { Kind } from './kinds.ts';
import { useWords } from './language.ts';
import land from './places.json';
import { DARK, labelsOf, LIGHT, styleOf } from './style.ts';
import type { Words } from './words/en.ts';

setWorkerUrl(worker);

const dark = matchMedia('(prefers-color-scheme: dark)');
const still = matchMedia('(prefers-reduced-motion: reduce)');
const narrow = matchMedia('(max-width: 759px)');
const byCode = new Map(land.map((place) => [place.code, place]));
/** The whole world where it fits, and a phone starts on one half of it. */
const world = () =>
  narrow.matches
    ? { center: [70, 26] as [number, number], zoom: 0.9 }
    : { center: [11, 28] as [number, number], zoom: Math.log2(innerWidth / 512) };
/** The bar and its card take the bottom of the map. */
const room = () =>
  narrow.matches
    ? { top: 64, right: 24, bottom: innerHeight * 0.55, left: 24 }
    : { top: 72, right: 72, bottom: Math.min(400, innerHeight * 0.42), left: 72 };

export interface Spot extends Names {
  position: [longitude: number, latitude: number];
}

interface WorldMapProps {
  /** What each place holds, drawn as a number when `counted`. */
  totals: Map<string, number>;
  counted: boolean;
  /** The places to show: the open one, or every home of the open brand. */
  chosen: string[];
  /** The places to color, which a search moves through without moving the map. */
  lit: string[];
  airports: Airport[];
  /** The open point: an airport, a city or where an address is. */
  spot: Spot | undefined;
  onAirport: (airport: Airport) => void;
  layers: Kind['layers'];
  onPlace: (code: string | undefined) => void;
}

const shareOf = (total: number, most: number) => Math.sqrt(total / most);

function pointsOf(totals: Map<string, number>, counted: boolean, words: Words): GeoJSON.FeatureCollection {
  const most = Math.max(1, ...totals.values());
  return {
    type: 'FeatureCollection',
    features: land
      .filter(({ code }) => totals.has(code))
      .map(({ code, center, size }) => {
        const total = totals.get(code)!;
        return {
          type: 'Feature',
          properties: {
            code,
            size,
            name: placeName(code, words),
            weight: counted ? total : size,
            count: counted ? total : 0,
            major: size > 2 || (counted ? shareOf(total, most) > 0.3 : total > 100),
            share: shareOf(total, most),
          },
          geometry: { type: 'Point', coordinates: center },
        };
      }),
  };
}

const airportsOf = (airports: Airport[]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: airports.map((airport) => {
    const { iata: code, name, zh, zhHant, position } = airport;
    return {
      type: 'Feature',
      properties: { code, name, zh, zhHant, rank: sizeOf(airport) },
      geometry: { type: 'Point', coordinates: position },
    };
  }),
});

const spotOf = (spot: Spot | undefined): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: spot
    ? [
        {
          type: 'Feature',
          properties: { name: spot.name, zh: spot.zh, zhHant: spot.zhHant },
          geometry: { type: 'Point', coordinates: spot.position },
        },
      ]
    : [],
});

export default function WorldMap({
  totals,
  counted,
  airports,
  spot,
  onAirport,
  chosen,
  lit,
  layers,
  onPlace,
}: WorldMapProps) {
  const element = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre>();
  const [ready, setReady] = useState(0);
  const words = useWords();
  const latest = useRef({ totals, counted, airports, words, onAirport, onPlace });
  latest.current = { totals, counted, airports, words, onAirport, onPlace };

  useEffect(() => {
    const draw = () =>
      styleOf(
        dark.matches ? DARK : LIGHT,
        pointsOf(latest.current.totals, latest.current.counted, latest.current.words),
        airportsOf(latest.current.airports),
        latest.current.words,
      );
    const created = new MapLibre({
      container: element.current!,
      style: draw(),
      ...world(),
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      maxPitch: 0,
      minZoom: 0.6,
      maxZoom: 9,
      fadeDuration: still.matches ? 0 : 260,
      locale: { 'Map.Title': latest.current.words.map },
    });
    created.touchZoomRotate.disableRotation();
    created.on('style.load', () => setReady((count) => count + 1));

    let hover: string | undefined;
    const light = (code: string | undefined) => {
      if (code === hover) return;
      if (hover) created.setFeatureState({ source: 'ground', sourceLayer: 'territory', id: hover }, { hover: false });
      if (code) created.setFeatureState({ source: 'ground', sourceLayer: 'territory', id: code }, { hover: true });
      hover = code;
      created.getCanvas().style.cursor = code ? 'pointer' : '';
    };
    const under = ({ point: { x, y } }: MapMouseEvent): string | undefined => {
      if (!created.getLayer('territory')) return;
      const near = created.queryRenderedFeatures(
        [
          [x - 7, y - 7],
          [x + 7, y + 7],
        ],
        { layers: ['place-name', 'place-dot', 'place-spot'] },
      )[0];
      return (near ?? created.queryRenderedFeatures([x, y], { layers: ['territory'] })[0])?.properties.code;
    };
    const airportUnder = ({ point: { x, y } }: MapMouseEvent): Airport | undefined => {
      if (!created.getLayer('airport')) return;
      const code = created.queryRenderedFeatures(
        [
          [x - 4, y - 4],
          [x + 4, y + 4],
        ],
        { layers: ['airport'] },
      )[0]?.properties.code;
      return code && latest.current.airports.find(({ iata }) => iata === code);
    };
    created.on('mousemove', (event) => {
      const airport = airportUnder(event);
      light(airport ? undefined : under(event));
      if (airport) created.getCanvas().style.cursor = 'pointer';
      else if (!hover) created.getCanvas().style.cursor = '';
    });
    created.on('mouseout', () => light(undefined));
    created.on('click', (event) => {
      const airport = airportUnder(event);
      if (airport) latest.current.onAirport(airport);
      else latest.current.onPlace(under(event));
    });
    const flip = () => {
      created.setStyle(draw());
      setReady((count) => count + 1);
    };
    dark.addEventListener('change', flip);
    setMap(created);
    return () => {
      dark.removeEventListener('change', flip);
      created.remove();
    };
  }, []);

  useEffect(() => {
    if (ready) void map!.getSource<GeoJSONSource>('places')?.setData(pointsOf(totals, counted, words));
  }, [map, ready, totals, counted, words]);
  useEffect(() => {
    if (!ready || !map!.getLayer('town')) return;
    map!.getCanvas().setAttribute('aria-label', words.map);
    for (const [layer, property, value] of labelsOf(words)) map!.setLayoutProperty(layer, property, value);
  }, [map, ready, words]);
  /** Two layers take turns, so that one kind fades into the next. */
  const turn = useRef<'a' | 'b'>('a');
  useEffect(() => {
    if (!ready || !map!.getLayer('heat-a')) return;
    const before = turn.current;
    if (counted) {
      turn.current = before === 'a' ? 'b' : 'a';
      const most = Math.max(1, ...totals.values());
      for (const { code } of land)
        map!.setFeatureState(
          { source: 'ground', sourceLayer: 'territory', id: code },
          { [turn.current]: shareOf(totals.get(code) ?? 0, most) },
        );
    }
    map!.setPaintProperty(`heat-${before}`, 'fill-opacity', 0);
    if (counted) map!.setPaintProperty(`heat-${turn.current}`, 'fill-opacity', 1);
  }, [map, ready, totals, counted]);
  useEffect(() => {
    if (!ready) return;
    for (const layer of ['rail', 'airport'] as const)
      if (map!.getLayer(layer))
        map!.setLayoutProperty(layer, 'visibility', layers?.includes(layer) ? 'visible' : 'none');
  }, [map, ready, layers]);
  useEffect(() => {
    if (ready) void map!.getSource<GeoJSONSource>('open')?.setData(spotOf(spot));
  }, [map, ready, spot]);

  const colored = lit.join(' ');
  useEffect(() => {
    if (!ready || !map!.getSource('places')) return;
    const places = colored.split(' ');
    for (const { code } of land) {
      const on = places.includes(code);
      map!.setFeatureState({ source: 'ground', sourceLayer: 'territory', id: code }, { on });
      map!.setFeatureState({ source: 'places', id: code }, { on });
    }
  }, [map, ready, colored]);
  const key = chosen.join(' ');
  useEffect(() => {
    if (!map) return;
    const motion = { duration: still.matches ? 0 : 900 };
    const frames = spot
      ? [[...spot.position, ...spot.position]]
      : key
          .split(' ')
          .flatMap((code) => byCode.get(code) ?? [])
          .map(({ frame }) => frame);
    if (!frames.length)
      return void map.flyTo({ ...world(), ...motion, padding: { top: 0, right: 0, bottom: 0, left: 0 } });
    const bounds: LngLatBoundsLike = [
      Math.min(...frames.map(([west]) => west)),
      Math.min(...frames.map(([, south]) => south)),
      Math.max(...frames.map(([, , east]) => east)),
      Math.max(...frames.map(([, , , north]) => north)),
    ];
    map.fitBounds(bounds, { padding: room(), maxZoom: 8, ...motion });
  }, [map, key, spot]);

  return <div className="map" ref={element} />;
}
