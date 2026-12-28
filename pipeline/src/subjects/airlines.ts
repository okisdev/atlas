import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { isTerritory } from '../directory/territories.ts';
import { type Checks, isDate, isList, isOfficialSource } from '../directory/validation.ts';

export interface Airline {
  id: string;
  region: string;
  cargo?: true;
  iata: string[];
  icao: string[];
  sources: string[];
  checked: string;
}
type Entry = Omit<Airline, 'id' | 'region' | 'iata' | 'icao'> & Partial<Pick<Airline, 'iata' | 'icao'>>;

const iataCode = /^(?=.*[A-Z])[A-Z0-9]{2}$/;
const icaoCode = /^[A-Z]{3}$/;

export function loadAirlines(directory: string, { fail, keys }: Checks) {
  const airlines = new Map<string, (Entry & { region: string })[]>();
  const claimed = new Map<string, string>();
  for (const file of readdirSync(directory).sort()) {
    const region = file.slice(0, -'.json'.length);
    if (!file.endsWith('.json') || !isTerritory(region)) {
      fail(`data/airlines/${file}: must be named after a territory`);
      continue;
    }
    for (const [id, entry] of Object.entries<Entry>(JSON.parse(readFileSync(join(directory, file), 'utf8')))) {
      const where = `airlines ${region} ${id}`;
      if (!keys(entry, ['cargo', 'iata', 'icao', 'sources', 'checked'], where)) continue;
      const { cargo, iata, icao, sources, checked } = entry;
      if (cargo !== undefined && cargo !== true) fail(`${where}: cargo is true or absent`);
      if (iata === undefined && icao === undefined) fail(`${where}: needs a code`);
      if (iata !== undefined && !isList(iata, (code) => iataCode.test(code))) fail(`${where}: iata must be distinct codes of two characters`);
      if (icao !== undefined && !isList(icao, (code) => icaoCode.test(code))) fail(`${where}: icao must be distinct codes of three letters`);
      for (const code of Array.isArray(icao) ? icao : []) {
        if (claimed.has(code)) fail(`${where}: ${code} already belongs to ${claimed.get(code)}`);
        claimed.set(code, id);
      }
      if (!isList(sources, isOfficialSource)) fail(`${where}: needs https sources`);
      if (!isDate(checked)) fail(`${where}: needs the date it was checked`);
      if (!airlines.has(id)) airlines.set(id, []);
      airlines.get(id)!.push({ region, ...entry });
    }
  }
  return airlines;
}
