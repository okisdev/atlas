import { renderContacts } from './contacts.ts';
import type { Owner } from '../directory/catalog.ts';
import type { Icon } from '../directory/icons.ts';
import type { Source } from '../load.ts';
import { callingCodes } from '../subjects/phones.ts';
import { networkFile } from '../networks/ranges.ts';
import type { List } from '../routing/lists.ts';
import type { Target } from '../routing/rules.ts';
import { surge } from '../routing/surge.ts';
import { mihomo } from '../routing/mihomo.ts';

/** A list in the manifest, with the path of its file for each client. */
interface ListEntry extends Pick<List, 'path' | 'title' | 'policy' | 'sni' | 'region' | 'subcategory'>, Record<Target, string> {}

const targets = { surge, mihomo };
const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n';

/** The catalog states a Chinese name only where it differs from the English one. */
const catalogEntry = (icons: Map<string, Icon>) => ({ zh, zhHant, id, name, ...rest }: Owner) => ({
  id, name, ...(zh !== name ? { zh } : {}), ...(icons.has(id) ? { icon: icons.get(id)!.path } : {}), ...rest,
});

export function buildArtifacts(source: Source) {
  const files = new Map<string, string | Buffer>();
  const lists: ListEntry[] = [];
  for (const list of source.lists) {
    const { path, title, policy, sni } = list;
    const entry = { path, title, policy, sni } as ListEntry;
    if (list.kind === 'region') {
      entry.region = list.region;
      entry.subcategory = list.subcategory;
    }
    for (const name of ['surge', 'mihomo'] as const) {
      const target = targets[name];
      entry[name] = target.path(list);
      files.set(entry[name], target.render(list));
    }
    if (list.kind !== 'legacy') lists.push(entry);
  }
  const { owners, subcategories, services } = source.catalog;
  const describe = catalogEntry(source.brands.icons);
  files.set('catalog/services.json', json({
    owners: owners.map(describe),
    subcategories,
    services: services.filter(({ domains }) => domains.length).map(describe),
  }));
  files.set('catalog/brands.json', json(source.brands.directory));
  files.set('catalog/carriers.json', json({ carriers: source.brands.carriers }));
  files.set('catalog/airlines.json', json({ airlines: source.brands.airlines }));
  files.set('catalog/airports.json', json({ airports: source.brands.airports }));
  files.set('catalog/banks.json', json({ banks: source.brands.banks }));
  const { territories, notice } = source.brands.bics;
  for (const [region, entries] of territories) {
    files.set(`catalog/bics/${region}.json`, json({ notice, bics: [...entries].map(([bic, entry]) => ({ bic, ...entry })) }));
  }
  files.set('catalog/calling-codes.json', json({ callingCodes: callingCodes() }));
  for (const { path, content } of source.brands.icons.values()) files.set(path, content);
  for (const [path, content] of renderContacts(source.brands)) files.set(path, content);
  for (const [path, networks] of source.networks) files.set(`networks/${path}.txt`, networkFile(networks));
  files.set('protected.json', source.protectedText);

  files.set('manifest.json', json({ lists }));
  return files;
}
