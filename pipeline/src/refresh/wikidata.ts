import { request } from '@okisdev/foundation';
type Binding = Record<string, { value: string } | undefined>;
/** Wikidata wants to know which program asks. */
export async function ask(query: string): Promise<Binding[]> {
  const response = await request('https://query.wikidata.org/sparql', {
    method: 'POST',
    headers: {
      accept: 'application/sparql-results+json',
      'content-type': 'application/x-www-form-urlencoded',
      'user-agent': 'atlas-directory/1.0',
    },
    body: `query=${encodeURIComponent(query)}`,
    within: 70_000,
    attempts: 5,
    limit: 32 * 1024 * 1024,
  });
  return (response.json() as { results: { bindings: Binding[] } }).results.bindings;
}
/** The item at the end of its address. */
export const last = (address = '') => address.slice(address.lastIndexOf('/') + 1);
