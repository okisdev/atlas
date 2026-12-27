import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { isSupportedCountry, parsePhoneNumberFromString } from 'libphonenumber-js/max';
import { isDate, isOfficialSource } from '../validation.mjs';

/** Mainland service numbers are outside the public numbering plan and arrive with and without the country code. */
const mainland = /^(1\d{4}|9\d{4,7}|10\d{6}|[48]00\d{7}|0[1-9]\d{8,10})$/;
const shortCode = /^\d{3,6}$/;
/** Seven digit service numbers of Hong Kong, which every network connects. */
const hongKong = /^1\d{6}$/;
const uses = ['support', 'outbound', 'card-loss'];

/** The international form of a national number, or undefined when it is not one as dialled inside the region. */
function international(region, number) {
  const parsed = parsePhoneNumberFromString(number, region.toUpperCase());
  if (parsed?.isValid() && parsed.formatNational().replace(/\D/g, '') === number) return parsed.number;
}

function isDialled(region, number) {
  if (typeof number !== 'string' || !/^\d+$/.test(number)) return false;
  if (region === 'cn') return mainland.test(number);
  if (region === 'hk' && hongKong.test(number)) return true;
  return shortCode.test(number) || international(region, number) !== undefined;
}

/** Outside mainland China each network answers its short codes itself, so several carriers use the same one. */
const isNetworkCode = (region, number) => region !== 'cn' && shortCode.test(number);

/** The spellings a phone may show for an incoming call. */
export function callerNumbers({ region, number }) {
  if (region === 'cn') return [number, `+86${number.replace(/^0/, '')}`];
  return [international(region, number) ?? number];
}

export function loadPhones(directory, { fail, keys }) {
  const phones = new Map();
  const claimed = new Map();
  for (const file of readdirSync(directory).sort()) {
    const region = file.slice(0, -'.json'.length);
    if (!file.endsWith('.json') || region !== region.toLowerCase() || !isSupportedCountry(region.toUpperCase())) {
      fail(`source/phones/${file}: must be named after a region with a numbering plan`);
      continue;
    }
    for (const [id, entries] of Object.entries(JSON.parse(readFileSync(join(directory, file), 'utf8')))) {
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
        phones.get(id).push({ region, number, use, source, checked });
      }
    }
  }
  return phones;
}
