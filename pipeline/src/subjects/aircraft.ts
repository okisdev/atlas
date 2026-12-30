import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkAirframes, type Airframe } from './airframes.ts';
import { checkFleets, type Fleet } from './fleets.ts';
import { checkModels, type Model } from './models.ts';

export function loadProfiles(directory: string, brands: Set<string>, types: Set<string>) {
  const read = (name: string) => JSON.parse(readFileSync(join(directory, 'travel', name + '.json'), 'utf8'));
  const airframes: Airframe[] = read('airframes');
  const fleets: Fleet[] = read('fleets');
  const models: Model[] = read('models');
  if (![airframes, fleets, models].every((rows) => Array.isArray(rows) && !rows.length)) {
    checkAirframes(airframes, brands, types);
    checkFleets(fleets, brands, types);
    checkModels(models, types);
  }
  return { airframes, fleets, models: models.map((m) => ({ ...m, views: 'catalog/aircraft/' + m.id + '.svg' })) };
}
export type Profiles = ReturnType<typeof loadProfiles>;
