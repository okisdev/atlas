import { download } from '../download.ts';
import { loadSource } from '../load.ts';
import { data } from '../paths.ts';

const designators = 'https://www.faa.gov/air_traffic/publications/atpubs/cnt_html/chap3_section_3.html';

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

/** The holder of every ICAO code in `airlines/`, to compare with the airline it is listed under. */
async function review(regions: string[]) {
  const airlines = loadSource(data).subjects.airlines.filter(
    ({ region }) => !regions.length || regions.includes(region),
  );
  const listed = new Map(
    readRows(String(await download(designators)), 3).map(([code, name, country, callsign]) => [
      code,
      { name, country, callsign },
    ]),
  );
  if (listed.size < 5000) throw new Error(`${designators}: only ${listed.size} designators`);
  return airlines.map(({ id, region, iata, icao, callsigns, prefixes, dot, alliance, hubs }) => ({
    id,
    region,
    iata,
    callsigns,
    prefixes,
    dot,
    alliance,
    hubs,
    icao: Object.fromEntries(icao.map((code) => [code, listed.get(code) ?? null])),
  }));
}

if (import.meta.main) {
  const entries = await review(process.argv.slice(2));
  const lost = entries.filter(({ icao }) => Object.values(icao).includes(null));
  console.log(JSON.stringify({ lost, entries }, null, 2));
}
