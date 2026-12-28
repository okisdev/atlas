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
import type { Airport, Names, Station } from 'atlas-pipeline/formats';
import { placeName, sizeOf } from './directory.ts';
import type { Stay } from './hotels.tsx';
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

export interface Spot extends Pick<Names, 'name'>, Partial<Omit<Names, 'name'>> {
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
  /** The open point: an airport, a hotel, a city or where an address is. */
  spot: Spot | undefined;
  onAirport: (airport: Airport) => void;
  /** The stations of the open place, once they are here. */
  stations: Station[] | undefined;
  onStation: (station: Station) => void;
  /** The hotels of the open brand, once they are here. */
  hotels: Stay[] | undefined;
  onHotel: (hotel: Stay) => void;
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

const stationsOf = (stations: Station[]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: stations.map(({ id: code, name, zh, zhHant, position }) => ({
    type: 'Feature',
    properties: { code, name, zh, zhHant },
    geometry: { type: 'Point', coordinates: position },
  })),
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

const hotelsOf = (hotels: Stay[]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: hotels.map(({ id: code, name, zh, zhHant, position }) => ({
    type: 'Feature',
    /* Eleven hotels need larger dots on a world map than seven thousand. */
    properties: { code, name, zh, zhHant, dot: hotels.length < 100 ? 4 : hotels.length < 1000 ? 2.5 : 1.5 },
    geometry: { type: 'Point', coordinates: position },
  })),
});

export default function WorldMap({
  totals,
  counted,
  airports,
  spot,
  onAirport,
  stations,
  onStation,
  hotels,
  onHotel,
  chosen,
  lit,
  layers,
  onPlace,
}: WorldMapProps) {
  const element = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre>();
  const [ready, setReady] = useState(0);
  const words = useWords();
  const latest = useRef({ totals, counted, airports, stations, hotels, words, onAirport, onStation, onHotel, onPlace });
  latest.current = { totals, counted, airports, stations, hotels, words, onAirport, onStation, onHotel, onPlace };

  useEffect(() => {
    const draw = () =>
      styleOf(
        dark.matches ? DARK : LIGHT,
        pointsOf(latest.current.totals, latest.current.counted, latest.current.words),
        airportsOf(latest.current.airports),
        stationsOf(latest.current.stations ?? []),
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
    const codeUnder = ({ point: { x, y } }: MapMouseEvent, layer: string): string | undefined =>
      created.getLayer(layer) &&
      created.queryRenderedFeatures(
        [
          [x - 4, y - 4],
          [x + 4, y + 4],
        ],
        { layers: [layer] },
      )[0]?.properties.code;
    /** What a press here opens instead of a place. */
    const pointUnder = (event: MapMouseEvent): (() => void) | undefined => {
      const { airports, stations, hotels, onAirport, onStation, onHotel } = latest.current;
      const code = codeUnder(event, 'hotel');
      const hotel = code && hotels?.find(({ id }) => id === code);
      if (hotel) return () => onHotel(hotel);
      const iata = codeUnder(event, 'airport');
      const airport = iata && airports.find((airport) => airport.iata === iata);
      if (airport) return () => onAirport(airport);
      const stop = codeUnder(event, 'station');
      const station = stop && stations?.find(({ id }) => id === stop);
      return station ? () => onStation(station) : undefined;
    };
    created.on('mousemove', (event) => {
      const point = pointUnder(event);
      light(point ? undefined : under(event));
      if (point) created.getCanvas().style.cursor = 'pointer';
      else if (!hover) created.getCanvas().style.cursor = '';
    });
    created.on('mouseout', () => light(undefined));
    created.on('click', (event) => {
      const point = pointUnder(event);
      if (point) point();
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
    for (const [layer, group] of [
      ['rail', 'rail'],
      ['station', 'rail'],
      ['airport', 'airport'],
    ] as const)
      if (map!.getLayer(layer))
        map!.setLayoutProperty(layer, 'visibility', layers?.includes(group) ? 'visible' : 'none');
  }, [map, ready, layers]);
  useEffect(() => {
    if (ready) void map!.getSource<GeoJSONSource>('open')?.setData(spotOf(spot));
  }, [map, ready, spot]);
  useEffect(() => {
    if (ready) void map!.getSource<GeoJSONSource>('stations')?.setData(stationsOf(stations ?? []));
  }, [map, ready, stations]);
  useEffect(() => {
    if (ready) void map!.getSource<GeoJSONSource>('hotels')?.setData(hotelsOf(hotels ?? []));
  }, [map, ready, hotels]);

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
    const west = Math.min(...frames.map(([west]) => west));
    const east = Math.max(...frames.map(([, , east]) => east));
    /* A brand on most continents would show them twice. */
    if (!frames.length || east - west > 270)
      return void map.flyTo({ ...world(), ...motion, padding: { top: 0, right: 0, bottom: 0, left: 0 } });
    const bounds: LngLatBoundsLike = [
      west,
      Math.min(...frames.map(([, south]) => south)),
      east,
      Math.max(...frames.map(([, , , north]) => north)),
    ];
    map.fitBounds(bounds, { padding: room(), maxZoom: 8, ...motion });
  }, [map, key, spot]);

  return <div className="map" ref={element} />;
}
