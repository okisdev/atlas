import { type Address, readAddress } from '../lookup/address.ts';
import { LICENSE } from './license.ts';
import { holderAt } from '../lookup/tables.ts';

const route = '/ip/';

export const isLookupPath = (pathname: string) => pathname.startsWith(route);

export async function handleLookup(request: Request, assets: Fetcher): Promise<Response> {
  const { origin, pathname } = new URL(request.url);
  const reply = (status: number, body: unknown) =>
    new Response(request.method === 'HEAD' ? null : `${JSON.stringify(body)}\n`, {
      status,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': status === 200 ? 'public, max-age=300' : 'no-store',
        'Content-Type': 'application/json; charset=utf-8',
        Link: LICENSE,
      },
    });
  let address: Address | undefined;
  try {
    address = readAddress(decodeURIComponent(pathname.slice(route.length)));
  } catch {
    address = undefined;
  }
  if (!address) return reply(400, { error: 'Not an IP address' });

  const holder = await holderAt(address, async <T>(name: string) => {
    const asset = await assets.fetch(new Request(`${origin}/latest/networks/lookup/${name}.json`));
    return asset.ok ? asset.json<T>() : undefined;
  });
  return holder
    ? reply(200, { ip: address.ip, ...holder })
    : reply(503, { error: 'The address tables are not available' });
}
