import { call, request } from '@okisdev/foundation';
import { destinationTiles, tileAt } from '../tiles.ts';

interface Connection {
  saveData?: boolean;
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
}

export function canPreload() {
  const { connection, onLine } = navigator as Navigator & { connection?: Connection };
  return (
    onLine !== false &&
    !connection?.saveData &&
    !['slow-2g', '2g', '3g'].includes(connection?.effectiveType ?? '') &&
    (connection?.downlink ?? Infinity) >= 1 &&
    (connection?.rtt ?? 0) < 400
  );
}

export function detailReader(origin: string) {
  async function fetchTile(path: string, signal: AbortSignal) {
    const { body } = await request(new URL(path, origin), {
      within: 10_000,
      signal,
      attempts: 2,
      redirects: 'refuse',
      limit: 1024 * 1024,
    });
    return body;
  }

  const ahead = new Map<string, Promise<Uint8Array>>();
  let controller: AbortController | undefined;
  let arrival: PromiseWithResolvers<void> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  function land() {
    clearTimeout(deadline);
    arrival?.resolve();
    arrival = undefined;
  }
  function cancel() {
    land();
    controller?.abort();
    controller = undefined;
    ahead.clear();
  }

  function aim(center: number[], zoom: number, width: number, height: number, from: number) {
    cancel();
    const paths = destinationTiles(center, zoom, width, height);
    if (!paths.length) return;
    controller = new AbortController();
    const { signal } = controller;
    arrival = Promise.withResolvers<void>();
    deadline = setTimeout(land, 1500);
    if (!canPreload()) return;
    if (zoom - from >= 3) paths.unshift(...destinationTiles(center, zoom - 2, 1, 1));
    for (const path of new Set(paths)) {
      const file = fetchTile(path, signal);
      ahead.set(path, file);
      void file.catch(() => {
        if (ahead.get(path) === file) ahead.delete(path);
      });
    }
  }

  async function load(path: string, signal: AbortSignal) {
    if (!tileAt(path)) return new ArrayBuffer(0);
    return call('map tile', { signal, within: 10_000 }, async ({ signal }) => {
      const ready = ahead.get(path);
      if (ready) {
        const body = await ready.catch(() => undefined);
        if (body) return body.slice().buffer;
      } else if (arrival) await arrival.promise;
      signal.throwIfAborted();
      return (await fetchTile(path, signal)).slice().buffer;
    });
  }
  return { aim, land, cancel, load };
}
