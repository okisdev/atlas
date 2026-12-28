import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { countryCodes, isNetworkRegion } from '../directory/territories.ts';
import { type Checks, isDate, isList, isOfficialSource } from '../directory/validation.ts';

export interface Carrier {
  id: string;
  /** Null for a network without a territory, such as a satellite one. */
  region: string | null;
  access: ('mobile' | 'broadband' | 'satellite')[];
  virtual?: true;
  hosts?: string[];
  plmns: string[];
  asns: number[];
  sources: string[];
  checked: string;
}
type Entry = Omit<Carrier, 'id' | 'region' | 'plmns' | 'asns'> & Partial<Pick<Carrier, 'plmns' | 'asns'>>;

const access = ['mobile', 'broadband', 'satellite'];

export function loadCarriers(directory: string, { fail, keys }: Checks) {
  const carriers = new Map<string, (Entry & Pick<Carrier, 'region'>)[]>();
  const claimed = new Map<string, string>();
  function claim(key: string, id: string, where: string) {
    if (claimed.has(key) && claimed.get(key) !== id) fail(`${where}: ${key} already belongs to ${claimed.get(key)}`);
    claimed.set(key, id);
  }
  for (const file of readdirSync(directory).sort()) {
    const region = file.slice(0, -'.json'.length);
    if (!file.endsWith('.json') || !isNetworkRegion(region)) {
      fail(`data/carriers/${file}: must be named after a territory or global`);
      continue;
    }
    for (const [id, entry] of Object.entries<Entry>(JSON.parse(readFileSync(join(directory, file), 'utf8')))) {
      const where = `carriers ${region} ${id}`;
      if (!keys(entry, ['access', 'virtual', 'hosts', 'plmns', 'asns', 'sources', 'checked'], where)) continue;
      const { virtual, hosts, plmns, asns, sources, checked } = entry;
      if (!isList(entry.access, (value) => access.includes(value))) fail(`${where}: access needs distinct values from ${access.join(', ')}`);
      if (virtual !== undefined && virtual !== true) fail(`${where}: virtual is true or absent`);
      if (hosts !== undefined && !virtual) fail(`${where}: only a virtual operator has hosts`);
      if (hosts !== undefined && !isList(hosts, (host) => typeof host === 'string' && host !== id)) fail(`${where}: hosts must be a list of other carriers`);
      if (plmns !== undefined && !isList(plmns, (plmn) => typeof plmn === 'string' && /^\d{5,6}$/.test(plmn))) {
        fail(`${where}: plmns must be distinct strings of five or six digits`);
        continue;
      }
      if (asns !== undefined && !isList(asns, (asn) => Number.isInteger(asn) && asn > 0 && asn < 2 ** 32)) {
        fail(`${where}: asns must be distinct AS numbers`);
        continue;
      }
      for (const plmn of plmns ?? []) {
        if (!countryCodes.get(region)?.includes(plmn.slice(0, 3))) fail(`${where}: ${plmn} has a country code of another territory`);
        claim(`PLMN ${plmn}`, id, where);
      }
      for (const asn of asns ?? []) claim(`AS${asn}`, id, where);
      if (!isList(sources, isOfficialSource)) fail(`${where}: needs https sources`);
      if (!isDate(checked)) fail(`${where}: needs the date it was checked`);
      if (!carriers.has(id)) carriers.set(id, []);
      carriers.get(id)!.push({ region: region === 'global' ? null : region, ...entry });
    }
  }

  for (const [id, entries] of carriers) {
    for (const { region, hosts } of entries) {
      for (const host of hosts ?? []) {
        const network = carriers.get(host)?.find((entry) => entry.region === region);
        if (!network || network.virtual) fail(`carriers ${region} ${id}: ${host} runs no network there`);
      }
    }
  }
  return carriers;
}
