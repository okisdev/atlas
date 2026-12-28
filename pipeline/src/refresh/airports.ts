import { download } from '../download.ts';
import { loadSource } from '../load.ts';
import { data } from '../paths.ts';
import type { Airport } from '../formats.ts';
import { readRows } from './airlines.ts';

type Row = Record<string, string>;

const listing = 'https://davidmegginson.github.io/ourairports-data/airports.csv';
const codeSearch = 'https://www.iata.org/en/publications/directories/code-search/?airport.search=';
const parallel = 5;
/** Degrees of latitude and longitude, about five kilometers. */
const near = 0.05;

/** The rows of a CSV file by the names of its columns. A quoted cell may hold commas, quotes and line breaks. */
export function readTable(text: string): Row[] {
  const rows: string[][] = [[]];
  for (const [, quoted, plain, end] of text.matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/g)) {
    rows.at(-1)!.push(quoted?.replaceAll('""', '"') ?? plain);
    if (end !== ',') rows.push([]);
  }
  const [names, ...cells] = rows;
  return cells
    .filter((row) => row.length === names.length)
    .map((row) => Object.fromEntries(names.map((name, index) => [name, row[index]])));
}

/** What the listing says about the airports of the directory, and the ones it has that the directory does not. */
export function compare(airports: Pick<Airport, 'iata' | 'icao' | 'region' | 'name' | 'position'>[], rows: Row[]) {
  const byIata = new Map(rows.filter((row) => row.iata_code).map((row) => [row.iata_code, row]));
  const byIcao = new Map(rows.filter((row) => row.icao_code).map((row) => [row.icao_code, row]));
  const listed = new Set(airports.flatMap(({ iata, icao }) => [iata, icao]));
  const gone = [];
  const moved = [];
  for (const { iata, icao, region, name, position } of airports) {
    const row = byIata.get(iata) ?? byIcao.get(icao ?? '');
    if (row?.scheduled_service !== 'yes' || row.type === 'closed')
      gone.push({
        iata,
        region,
        name,
        now: row ? `${row.name}, ${row.type === 'closed' ? 'closed' : 'no scheduled flights'}` : null,
      });
    if (!row) continue;
    const change: { icao?: [string | null, string]; region?: [string, string]; position?: [number[], number[]] } = {};
    if ((row.icao_code || undefined) !== icao && /^[A-Z][A-Z0-9]{3}$/.test(row.icao_code))
      change.icao = [icao ?? null, row.icao_code];
    if (row.iso_country.toLowerCase() !== region) change.region = [region, row.iso_country.toLowerCase()];
    const place = [Number(row.longitude_deg), Number(row.latitude_deg)];
    if (place.some((value, index) => Math.abs(value - position[index]) > near)) change.position = [position, place];
    if (Object.keys(change).length) moved.push({ iata, region, name, ...change });
  }
  const missing = rows
    .filter(
      (row) =>
        row.iata_code &&
        row.scheduled_service === 'yes' &&
        row.type !== 'closed' &&
        !listed.has(row.iata_code) &&
        !listed.has(row.icao_code),
    )
    .map((row) => ({
      iata: row.iata_code,
      icao: row.icao_code || null,
      region: row.iso_country.toLowerCase(),
      name: row.name,
    }));
  return { gone, moved, missing };
}

/** The city and the airport behind each IATA code, null for a code that IATA does not know. */
async function holders(codes: string[]) {
  const found = new Map<string, string | null>();
  const queue = [...codes];
  await Promise.all(
    Array.from({ length: parallel }, async () => {
      for (let code = queue.pop(); code; code = queue.pop()) {
        const row = readRows(String(await download(codeSearch + code)), 3).find(
          ([, name, iata]) => iata === code && name !== 'Metropolitan Area',
        );
        found.set(code, row ? `${row[0]}, ${row[1]}` : null);
      }
    }),
  );
  return found;
}

if (import.meta.main) {
  const regions = process.argv.slice(2);
  const { airports } = loadSource(data).subjects;
  const rows = readTable(String(await download(listing)));
  if (rows.length < 50_000) throw new Error(`${listing}: only ${rows.length} airports`);
  const { gone, moved, missing } = compare(airports, rows);
  const added = await holders(missing.map(({ iata }) => iata));
  const chosen = airports.filter(({ region }) => regions.includes(region));
  const held = await holders(chosen.map(({ iata }) => iata));
  console.log(
    JSON.stringify(
      {
        gone,
        moved,
        missing: missing
          .filter(({ iata }) => added.get(iata))
          .map((airport) => ({ ...airport, holder: added.get(airport.iata) })),
        holders: chosen.map(({ iata, name }) => ({ iata, name, holder: held.get(iata) })),
      },
      null,
      2,
    ),
  );
}
