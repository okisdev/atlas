import { request as read } from '@okisdev/foundation';
import { arrivalBoard } from '../arrivals.ts';
import network from '../../../data/generated/transit/sg/bus-codes.json' with { type: 'json' };

const stops = new Set(network);
export async function arrivals(request: Request, context: ExecutionContext) {
  const url = new URL(request.url);
  const code = /^\/transit\/sg\/arrivals\/(\d{5})$/.exec(url.pathname)?.[1];
  if (!code || !stops.has(code)) return new Response(null, { status: 404 });
  const key = url.origin + url.pathname;
  const cache = typeof caches === 'undefined' ? undefined : caches.default;
  try {
    const stored = await cache?.match(key).catch(() => undefined);
    if (stored) return new Response(request.method === 'HEAD' ? null : stored.body, stored);
    if (request.method === 'HEAD') return new Response(null, { headers: { 'Content-Type': 'application/json' } });
    const upstream = await read('https://arrivelah2.busrouter.sg/?id=' + code, {
      within: 5500,
      limit: 256 * 1024,
      redirects: 'refuse',
      signal: request.signal,
    });
    if (upstream.status !== 200) throw new Error('Unavailable arrivals');
    const board = arrivalBoard(code, upstream.json(), Date.now());
    const response = Response.json(board, { headers: { 'Cache-Control': 'public, max-age=20' } });
    if (cache && context) context.waitUntil(cache.put(key, response.clone()).catch(() => undefined));
    return response;
  } catch {
    return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '30' } });
  }
}
