import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Checks, isDate, isId, isList, isOfficialSource, isText } from '../directory/validation.ts';
import type { AircraftCatalog } from '../formats.ts';

export function loadAircraftTypes(directory: string, { keys, fail }: Checks): AircraftCatalog {
  const file = 'aircraft-types.json';
  const catalog: AircraftCatalog = JSON.parse(readFileSync(join(directory, file), 'utf8'));
  if (!keys(catalog, ['notice', 'aircraftTypes'], file)) return { notice: '', aircraftTypes: [] };
  if (!isText(catalog.notice)) fail(`${file}: needs a notice`);
  if (!Array.isArray(catalog.aircraftTypes) || !catalog.aircraftTypes.length) {
    fail(`${file}: needs aircraft types`);
    return { notice: catalog.notice, aircraftTypes: [] };
  }
  const ids = new Set<string>();
  const claimed = new Map<string, string>();
  for (const [index, entry] of catalog.aircraftTypes.entries()) {
    const where = `${file} ${index + 1}`;
    if (!keys(entry, ['id', 'name', 'manufacturer', 'icao', 'iata', 'sources', 'checked'], where)) continue;
    const { id, name, manufacturer, icao, iata, sources, checked } = entry;
    if (!isId(id)) fail(`${where}: invalid id`);
    else if (ids.has(id)) fail(`${where}: duplicate id ${id}`);
    else ids.add(id);
    if (!isText(name) || !isText(manufacturer)) fail(`${where}: needs a name and manufacturer`);
    if (icao === undefined && iata === undefined) fail(`${where}: needs an ICAO or IATA code`);
    if (icao !== undefined) {
      if (typeof icao !== 'string' || !/^[A-Z0-9]{2,4}$/.test(icao)) fail(`${where}: invalid ICAO code`);
      else claim('ICAO', icao);
    }
    if (iata !== undefined) {
      if (!isList(iata, (code) => typeof code === 'string' && /^[A-Z0-9]{3}$/.test(code)))
        fail(`${where}: needs distinct three character IATA codes`);
      else for (const code of iata) claim('IATA', code);
    }
    if (!isList(sources, isOfficialSource)) fail(`${where}: needs https sources`);
    if (!isDate(checked)) fail(`${where}: needs the date it was checked`);

    function claim(system: string, code: string) {
      const key = system + ' ' + code;
      if (claimed.has(key)) fail(`${where}: ${key} already belongs to ${claimed.get(key)}`);
      else claimed.set(key, id);
    }
  }
  return catalog;
}
