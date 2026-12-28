import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isTerritory } from '../directory/territories.ts';
import { isList } from '../directory/validation.ts';
import type { Territory } from '../formats.ts';
import type { Subject } from './subject.ts';

const services = ['police', 'ambulance', 'fire'];

/** What a visitor needs to know about each territory. */
export const territories: Subject<Territory> = {
  brand: { of: () => undefined },
  load(directory, { fail, keys }) {
    const territories: Territory[] = [];
    for (const [region, entry] of Object.entries<Omit<Territory, 'region'>>(
      JSON.parse(readFileSync(join(directory, 'territories.json'), 'utf8')),
    )) {
      const where = `territories ${region}`;
      if (!isTerritory(region)) fail(`${where}: is not a territory`);
      if (!keys(entry, ['currencies', 'emergency', 'plugs', 'voltage', 'drives'], where)) continue;
      const { currencies, emergency, plugs, voltage, drives } = entry;
      if (currencies !== undefined && !isList(currencies, (code) => /^[A-Z]{3}$/.test(code)))
        fail(`${where}: currencies are distinct codes of ISO 4217`);
      if (emergency !== undefined) {
        if (!isList(emergency, ({ number }) => /^\d{2,5}$/.test(number)))
          fail(`${where}: an emergency number has two to five digits`);
        if (!emergency.every(({ use }) => use === undefined || isList(use, (service) => services.includes(service))))
          fail(`${where}: use lists some of ${services.join(', ')}`);
        const reached = new Set(emergency.flatMap(({ use }) => use ?? services));
        if (reached.size < services.length) fail(`${where}: its emergency numbers must reach every service`);
      }
      if (plugs !== undefined && !isList(plugs, (type) => /^[A-N]$/.test(type)))
        fail(`${where}: plugs are the letters of IEC 60083`);
      if (voltage !== undefined && !(Number.isInteger(voltage) && voltage >= 100 && voltage <= 240))
        fail(`${where}: voltage is a whole number of volts`);
      if (drives !== undefined && drives !== 'left' && drives !== 'right') fail(`${where}: drives is left or right`);
      territories.push({ region, ...entry });
    }
    return territories;
  },
};
