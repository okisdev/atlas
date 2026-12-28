import { type Address, readAddress } from '../lookup/address.ts';
import { holderAt, placeAt } from '../lookup/tables.ts';
import { LICENSE } from './license.ts';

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

  const tables =
    (folder: string) =>
    async <T>(name: string) => {
      const asset = await assets.fetch(new Request(`${origin}/latest/networks/${folder}/${name}.json`));
      return asset.ok ? asset.json<T>() : undefined;
    };
  const holder = await holderAt(address, tables('lookup'));
  if (!holder) return reply(503, { error: 'The address tables are not available' });
  const place = await placeAt(address, holder.country, tables('places'));
  if (!place) return reply(200, { ip: address.ip, ...holder, place: null });
  const { name, subdivision = null, city = null, position } = place;
  return reply(200, { ip: address.ip, ...holder, place: { name, subdivision, city, position } });
}
