import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadBrands } from './directory/brands.ts';
import { loadCatalog } from './directory/catalog.ts';
import { isRegion } from './directory/territories.ts';
import { validation } from './directory/validation.ts';
import { loadNetworks } from './networks/published.ts';
import { checkProtected, loadLists } from './routing/lists.ts';
import { loadSubjects } from './subjects/index.ts';

export type Source = ReturnType<typeof loadSource>;

/** Reads and checks everything in the data folder. */
export function loadSource(directory: string) {
  const checks = validation();
  const networks = loadNetworks(join(directory, 'networks'), checks);
  const { subcategories, addServiceBlock, close } = loadLists(join(directory, 'lists.json'), networks, checks);
  checks.finish();
  const { catalog, domainOwner } = loadCatalog(join(directory, 'services'), checks, subcategories, addServiceBlock);
  checks.finish();
  const { lists, unclassified } = close(catalog.services, domainOwner);
  const protectedText = readFileSync(join(directory, 'protected.json'), 'utf8');
  checkProtected(JSON.parse(protectedText), lists, checks);
  const brands = loadBrands(directory, catalog, checks);
  const { entries: subjects, bics } = loadSubjects(directory, brands.directory.brands, checks);
  const serviceIds = new Set(catalog.services.map(({ id }) => id));
  for (const path of networks.keys()) {
    const [kind, id] = path.split('/');
    if (kind === 'services' ? !serviceIds.has(id) : !isRegion(id)) checks.fail(`networks: ${path} names no ${kind === 'services' ? 'service' : 'territory'}`);
  }
  checks.finish();
  return { lists, catalog, brands, subjects, bics, networks, protectedText, unclassified, domainCount: domainOwner.size };
}
