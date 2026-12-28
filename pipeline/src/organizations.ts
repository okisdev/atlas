import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isTerritory, readTerritories } from './directory/territories.ts';
import { type Checks, domain, isDate, isOfficialSource, isText } from './directory/validation.ts';
import type { Brand, City, Organization } from './formats.ts';
import { cityReader } from './networks/places.ts';
import { positionError } from './subjects/subject.ts';

/** What a file in `generated/` holds for an organization, before its city and brand are matched. */
export interface RawOrganization extends Omit<Organization, 'id' | 'region' | 'city' | 'brand'> {
  /** How many wikis write about it. */
  links: number;
}
/** The organizations that the directory lists, with the type of the brands among them. */
export const organizationKinds = { universities: 'education' } as const;
export type OrganizationKind = keyof typeof organizationKinds;
/** The organizations of each territory and all of them, the best known first. */
export interface Organizations {
  places: Map<string, Organization[]>;
  all: Organization[];
}

const fields = [
  'name',
  'zh',
  'zhHant',
  'local',
  'aliases',
  'place',
  'position',
  'near',
  'domains',
  'url',
  'established',
  'links',
];

export function loadOrganizations(
  directory: string,
  name: string,
  { brands, cities }: { brands: Pick<Brand, 'id' | 'type' | 'domains'>[]; cities: City[] },
  type: string,
  checks: Checks,
): Organizations {
  const { fail, keys } = checks;
  const folder = `generated/${name}`;
  if (!existsSync(join(directory, folder))) return { places: new Map(), all: [] };
  if (!isDate(JSON.parse(readFileSync(join(directory, `${folder}.json`), 'utf8')).date))
    fail(`data/${folder}.json: needs the date of the registry`);
  const cityAt = cityReader(cities);
  const brandOf = new Map(
    brands.filter((brand) => brand.type === type).flatMap(({ id, domains }) => domains.map((own) => [own, id])),
  );
  const found: { entry: Organization; links: number }[] = [];
  const seen = new Set<string>();
  for (const { region, key: id, entry, where } of readTerritories<RawOrganization>(
    directory,
    folder,
    checks,
    isTerritory,
  )) {
    if (!keys(entry, fields, where)) continue;
    const { links, position, near, domains = [], aliases = [], url, ...rest } = entry;
    if (!/^0[a-z0-9]{8}$/.test(id)) fail(`${where}: is not an ID of the registry`);
    if (seen.has(id)) fail(`${where}: stands in two territories`);
    seen.add(id);
    const texts = [rest.name, rest.place, rest.local, rest.zh, rest.zhHant, ...aliases];
    if (!texts.every((text) => text === undefined || isText(text)) || !rest.name)
      fail(`${where}: needs names in one line`);
    if (!rest.zh !== !rest.zhHant) fail(`${where}: zh and zhHant come together`);
    if (!domains.every((own) => domain.test(own))) fail(`${where}: ${domains.join(', ')} are not all domains`);
    if (url !== undefined && !isOfficialSource(url)) fail(`${where}: url is an https address`);
    const error = positionError(position);
    if (error) fail(`${where}: ${error}`);
    const city = cityAt(region, rest.place, position);
    const brand = domains.map((own) => brandOf.get(own)).find(Boolean);
    const { established, ...names } = rest;
    found.push({
      links,
      entry: {
        id,
        region,
        ...names,
        ...(aliases.length ? { aliases } : {}),
        ...(city ? { city } : {}),
        position,
        ...(near ? { near } : {}),
        ...(domains.length ? { domains } : {}),
        ...(url ? { url } : {}),
        ...(established ? { established } : {}),
        ...(brand ? { brand } : {}),
      },
    });
  }
  /* A campus abroad shares the domain of its university, which is the better known. */
  const main = new Map<string, { entry: Organization; links: number }>();
  for (const own of found) {
    const { brand } = own.entry;
    if (!brand) continue;
    const other = main.get(brand);
    const [less, more] = other && other.links >= own.links ? [own, other] : [other, own];
    delete less?.entry.brand;
    main.set(brand, more);
  }
  const all = found
    .sort((a, b) => b.links - a.links || (a.entry.name < b.entry.name ? -1 : 1))
    .map(({ entry }) => entry);
  return { places: Map.groupBy(all, ({ region }) => region), all };
}

/** One file for each territory, and one with every name for a search. */
export function organizationFiles(name: string, { places, all }: Organizations) {
  const files = new Map<string, string>();
  for (const [region, entries] of places)
    files.set(`catalog/${name}/${region}.json`, `${JSON.stringify({ [name]: entries }, null, 2)}\n`);
  if (all.length)
    files.set(
      `catalog/${name}/names.json`,
      JSON.stringify({
        [name]: all.map(({ id, region, name, zh, zhHant, local, aliases, domains, brand }) => ({
          id,
          region,
          name,
          zh,
          zhHant,
          local,
          aliases,
          domains,
          brand,
        })),
      }),
    );
  return files;
}
