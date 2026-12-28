import { isTerritory } from '../directory/territories.ts';
import type { Source } from '../load.ts';
import { networkFile, rangesOf } from '../networks/ranges.ts';
import { placeFiles } from '../networks/places.ts';
import { readNames, readTable } from '../networks/snapshot.ts';
import { lookupFiles, networkFiles } from '../networks/tables.ts';

/** The files of the address tables: the networks of each territory and carrier, and the chunks behind `/ip/`. */
export function buildNetworks(
  { subjects: { carriers, cities }, networks: published }: Source,
  tables: Record<'country' | 'network' | 'place', string>,
) {
  const [countries, networks] = [tables.country, tables.network].map(readTable);
  const files = networkFiles(countries, networks, carriers, isTerritory);
  if (files.get('countries/cn.txt') !== networkFile(published.get('countries/cn')!)) {
    throw new Error(
      'data/generated/networks/countries/cn.txt does not come from the snapshot. Run pnpm refresh:networks.',
    );
  }
  const services = [...published]
    .filter(([path]) => path.startsWith('services/'))
    .flatMap(([path, values]) =>
      rangesOf(values, path).map((range) => ({ ...range, value: path.slice('services/'.length) })),
    );
  const territories = countries
    .map((range) => ({ ...range, value: range.value.toLowerCase() }))
    .filter(({ value }) => isTerritory(value));
  for (const [path, content] of lookupFiles([territories, networks, services], readNames(tables.network), carriers))
    files.set(path, content);
  for (const [path, content] of placeFiles(tables.place, cities)) files.set(path, content);
  return new Map([...files].map(([path, content]) => [`networks/${path}`, content]));
}
