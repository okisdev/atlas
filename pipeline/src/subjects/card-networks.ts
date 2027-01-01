import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isTerritory } from '../directory/territories.ts';
import { isDate, isList, isOfficialSource } from '../directory/validation.ts';
import type { CardNetwork } from '../formats.ts';
import type { Subject } from './subject.ts';

export const cardNetworks: Subject<CardNetwork> = {
  brand: { of: ({ id }) => id, types: ['payment', 'bank'] },
  load(directory, { fail, keys }) {
    const networks: CardNetwork[] = [];
    const entries: Record<string, Omit<CardNetwork, 'id'>> = JSON.parse(
      readFileSync(join(directory, 'card-networks.json'), 'utf8'),
    );
    for (const [id, entry] of Object.entries(entries)) {
      const where = `card-networks ${id}`;
      if (!keys(entry, ['regions', 'sources', 'checked'], where)) continue;
      const { regions, sources, checked } = entry;
      if (!isList(regions, isTerritory)) fail(`${where}: regions must be distinct territory codes`);
      if (!isList(sources, isOfficialSource)) fail(`${where}: needs https sources`);
      if (!isDate(checked)) fail(`${where}: needs the date it was checked`);
      networks.push({ id, regions, sources, checked });
    }
    return networks;
  },
};
