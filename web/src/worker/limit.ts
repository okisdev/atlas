import { readAddress } from '../lookup/address.ts';

/** Whether a client may ask for another answer that has to be worked out. A limiter that fails lets everyone through. */
export async function isWithinLimit(request: Request, limiter: RateLimit): Promise<boolean> {
  const client = readAddress(request.headers.get('CF-Connecting-IP') ?? '');
  if (!client) return true;
  try {
    /* One IPv6 subscriber holds a whole /64. */
    return (await limiter.limit({ key: client.key.slice(0, 16) })).success;
  } catch {
    return true;
  }
}
