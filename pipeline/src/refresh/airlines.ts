import { download } from '../download.ts';
import { loadSource } from '../load.ts';
import { data } from '../paths.ts';

const designators = 'https://www.faa.gov/air_traffic/publications/atpubs/cnt_html/chap3_section_3.html';
const codeSearch = 'https://www.iata.org/en/publications/directories/code-search/?airline.search=';
const parallel = 4;

const text = (html: string) =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([\da-f]+);/gi, (_, code: string) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

/** The cells of every table row that has as many as asked for. */
export function readRows(html: string, cells: number) {
  return [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map(([, row]) => [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(([, cell]) => text(cell)))
    .filter((row) => row.length >= cells);
}

/** Who holds an IATA code. The search also finds names, and marks a code that several airlines share with an asterisk. */
export const holdersOf = (html: string, code: string) =>
  readRows(html, 3)
    .filter(([, , found]) => found.replace('*', '') === code)
    .map(([name, country]) => ({ name, country }));

/** The holder of every code in `airlines/`, to compare with the airline it is listed under. */
async function review(regions: string[]) {
  const airlines = loadSource(data).subjects.airlines.filter(
    ({ region }) => !regions.length || regions.includes(region),
  );
  const listed = new Map(
    readRows(String(await download(designators)), 3).map(([code, name, country]) => [code, { name, country }]),
  );
  if (listed.size < 5000) throw new Error(`${designators}: only ${listed.size} designators`);

  const codes = [...new Set(airlines.flatMap(({ iata }) => iata))];
  const holders = new Map<string, ReturnType<typeof holdersOf>>();
  await Promise.all(
    Array.from({ length: parallel }, async () => {
      for (let code = codes.pop(); code; code = codes.pop())
        holders.set(code, holdersOf(String(await download(codeSearch + code)), code));
    }),
  );
  return airlines.map(({ id, region, iata, icao }) => ({
    id,
    region,
    iata: Object.fromEntries(iata.map((code) => [code, holders.get(code)!])),
    icao: Object.fromEntries(icao.map((code) => [code, listed.get(code) ?? null])),
  }));
}

if (import.meta.main) {
  const entries = await review(process.argv.slice(2));
  const lost = entries.filter(
    ({ iata, icao }) => Object.values(iata).some((holders) => !holders.length) || Object.values(icao).includes(null),
  );
  console.log(JSON.stringify({ lost, entries }, null, 2));
}
