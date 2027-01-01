import type { MapCell, MapPoint, PageDirectory, Viewport } from 'atlas-pipeline/formats';
import { useEffect, useMemo, useState } from 'react';
import { catalog } from '../catalog.ts';
import { kindOf, ORGANIZATIONS, PUBLIC, RAILWAY, TRAVEL } from '../page/kinds.ts';
import type { Route } from '../page/route.ts';

type Directory = Pick<PageDirectory, 'brands' | 'groups' | 'stores' | 'hotels'>;
const maxCells = 40;
const parallel = 4;

function selection(directory: Directory, route: Route, zoom: number) {
  const { kind, type, id, station, airport, hotel, store, hospital, university } = route;
  const focused = !!(station || airport || hotel || store || hospital || university);
  const stations = focused || (!id && (!kind || (kind === TRAVEL.id && (!type || type === RAILWAY))));
  const institutions = ORGANIZATIONS.filter(({ type: subject, part }) =>
    focused ? route[part] : !id && (!kind || (kind === PUBLIC.id && (!type || type === subject))),
  ).map(({ part }) => part);
  const brands = new Set<string>();
  if (id) {
    for (const key of [id, ...(Object.hasOwn(directory.groups, id) ? directory.groups[id] : [])]) {
      if (Object.hasOwn(directory.hotels, key) || Object.hasOwn(directory.stores, key)) brands.add(key);
    }
  } else if (!focused && (kind || zoom >= 12)) {
    for (const brand of directory.brands)
      if (
        (!kind || kindOf(brand).id === kind) &&
        (!type || brand.type === type) &&
        (directory.hotels[brand.id] || directory.stores[brand.id])
      )
        brands.add(brand.id);
  }
  return { stations, institutions, brands };
}

/** Longitudes may cross the date line or be in another copy of the world. */
function windowOf({ west, east, north, south }: Viewport) {
  const offset = Math.floor((west + 180) / 360) * 360;
  const start = west - offset;
  const end = east - offset + (east < west ? 360 : 0);
  return (left: number, bottom: number, right: number, top: number) =>
    south <= top && north >= bottom && ((right >= start && left <= end) || left <= end - 360 || right >= start + 360);
}

export function viewportReader(directory: Directory, origin: string) {
  const labels = new Map(directory.brands.map((b) => [b.id, b]));
  const cache = new Map<string, MapPoint[]>();
  let index: MapCell[] | undefined;
  let revision = '';

  return async (view: Viewport, route: Route, signal: AbortSignal) => {
    if (view.zoom < 10) return;
    const { stations, institutions, brands } = selection(directory, route, view.zoom);
    const landmarks = stations || institutions.length > 0;
    if (!landmarks && !brands.size) return [];
    const intersects = windowOf(view);
    const batch = new AbortController();
    const stop = AbortSignal.any([signal, batch.signal, AbortSignal.timeout(15_000)]);
    try {
      index ??= await catalog<MapCell[]>(origin, 'catalog/map/index.json' + revision, undefined, stop);
      const cells = index.filter(
        ({ west, south, east, north, layer }) =>
          (layer === 'landmarks' ? landmarks : brands.size) && intersects(west, south, east, north),
      );
      if (cells.length > maxCells) return;
      const selected = cells.map(() => [] as MapPoint[]);
      let next = 0;
      async function load() {
        while (next < cells.length) {
          stop.throwIfAborted();
          const i = next++;
          const { id } = cells[i];
          if (!/^[0-9a-f]{16}$/.test(id)) throw new Error('Invalid map cell ID');
          const points =
            cache.get(id) ?? (await catalog<MapPoint[]>(origin, `catalog/map/${id}.json`, undefined, stop));
          stop.throwIfAborted();
          for (const point of points) {
            const {
              type,
              region,
              brand,
              position: [x, y],
              near,
            } = point;
            if (near || (route.place && route.place !== region) || !intersects(x, y, x, y)) continue;
            if (type === 'hotel' || type === 'store') {
              if (!brand || !brands.has(brand)) continue;
              const label = labels.get(brand);
              if (type === 'store' && label) {
                const suffix = point.name === brand || point.name === label.name ? '' : ' · ' + point.name;
                selected[i].push({
                  ...point,
                  name: label.name + suffix,
                  zh: label.zh + suffix,
                  zhHant: label.zhHant + suffix,
                });
                continue;
              }
            } else if (type === 'hospital' || type === 'university' ? !institutions.includes(type) : !stations)
              continue;
            selected[i].push(point);
          }
          cache.delete(id);
          cache.set(id, points);
          if (cache.size > maxCells) cache.delete(cache.keys().next().value!);
        }
      }
      await Promise.all(Array.from({ length: Math.min(cells.length, parallel) }, load));
      return selected.flat();
    } catch (error) {
      batch.abort();
      if (!signal.aborted) {
        index = undefined;
        revision = '?retry=' + Date.now();
      }
      throw error;
    }
  };
}

/** At overview scales or when nearby files are unavailable, the current directory selection still works. */
export function useViewportPoints(view: Viewport | undefined, directory: Directory | undefined, route: Route) {
  const read = useMemo(() => directory && viewportReader(directory, location.origin), [directory]);
  const [attempt, setAttempt] = useState(0);
  const { place, kind, type, id, airport, station, hotel, store, hospital, university } = route;
  const request = useMemo(
    () => ({ view, place, kind, type, id, airport, station, hotel, store, hospital, university }),
    [view, place, kind, type, id, airport, station, hotel, store, hospital, university],
  );
  const [result, setResult] = useState<{ request: typeof request; points?: MapPoint[]; failed?: boolean }>();
  useEffect(() => {
    if (!read || !request.view) return;
    const controller = new AbortController();
    const { signal } = controller;
    read(request.view, request, signal).then(
      (points) => {
        if (!signal.aborted) setResult({ request, points });
      },
      () => {
        if (!signal.aborted) setResult({ request, failed: true });
      },
    );
    return () => controller.abort();
  }, [read, request, attempt]);
  const current = result?.request === request ? result : undefined;
  return { points: current?.points, failed: !!current?.failed, retry: () => setAttempt((n) => n + 1) };
}
