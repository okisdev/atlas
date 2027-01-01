import { request } from '@okisdev/foundation';

export const BATCH_BYTES = 64 * 1024;
export type IconIndex = Record<string, [batch: number, offset: number, size: number, digest: string]>;

declare global {
  interface ImportMeta {
    readonly iconIndex?: IconIndex;
  }
}

const index = import.meta.iconIndex;

export async function iconAsset(input: Request, assets: Fetcher, name: string): Promise<Response> {
  if (name.endsWith('.bin')) return new Response(null, { status: 404 });
  if (!index || !Object.hasOwn(index, name)) return assets.fetch(input);
  const [batch, offset, size, digest] = index[name];
  const answer = await request(new URL(`/latest/icons/${batch}.bin`, input.url), {
    within: 5000,
    limit: BATCH_BYTES,
    signal: input.signal,
    redirects: 'refuse',
    fetch: (req) => assets.fetch(req),
  });
  const bytes = answer.body.slice(offset, offset + size);
  const actual = await crypto.subtle.digest('SHA-256', bytes);
  if (answer.status !== 200 || btoa(String.fromCharCode(...new Uint8Array(actual))) !== digest)
    throw new Error('Incomplete icon batch');

  const headers = new Headers();
  for (const key of ['Content-Security-Policy', 'Referrer-Policy', 'CF-Cache-Status']) {
    const value = answer.headers.get(key);
    if (value) headers.set(key, value);
  }
  const etag = `"${digest}"`;
  headers.set('ETag', etag);
  const match = input.headers.get('If-None-Match');
  if (match === etag || match === 'W/' + etag) return new Response(null, { status: 304, headers });
  headers.set('Content-Length', String(size));
  return new Response(input.method === 'HEAD' ? null : bytes, { headers });
}
