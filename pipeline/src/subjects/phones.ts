import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Metadata } from 'libphonenumber-js/core';
import { type CountryCode, getCountries, getCountryCallingCode, isSupportedCountry, parsePhoneNumberFromString } from 'libphonenumber-js/max';
import metadata from 'libphonenumber-js/max/metadata';
import { type Checks, isDate, isOfficialSource } from '../directory/validation.ts';

export interface Phone {
  region: string;
  /** As dialled inside the region. */
  number: string;
  /** Absent when the number works only inside its region. */
  international?: string;
  use: ('support' | 'outbound' | 'card-loss')[];
  source: string;
  checked: string;
}
export interface CallingCode {
  region: string;
  code: string;
  /** What its numbers start with when other places share the code. */
  areas: string[];
}
type Dialled = Pick<Phone, 'region' | 'number'>;

/** Mainland service numbers are outside the public numbering plan and arrive with and without the country code. */
const mainland = /^(1\d{4}|9\d{4,7}|10\d{6}|[48]00\d{7}|0[1-9]\d{8,10})$/;
const shortCode = /^\d{3,6}$/;
/** Seven digit service numbers of Hong Kong, which every network connects. */
const hongKong = /^1\d{6}$/;
const uses = ['support', 'outbound', 'card-loss'];

/** Territories that use the code of another and have no numbering plan of their own. */
const borrowed = { gs: '500', pn: '64' };

/** The types of the package leave this method out. */
const numberingPlans = () => new Metadata(metadata) as Metadata & { getCountryCodesForCallingCode(code: string): string[] };

/** The digits that set a territory apart from the others with its calling code, none for the one the code is named after. */
function areasOf(region: CountryCode, code: string): string[] {
  const plan = numberingPlans();
  if (plan.getCountryCodesForCallingCode(code)[0] === region) return [];
  plan.selectNumberingPlan(region);
  const leading = plan.numberingPlan?.leadingDigits();
  if (!leading) return [];
  const pattern = new RegExp(`^(?:${leading})`);
  const areas: string[] = [];
  for (let prefixes = [''], length = 0; length < 5; length++) {
    prefixes = prefixes.flatMap((prefix) => Array.from({ length: 10 }, (_, digit) => `${prefix}${digit}`)).filter((prefix) => !areas.some((area) => prefix.startsWith(area)));
    areas.push(...prefixes.filter((prefix) => pattern.test(prefix)));
  }
  return code === '1' ? areas.filter((area) => area.length === 3) : areas;
}

/** Every territory with its calling code. The one a shared code is named after comes first. */
export function callingCodes(): CallingCode[] {
  const main = (region: string, code: string) => numberingPlans().getCountryCodesForCallingCode(code)[0] === region.toUpperCase();
  const entries = [
    ...getCountries().map((country) => {
      const code = getCountryCallingCode(country);
      return { region: country.toLowerCase(), code, areas: areasOf(country, code) };
    }),
    ...Object.entries(borrowed).map(([region, code]) => ({ region, code, areas: [] })),
  ];
  return entries.sort((a, b) => a.code.localeCompare(b.code) || Number(main(b.region, b.code)) - Number(main(a.region, a.code)) || a.region.localeCompare(b.region));
}

/** The international form of a national number, or undefined when it is not one as dialled inside the region. */
function international(region: string, number: string) {
  const parsed = parsePhoneNumberFromString(number, region.toUpperCase() as CountryCode);
  if (parsed?.isValid() && parsed.formatNational().replace(/\D/g, '') === number) return parsed.number;
}

function isDialled(region: string, number: unknown) {
  if (typeof number !== 'string' || !/^\d+$/.test(number)) return false;
  if (region === 'cn') return mainland.test(number);
  if (region === 'hk' && hongKong.test(number)) return true;
  return shortCode.test(number) || international(region, number) !== undefined;
}

/** Outside mainland China each network answers its short codes itself, so several carriers use the same one. */
const isNetworkCode = (region: string, number: string) => region !== 'cn' && shortCode.test(number);

/** The number with its calling code, or undefined for one that works only inside the region. */
const fullNumber = ({ region, number }: Dialled) => (region === 'cn' ? `+86${number.replace(/^0/, '')}` : international(region, number));

/** A full number in groups, as people write it. */
export function spaced(full: string) {
  const parsed = parsePhoneNumberFromString(full);
  if (!parsed) throw new Error(`${full} is not a full number`);
  return parsed.isValid() ? parsed.formatInternational() : `+${parsed.countryCallingCode} ${parsed.nationalNumber}`;
}

/** The spellings a phone may show for an incoming call. */
export function callerNumbers(phone: Dialled) {
  const full = fullNumber(phone);
  return phone.region === 'cn' ? [phone.number, full!] : [full ?? phone.number];
}

export function loadPhones(directory: string, { fail, keys }: Checks) {
  const phones = new Map<string, Phone[]>();
  const claimed = new Map<string, string>();
  for (const file of readdirSync(directory).sort()) {
    const region = file.slice(0, -'.json'.length);
    if (!file.endsWith('.json') || region !== region.toLowerCase() || !isSupportedCountry(region.toUpperCase())) {
      fail(`data/phones/${file}: must be named after a region with a numbering plan`);
      continue;
    }
    for (const [id, entries] of Object.entries<Phone[]>(JSON.parse(readFileSync(join(directory, file), 'utf8')))) {
      const where = `phones ${region} ${id}`;
      if (!Array.isArray(entries) || !entries.length) {
        fail(`${where}: must be a non empty array`);
        continue;
      }
      for (const entry of entries) {
        if (!keys(entry, ['number', 'use', 'source', 'checked'], where)) continue;
        const { number, use, source, checked } = entry;
        if (!isDialled(region, number)) {
          fail(`${where}: ${number} is not a national number in ${region}`);
          continue;
        }
        if (!Array.isArray(use) || !use.length || new Set(use).size !== use.length || !use.every((value) => uses.includes(value))) {
          fail(`${where}: ${number} needs distinct uses from ${uses.join(', ')}`);
        }
        if (!isOfficialSource(source)) fail(`${where}: ${number} needs an https source`);
        if (!isDate(checked)) fail(`${where}: ${number} needs the date it was checked`);
        if (!isNetworkCode(region, number)) {
          const key = `${region} ${number}`;
          if (claimed.has(key)) fail(`${where}: ${number} already belongs to ${claimed.get(key)}`);
          claimed.set(key, id);
        }
        if (!phones.has(id)) phones.set(id, []);
        const full = fullNumber({ region, number });
        phones.get(id)!.push({ region, number, ...(full ? { international: full } : {}), use, source, checked });
      }
    }
  }
  return phones;
}
