import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { isTerritory } from '../directory/territories.ts';
import { type Checks, nameError, type Names } from '../directory/validation.ts';

export interface Airport extends Names {
  iata: string;
  icao?: string;
  region: string;
  type: 'hub' | 'large' | 'medium' | 'small' | 'heliport' | 'seaplane';
  city: Names;
  position: [longitude: number, latitude: number];
  /** The brand that runs it. */
  brand?: string;
}

const iataCode = /^[A-Z]{3}$/;
const icaoCode = /^[A-Z][A-Z0-9]{3}$/;
const types = ['hub', 'large', 'medium', 'small', 'heliport', 'seaplane'];

const isDegree = (value: unknown, most: number) => typeof value === 'number' && Math.abs(value) <= most && Math.round(value * 1e4) / 1e4 === value;

/** Every airport by its IATA code. */
export function loadAirports(directory: string, { fail, keys }: Checks) {
  const airports: Airport[] = [];
  const claimed = new Map<string, string>();
  for (const file of readdirSync(directory).sort()) {
    const region = file.slice(0, -'.json'.length);
    if (!file.endsWith('.json') || !isTerritory(region)) {
      fail(`data/airports/${file}: must be named after a territory`);
      continue;
    }
    for (const [iata, entry] of Object.entries<Omit<Airport, 'iata' | 'region'>>(JSON.parse(readFileSync(join(directory, file), 'utf8')))) {
      const where = `airports ${region} ${iata}`;
      if (!keys(entry, ['icao', 'type', 'name', 'zh', 'zhHant', 'city', 'position', 'brand'], where)) continue;
      const { icao, type, city, position, brand, ...names } = entry;
      if (!iataCode.test(iata)) fail(`${where}: an IATA code is three letters`);
      if (icao !== undefined && !icaoCode.test(icao)) fail(`${where}: ${icao} is not an ICAO code`);
      for (const code of [iata, ...(icao ? [icao] : [])]) {
        if (claimed.has(code)) fail(`${where}: ${code} already belongs to ${claimed.get(code)}`);
        claimed.set(code, `${region} ${iata}`);
      }
      if (!types.includes(type)) fail(`${where}: type is one of ${types.join(', ')}`);
      const error = nameError(names);
      if (error) fail(`${where}: ${error}`);
      if (keys(city, ['name', 'zh', 'zhHant'], `${where} city`)) {
        const cityError = nameError(city);
        if (cityError) fail(`${where} city: ${cityError}`);
      }
      if (!Array.isArray(position) || position.length !== 2 || !isDegree(position[0], 180) || !isDegree(position[1], 90)) {
        fail(`${where}: position is a longitude and a latitude with up to four decimals`);
      }
      airports.push({ iata, ...(icao ? { icao } : {}), region, type, ...names, city, position, ...(brand ? { brand } : {}) });
    }
  }
  return airports;
}
