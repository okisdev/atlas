import { request as read } from '@okisdev/foundation';
import { arrivalBoard } from '../arrivals.ts';
import network from '../../../data/generated/transit/sg/bus-codes.json' with { type: 'json' };

import { trainBoard, railNotices } from '../hk-board.ts';
import { isJpLiveLine, jpStatusBoard, jpTrainBoard } from '../jp-board.ts';
import services from '../../../data/generated/transit/hk/boards.json' with { type: 'json' };

const boards = new Set<string>(services);
const stops = new Set(network);
export async function arrivals(request: Request, context: ExecutionContext) {
  const url = new URL(request.url);
  const code = /^\/transit\/sg\/arrivals\/(\d{5})$/.exec(url.pathname)?.[1];
  const hk = /^\/transit\/hk\/arrivals\/([A-Z]{2,3}-[A-Z0-9]{1,3})$/.exec(url.pathname)?.[1];
  const news = url.pathname === '/transit/hk/notices';
  const jpStatus = url.pathname === '/transit/jp/status';
  const jpLineRaw = /^\/transit\/jp\/trains\/([A-Za-z]+)$/.exec(url.pathname)?.[1];
  const jpLine = jpLineRaw && isJpLiveLine(jpLineRaw) ? jpLineRaw : undefined;
  if (!news && !jpStatus && !jpLine && !(hk && boards.has(hk)) && !(code && stops.has(code)))
    return new Response(null, { status: 404 });
  const [line, station] = hk?.split('-') ?? [];
  const ttl = news ? 60 : jpStatus ? 30 : jpLine ? 15 : hk ? 10 : 20;
  const source = news
    ? 'https://www.td.gov.hk/tc/special_news/trafficnews.xml'
    : jpStatus
      ? 'https://api-public.odpt.org/api/v4/odpt:TrainInformation?odpt:operator=odpt.Operator:Toei'
      : jpLine
        ? 'https://api-public.odpt.org/api/v4/odpt:Train?odpt:railway=odpt.Railway:Toei.' + jpLine
        : hk
          ? line === 'LR'
            ? 'https://rt.data.gov.hk/v1/transport/mtr/lrt/getSchedule?station_id=' + station + '&with_special=1'
            : 'https://rt.data.gov.hk/v1/transport/mtr/getSchedule.php?line=' + line + '&sta=' + station
          : 'https://arrivelah2.busrouter.sg/?id=' + code;
  const key = url.origin + url.pathname;
  const cache = typeof caches === 'undefined' ? undefined : caches.default;
  try {
    const stored = await cache?.match(key).catch(() => undefined);
    if (stored) return new Response(request.method === 'HEAD' ? null : stored.body, stored);
    if (request.method === 'HEAD') return new Response(null, { headers: { 'Content-Type': 'application/json' } });
    const upstream = await read(source, {
      within: 5500,
      limit: 256 * 1024,
      redirects: 'refuse',
      signal: request.signal,
    });
    if (upstream.status !== 200) throw new Error('Unavailable arrivals');
    const board = news
      ? railNotices(new TextDecoder().decode(upstream.body), Date.now())
      : jpStatus
        ? jpStatusBoard(upstream.json(), Date.now())
        : jpLine
          ? jpTrainBoard(jpLine, upstream.json(), Date.now())
          : hk
            ? trainBoard(hk, upstream.json(), Date.now())
            : arrivalBoard(code!, upstream.json(), Date.now());
    const response = Response.json(board, { headers: { 'Cache-Control': 'public, max-age=' + ttl } });
    if (cache && context) context.waitUntil(cache.put(key, response.clone()).catch(() => undefined));
    return response;
  } catch {
    return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '30' } });
  }
}
