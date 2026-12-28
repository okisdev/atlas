type Binding = Record<string, { value: string } | undefined>;
/** Wikidata wants to know which program asks. */
export async function ask(query: string, tries = 4): Promise<Binding[]> {
  const response = await fetch('https://query.wikidata.org/sparql', {
    method: 'POST',
    headers: {
      accept: 'application/sparql-results+json',
      'content-type': 'application/x-www-form-urlencoded',
      'user-agent': 'atlas-directory/1.0',
    },
    body: `query=${encodeURIComponent(query)}`,
    signal: AbortSignal.timeout(70_000),
  }).catch(() => undefined);
  if (response?.ok) return ((await response.json()) as { results: { bindings: Binding[] } }).results.bindings;
  if (!tries) throw new Error(`Wikidata: ${response ? `HTTP ${response.status}` : 'no answer'}`);
  await new Promise((resolve) => setTimeout(resolve, (5 - tries) * 5000));
  return ask(query, tries - 1);
}
/** The item at the end of its address. */
export const last = (address = '') => address.slice(address.lastIndexOf('/') + 1);
