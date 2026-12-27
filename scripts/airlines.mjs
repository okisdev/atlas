import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSource } from '../src/load.mjs';

const root = fileURLToPath(new URL('../source', import.meta.url));
const designators = 'https://www.faa.gov/air_traffic/publications/atpubs/cnt_html/chap3_section_3.html';
const codeSearch = 'https://www.iata.org/en/publications/directories/code-search/?airline.search=';
const headers = { 'user-agent': 'Mozilla/5.0' };
const parallel = 4;

const text = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(code)).replace(/&#x([\da-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/** The cells of every table row that has as many as asked for. */
export function readRows(html, cells) {
  return [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map(([, row]) => [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(([, cell]) => text(cell)))
    .filter((row) => row.length >= cells);
}

/** Who holds an IATA code. The search also finds names, and marks a code that several airlines share with an asterisk. */
export const holdersOf = (html, code) => readRows(html, 3)
  .filter(([, , found]) => found.replace('*', '') === code).map(([name, country]) => ({ name, country }));

async function download(url) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.text();
}

/** The holder of every code in `airlines/`, to compare with the airline it is listed under. */
async function review(regions) {
  const airlines = loadSource(root).brands.airlines.filter(({ region }) => !regions.length || regions.includes(region));
  const listed = new Map(readRows(await download(designators), 3).map(([code, name, country]) => [code, { name, country }]));
  if (listed.size < 5000) throw new Error(`${designators}: only ${listed.size} designators`);

  const codes = [...new Set(airlines.flatMap(({ iata }) => iata))];
  const holders = new Map();
  await Promise.all(Array.from({ length: parallel }, async () => {
    for (let code = codes.pop(); code; code = codes.pop()) holders.set(code, holdersOf(await download(codeSearch + code), code));
  }));
  return airlines.map(({ id, region, iata, icao }) => ({
    id, region,
    iata: Object.fromEntries(iata.map((code) => [code, holders.get(code)])),
    icao: Object.fromEntries(icao.map((code) => [code, listed.get(code) ?? null])),
  }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const entries = await review(process.argv.slice(2));
  const lost = entries.filter(({ iata, icao }) => Object.values(iata).some((holders) => !holders.length) || Object.values(icao).includes(null));
  console.log(JSON.stringify({ lost, entries }, null, 2));
}
