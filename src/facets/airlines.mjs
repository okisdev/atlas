import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { isDate, isList, isOfficialSource } from '../validation.mjs';
import { isCarrierRegion } from './carriers.mjs';

const iataCode = /^(?=.*[A-Z])[A-Z0-9]{2}$/;
const icaoCode = /^[A-Z]{3}$/;

export function loadAirlines(directory, { fail, keys }) {
  const airlines = new Map();
  const claimed = new Map();
  for (const file of readdirSync(directory).sort()) {
    const region = file.slice(0, -'.json'.length);
    if (!file.endsWith('.json') || !isCarrierRegion(region) || region === 'global') {
      fail(`source/airlines/${file}: must be named after a territory`);
      continue;
    }
    for (const [id, entry] of Object.entries(JSON.parse(readFileSync(join(directory, file), 'utf8')))) {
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
      airlines.get(id).push({ region, ...entry });
    }
  }
  return airlines;
}
