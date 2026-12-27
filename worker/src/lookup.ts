type Family = 4 | 6;
type Row = [start: string, country: string | null, asn: string | null, service: string | null];
interface Chunk {
  networks: Record<string, { name: string; carrier?: string }>;
  rows: Row[];
}

const route = '/ip/';
const octet = '(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const ipv4 = new RegExp(`^${octet}(\\.${octet}){3}$`);

export const isLookupPath = (pathname: string) => pathname.startsWith(route);

/** The address in the form a URL gives it, and as the fixed width hex that the tables are sorted by. */
export function readAddress(text: string): { ip: string; family: Family; key: string } | undefined {
  const hex = (part: string, width: number, radix: number) => Number.parseInt(part, radix).toString(16).padStart(width, '0');
  if (ipv4.test(text)) return { ip: text, family: 4, key: text.split('.').map(part => hex(part, 2, 10)).join('') };
  if (!/^[\da-f:.]+$/i.test(text)) return;
  const ip = URL.parse(`http://[${text}]`)?.hostname.slice(1, -1);
  if (!ip) return;
  const [head = '', tail = ''] = ip.split('::');
  const [leading, trailing] = [head, tail].map(part => (part ? part.split(':') : []));
  const groups = [...leading, ...Array<string>(8 - leading.length - trailing.length).fill('0'), ...trailing];
  return { ip, family: 6, key: groups.map(group => hex(group, 4, 16)).join('') };
}

/** The last entry that starts at or before the key. The first entry of a table starts at zero. */
function findLast<T>(entries: T[], start: (entry: T) => string, key: string): T {
  let low = 0;
  let high = entries.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (start(entries[middle]) <= key) low = middle;
    else high = middle - 1;
  }
  return entries[low];
}

export async function handleLookup(request: Request, assets: Fetcher): Promise<Response> {
  const { origin, pathname } = new URL(request.url);
  const reply = (status: number, body: unknown) => new Response(request.method === 'HEAD' ? null : `${JSON.stringify(body)}\n`, {
    status,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': status === 200 ? 'public, max-age=300' : 'no-store',
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
  let address;
  try {
    address = readAddress(decodeURIComponent(pathname.slice(route.length)));
  } catch {
    address = undefined;
  }
  if (!address) return reply(400, { error: 'Not an IP address' });

  const { ip, family, key } = address;
  const read = async <T>(name: string): Promise<T | undefined> => {
    const asset = await assets.fetch(new Request(`${origin}/latest/networks/lookup/${name}.json`));
    return asset.ok ? asset.json<T>() : undefined;
  };
  const index = await read<Record<Family, string[]>>('index');
  const chunk = index && await read<Chunk>(`${family}-${findLast(index[family], start => start, key)}`);
  if (!chunk) return reply(503, { error: 'The address tables are not available' });
  const [, country, asn, service] = findLast(chunk.rows, ([start]) => start, key);
  const network = asn ? chunk.networks[asn] : undefined;
  return reply(200, { ip, country, asn: asn ? Number(asn) : null, network: network?.name ?? null, carrier: network?.carrier ?? null, service });
}
