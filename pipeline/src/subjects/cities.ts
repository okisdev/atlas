import { isTerritory, readTerritories } from '../directory/territories.ts';
import { isId, nameError } from '../directory/validation.ts';
import type { City } from '../formats.ts';
import { positionError, type Subject } from './subject.ts';

const timezones = new Map<string, boolean>();
function isTimezone(name: string) {
  if (!timezones.has(name)) {
    try {
      timezones.set(
        name,
        /^[A-Z]\w+\/[\w/-]+$/.test(name) && Boolean(new Intl.DateTimeFormat('en', { timeZone: name })),
      );
    } catch {
      timezones.set(name, false);
    }
  }
  return timezones.get(name)!;
}

export const cities: Subject<City> = {
  brand: { of: () => undefined },
  load(directory, checks) {
    const { fail, keys } = checks;
    const cities: City[] = [];
    const claimed = new Map<string, string>();
    for (const { region, key, entry, where } of readTerritories<Omit<City, 'id' | 'region'>>(
      directory,
      'cities',
      checks,
      isTerritory,
    )) {
      if (
        !keys(entry, ['name', 'zh', 'zhHant', 'subdivision', 'position', 'timezone', 'population', 'wikidata'], where)
      )
        continue;
      const { name, zh, zhHant, subdivision, position, timezone, population, wikidata } = entry;
      const id = `${region}-${key}`;
      if (!isId(key)) fail(`${where}: an id has lowercase letters, digits and single hyphens`);
      const error = nameError(entry) ?? positionError(position);
      if (error) fail(`${where}: ${error}`);
      if (subdivision !== undefined && !/^[A-Z0-9]{1,3}$/.test(subdivision))
        fail(`${where}: subdivision is the part of an ISO 3166-2 code after its country`);
      if (timezone !== undefined && !isTimezone(timezone)) fail(`${where}: ${timezone} is not a time zone`);
      if (population !== undefined && (!Number.isInteger(population) || population < 1))
        fail(`${where}: population is a whole number`);
      if (wikidata !== undefined) {
        if (!/^Q[1-9]\d*$/.test(wikidata)) fail(`${where}: ${wikidata} is not a Wikidata item`);
        if (claimed.has(wikidata)) fail(`${where}: ${wikidata} is already ${claimed.get(wikidata)}`);
        claimed.set(wikidata, id);
      }
      cities.push({
        id,
        region,
        name,
        zh,
        zhHant,
        ...(subdivision ? { subdivision } : {}),
        position,
        ...(timezone ? { timezone } : {}),
        ...(population ? { population } : {}),
        ...(wikidata ? { wikidata } : {}),
      });
    }
    return cities;
  },
};
