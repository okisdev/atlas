import { request } from '@okisdev/foundation';

export async function catalog<T>(
  origin: string,
  path: string,
  assets?: { fetch(request: Request): Promise<Response> },
  signal?: AbortSignal,
) {
  const answer = await request(new URL('/latest/' + path, origin), {
    within: 10_000,
    limit: 16 * 1024 * 1024,
    redirects: 'refuse',
    signal,
    ...(assets && { fetch: (input: Request) => assets.fetch(input) }),
  });
  return answer.json() as T;
}
