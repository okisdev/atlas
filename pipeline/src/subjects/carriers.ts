import { countryCodes, isNetworkRegion, readTerritories } from '../directory/territories.ts';
import { isDate, isList, isOfficialSource } from '../directory/validation.ts';
import type { Carrier } from '../formats.ts';
import { byBrand, type Subject } from './subject.ts';

type Entry = Omit<Carrier, 'id' | 'region' | 'plmns' | 'asns'> & Partial<Pick<Carrier, 'plmns' | 'asns'>>;

const access = ['mobile', 'broadband', 'satellite'];

export const carriers: Subject<Carrier> = {
  brand: { of: ({ id }) => id, types: ['telecom', 'utility'] },
  load(directory, checks) {
    const { fail, keys } = checks;
    const carriers: Carrier[] = [];
    const claimed = new Map<string, string>();
    function claim(key: string, id: string, where: string) {
      if (claimed.has(key) && claimed.get(key) !== id) fail(`${where}: ${key} already belongs to ${claimed.get(key)}`);
      claimed.set(key, id);
    }
    for (const { region, key: id, entry, where } of readTerritories<Entry>(
      directory,
      'carriers',
      checks,
      isNetworkRegion,
    )) {
      if (!keys(entry, ['access', 'virtual', 'hosts', 'plmns', 'asns', 'sources', 'checked'], where)) continue;
      const { plmns = [], asns = [], ...rest } = entry;
      const { virtual, hosts, sources, checked } = rest;
      if (!isList(entry.access, (value) => access.includes(value)))
        fail(`${where}: access needs distinct values from ${access.join(', ')}`);
      if (virtual !== undefined && virtual !== true) fail(`${where}: virtual is true or absent`);
      if (hosts !== undefined && !virtual) fail(`${where}: only a virtual operator has hosts`);
      if (hosts !== undefined && !isList(hosts, (host) => typeof host === 'string' && host !== id))
        fail(`${where}: hosts must be a list of other carriers`);
      if (entry.plmns !== undefined && !isList(plmns, (plmn) => typeof plmn === 'string' && /^\d{5,6}$/.test(plmn))) {
        fail(`${where}: plmns must be distinct strings of five or six digits`);
        continue;
      }
      if (entry.asns !== undefined && !isList(asns, (asn) => Number.isInteger(asn) && asn > 0 && asn < 2 ** 32)) {
        fail(`${where}: asns must be distinct AS numbers`);
        continue;
      }
      for (const plmn of plmns) {
        if (!countryCodes.get(region)?.includes(plmn.slice(0, 3)))
          fail(`${where}: ${plmn} has a country code of another territory`);
        claim(`PLMN ${plmn}`, id, where);
      }
      for (const asn of asns) claim(`AS${asn}`, id, where);
      if (!isList(sources, isOfficialSource)) fail(`${where}: needs https sources`);
      if (!isDate(checked)) fail(`${where}: needs the date it was checked`);
      carriers.push({ id, region: region === 'global' ? null : region, ...rest, plmns, asns });
    }

    for (const { id, region, hosts = [] } of carriers) {
      for (const host of hosts) {
        const network = carriers.find((entry) => entry.id === host && entry.region === region);
        if (!network || network.virtual) fail(`carriers ${region} ${id}: ${host} runs no network there`);
      }
    }
    return byBrand(carriers);
  },
};
