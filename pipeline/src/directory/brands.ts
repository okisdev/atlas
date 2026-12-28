import { join } from 'node:path';
import { type Airline, loadAirlines } from '../subjects/airlines.ts';
import { loadAirports } from '../subjects/airports.ts';
import { type Bank, loadBanks } from '../subjects/banks.ts';
import { loadBics } from '../subjects/bics.ts';
import { type Carrier, loadCarriers } from '../subjects/carriers.ts';
import { loadIcons } from './icons.ts';
import type { Owner, Service } from './catalog.ts';
import { loadMerchants, type Merchant } from './merchants.ts';
import type { Checks } from './validation.ts';
import { loadPhones, type Phone } from '../subjects/phones.ts';
import { loadStatements } from './statements.ts';

export interface Brand extends Service, Partial<Merchant> {
  statements?: string[];
  icon?: string;
  phones?: Phone[];
}
export type Brands = ReturnType<typeof loadBrands>;

export function loadBrands(directory: string, catalog: { owners: Owner[]; services: Service[] }, checks: Checks) {
  const { fail } = checks;
  const phones = loadPhones(join(directory, 'phones'), checks);
  const { types, merchants } = loadMerchants(join(directory, 'merchants.json'), checks);
  const statements = loadStatements(join(directory, 'statements.json'), checks);
  const carriers = loadCarriers(join(directory, 'carriers'), checks);
  const airlines = loadAirlines(join(directory, 'airlines'), checks);
  const airports = loadAirports(join(directory, 'airports'), checks);
  const bics = loadBics(join(directory, 'bics'), checks);
  const banks = loadBanks(join(directory, 'banks.json'), bics.territories, checks);
  const icons = loadIcons(join(directory, 'icons'), checks);

  const services = new Set(catalog.services.map(({ id }) => id));
  const owners = new Set(catalog.owners.map(({ id }) => id));
  for (const [facet, entries, known] of [
    ['phones', phones, [services]],
    ['merchants', merchants, [services]],
    ['statements', statements, [services]],
    ['carriers', carriers, [services]],
    ['airlines', airlines, [services]],
    ['banks', banks, [services]],
    ['icons', icons, [services, owners]],
  ] as const) {
    for (const id of entries.keys()) if (!known.some((ids) => ids.has(id))) fail(`${facet}: no service is called ${id}`);
  }
  for (const { id, domains } of catalog.services) {
    if (!domains.length && !phones.has(id) && !merchants.has(id)) fail(`service ${id}: needs a domain, a phone number or a merchant entry`);
  }

  for (const id of carriers.keys()) {
    if (!['telecom', 'utility'].includes(merchants.get(id)?.type ?? '')) fail(`carriers ${id}: needs a merchant entry of type telecom or utility`);
  }

  for (const id of airlines.keys()) {
    if (!['airline', 'courier'].includes(merchants.get(id)?.type ?? '')) fail(`airlines ${id}: needs a merchant entry of type airline or courier`);
  }

  for (const { region, iata, brand } of airports) {
    if (brand !== undefined && merchants.get(brand)?.type !== 'airport') fail(`airports ${region} ${iata}: ${brand} is not a brand of type airport`);
  }

  for (const { id, name, zh, zhHant } of catalog.services) {
    const names = [name, zh, zhHant].map((value) => value.toLowerCase());
    const repeated = merchants.get(id)?.aliases?.find((alias) => names.includes(alias.toLowerCase()));
    if (repeated) fail(`merchant ${id}: ${repeated} is already its name`);
  }

  const written = catalog.services.flatMap(({ id, name, zh, zhHant }) =>
    [...new Set([name, zh, zhHant, ...(merchants.get(id)?.aliases ?? [])])].map((value) => ({ id, value })));
  for (const [id, patterns] of statements) {
    for (const pattern of patterns) {
      const expression = new RegExp(pattern, 'iu');
      const other = written.find((entry) => entry.id !== id && expression.test(entry.value));
      if (other) fail(`statements ${id}: ${pattern} matches ${other.value}, a name of ${other.id}`);
    }
  }

  const withIcon = <T extends { id: string }>(entity: T): T & { icon?: string } => (icons.has(entity.id) ? { ...entity, icon: icons.get(entity.id)!.path } : entity);
  return {
    icons,
    carriers: [...carriers].flatMap(([id, entries]): Carrier[] => entries.map(({ plmns = [], asns = [], ...entry }) => ({ id, ...entry, plmns, asns }))),
    airlines: [...airlines].flatMap(([id, entries]): Airline[] => entries.map(({ iata = [], icao = [], ...entry }) => ({ id, ...entry, iata, icao }))),
    airports,
    bics,
    banks: [...banks].flatMap(([id, entries]): Bank[] => entries.map((entry) => ({ id, ...entry }))),
    directory: {
      types,
      owners: catalog.owners.map(withIcon),
      brands: catalog.services.map((service): Brand => withIcon({
        ...service,
        ...merchants.get(service.id),
        ...(statements.has(service.id) ? { statements: statements.get(service.id) } : {}),
        ...(phones.has(service.id) ? { phones: phones.get(service.id) } : {}),
      })),
    },
  };
}
