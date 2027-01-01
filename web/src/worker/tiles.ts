import { call } from '@okisdev/foundation';
import { PMTiles, ResolvedValueCache } from 'pmtiles';
import { tileAt } from '../tiles.ts';

const directories = new ResolvedValueCache(64);

export async function handleTile(request: Request, bucket: R2Bucket, context: ExecutionContext) {
  const url = new URL(request.url);
  const tile = tileAt(url.pathname);
  if (!tile) return new Response(null, { status: 404 });
  const { key, z, x, y } = tile;
  const head = request.method === 'HEAD';
  const cache = typeof caches === 'undefined' ? undefined : caches.default;
  const address = url.origin + url.pathname;
  try {
    return await call('map tile', { within: 8000, signal: request.signal }, async ({ signal }) => {
      const hit = await cache?.match(address).catch(() => undefined);
      if (hit) return new Response(head ? null : hit.body, hit);
      const archive = new PMTiles(
        {
          getKey: () => key,
          async getBytes(offset, length) {
            signal.throwIfAborted();
            if (length > 1024 * 1024) throw new Error('Map range too large');
            const part = await bucket.get(key, { range: { offset, length } });
            if (!part) throw new Error('Missing regional map');
            const data = await part.arrayBuffer();
            if (data.byteLength !== length) throw new Error('Incomplete map range');
            return { data, etag: part.etag };
          },
        },
        directories,
      );
      const data = await archive.getZxy(z, x, y, signal);
      if (!data) return new Response(null, { status: 204 });
      const response = new Response(head ? null : data.data, {
        headers: {
          'Content-Type': 'application/vnd.mapbox-vector-tile',
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      });
      if (!head && cache) context.waitUntil(cache.put(address, response.clone()).catch(() => undefined));
      return response;
    });
  } catch {
    return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
