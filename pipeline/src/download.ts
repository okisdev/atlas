import { request } from '@okisdev/foundation';
import { download as save } from '@okisdev/foundation/node';

const headers = { 'user-agent': 'Mozilla/5.0' };
const limit = 512 * 1024 * 1024;

export async function download(url: string, within = 60_000) {
  const { body } = await request(url, { headers, within, limit });
  return Buffer.from(body.buffer, body.byteOffset, body.length);
}

export async function ifPublished(url: string, within: number, bytes = limit) {
  const answer = await request(url, { headers, within, limit: bytes, accept: [404] });
  return answer.status === 404
    ? undefined
    : Buffer.from(answer.body.buffer, answer.body.byteOffset, answer.body.length);
}

export function downloadTo(url: string, path: string, sha256: string | null = null) {
  return save(url, path, { headers, sha256, quiet: 60_000, signal: AbortSignal.timeout(300_000), limit });
}
