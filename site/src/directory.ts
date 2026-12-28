import { LANGUAGES } from './language.ts';
import type { Words } from './words/en.ts';

/** One text in each language of the catalog. */
export type Texts = Record<Words['field'], string>;
export interface Brand extends Texts {
  id: string;
  aliases?: string[];
  domains: string[];
  type?: string;
  about?: Texts;
  icon?: string;
  regions: string[];
  /** A number without an international form works only inside its region. */
  phones?: { region: string; number: string; international?: string; shown: string }[];
  /** The files of its address ranges, with how many each holds. */
  networks?: { file: string; total: number }[];
}
export interface Carrier {
  id: string;
  region: string | null;
  plmns: string[];
  asns: number[];
}
export interface Airline {
  id: string;
  region: string;
  iata: string[];
  icao: string[];
}
export interface Airport extends Texts {
  iata: string;
  icao?: string;
  region: string;
  type: 'hub' | 'large' | 'medium' | 'small' | 'heliport' | 'seaplane';
  city: Texts;
  position: [longitude: number, latitude: number];
  /** The brand that runs it. */
  brand?: string;
}
export interface Bank {
  id: string;
  region: string;
  bics: string[];
}
export interface CallingCode {
  region: string;
  code: string;
  /** What its numbers start with when other places share the code. */
  areas: string[];
}
export interface Directory {
  types: Record<string, Texts>;
  brands: Brand[];
  carriers: Carrier[];
  airlines: Airline[];
  airports: Airport[];
  banks: Bank[];
  /** How many SWIFT codes each place has. */
  bics: Record<string, number>;
  callingCodes: CallingCode[];
  books: Record<string, number>;
  /** How many address ranges each place has. */
  networks: Record<string, number>;
}

export const BASE = 'https://ruleset.harisfox.com/latest/';
/** The place of a brand that no single territory can claim. It has no spot on the map. */
export const NOWHERE = 'none';

const territories = new Map(LANGUAGES.map(({ tag }) => [tag, new Intl.DisplayNames(tag, { type: 'region' })]));
const standard = (code: string, { tag }: Words) => territories.get(tag)!.of(code.toUpperCase()) ?? code;
export const placeName = (code: string, words: Words) => (words.place as Record<string, string>)[code] ?? standard(code, words);
export const typeName = (type: string | undefined, { types }: Directory, words: Words) =>
  (type ? ((words.type as Record<string, string>)[type] ?? types[type]?.[words.field] ?? type) : words.kind.other);

export const aboutOf = ({ about, type }: Brand, directory: Directory, words: Words) => about?.[words.field] ?? typeName(type, directory, words);

export const isAt = ({ regions }: Brand, place: string | undefined) =>
  !place || (place === NOWHERE ? !regions.length : regions.includes(place));

export interface Match {
  place?: string;
  brand?: Brand;
  airport?: Airport;
  /** The number or code that matched. */
  note?: string;
}

const SIZES: Airport['type'][] = ['hub', 'large', 'medium', 'small', 'seaplane', 'heliport'];
/** The place of an airport in a list, from the largest. */
export const sizeOf = ({ type }: Airport) => SIZES.indexOf(type);
export const airportsAt = ({ airports }: Directory, place: string | undefined) => (place ? airports.filter(({ region }) => region === place) : airports);
/** Brands that only stand for an airport of the directory, which is listed instead. */
export const operators = ({ airports }: Directory) => new Set(airports.map(({ brand }) => brand));

function byDomain({ brands }: Directory, host: string): Brand | undefined {
  let best: Brand | undefined;
  let length = 0;
  for (const brand of brands) {
    for (const domain of brand.domains) {
      if (domain.length > length && (host === domain || host.endsWith(`.${domain}`))) [best, length] = [brand, domain.length];
    }
  }
  return best;
}

/** North America tells its members apart by area code, so theirs belongs to the calling code. */
export const callingCode = ({ code, areas }: CallingCode) => `+${code}${code === '1' && areas.length ? ` ${areas.join(', ')}` : ''}`;

/** The places that a full number, or the start of one, can belong to. */
function byCallingCode({ callingCodes }: Directory, digits: string): Match[] {
  const sharing = callingCodes.filter(({ code }) => digits.startsWith(code));
  const inside = sharing.filter(({ code, areas }) => areas.some((area) => digits.startsWith(code + area)));
  const found = inside.length ? inside : sharing.filter(({ code, areas }) => !areas.length || digits === code);
  return found.map((entry) => ({ place: entry.region, note: callingCode(entry) }));
}

/** Reads a code of an airline, alone or at the front of a flight number. */
function byFlight({ airlines }: Directory, query: string, brands: Map<string, Brand>): Match[] {
  const code = /^((?=.?[A-Z])[A-Z\d]{2}|[A-Z]{3})(?:[ -]?\d{1,4}[A-Z]?)?$/.exec(query.toUpperCase())?.[1];
  if (!code) return [];
  const matches = airlines.filter(({ iata, icao }) => iata.includes(code) || icao.includes(code));
  return matches.map(({ id, region }) => ({ brand: brands.get(id), place: region, note: code }));
}

/** The first eight characters of a SWIFT code, which name the institution. Its fifth and sixth name the place. */
export const bicIn = (text: string, { bics }: Directory) => {
  const code = /^([A-Z\d]{4}[A-Z]{2}[A-Z\d]{2})([A-Z\d]{3})?$/.exec(text.replaceAll(' ', '').toUpperCase())?.[1];
  return code && bics[code.slice(4, 6).toLowerCase()] ? code : undefined;
};

const LIMIT = 40;

/** Reads any text as a domain, a SWIFT code, a network code, a number, a calling code, an AS number, a flight, an airport, a place or a name. */
export function search(directory: Directory, text: string): Match[] {
  const query = text.trim();
  if (!query) return [];
  const brands = new Map(directory.brands.map((brand) => [brand.id, brand]));
  const flights = byFlight(directory, query, brands);
  const bic = bicIn(query, directory);
  const banks: Match[] = bic ? directory.banks.filter(({ bics }) => bics.includes(bic)).map(({ id, region }) => ({ brand: brands.get(id), place: region, note: bic })) : [];
  if (banks.length) return banks;
  const asn = /^as\s?(\d+)$/i.exec(query)?.[1];
  if (asn) {
    const matches: Match[] = directory.carriers.filter(({ asns }) => asns.includes(Number(asn))).map(({ id, region }) => ({ brand: brands.get(id), place: region ?? undefined, note: `AS${asn}` }));
    if (matches.length) return [...matches, ...flights];
  }
  if (/^\+?[\d\s()-]+$/.test(query)) {
    const digits = query.replace(/\D/g, '');
    const networks: Match[] = directory.carriers.filter(({ plmns }) => plmns.includes(digits)).map(({ id, region }) => ({ brand: brands.get(id), place: region ?? undefined, note: digits }));
    const abroad = /^(\+|00)/.test(query);
    const full = abroad ? digits.replace(/^00/, '') : digits;
    const codes = new Map(directory.callingCodes.map(({ region, code }) => [region, code]));
    const same = ({ region, number, international }: { region: string; number: string; international?: string }) =>
      (!query.startsWith('+') && number === digits) || full === (international?.slice(1) ?? `${codes.get(region)}${number}`);
    const places = abroad || directory.callingCodes.some(({ code }) => code === digits) ? byCallingCode(directory, full) : [];
    const phones: Match[] = directory.brands.flatMap((brand) => (brand.phones ?? []).filter(same).map(({ region, number }) => ({ brand, place: region, note: number })));
    if (networks.length || phones.length || places.length) return [...networks, ...phones, ...places].slice(0, LIMIT);
  }
  const host = query.toLowerCase().replace(/^[a-z][\w+.-]*:\/\//, '').replace(/^[^/@]*@/, '').replace(/[/?#].*$/, '').replace(/:\d+$/, '').replace(/\.$/, '');
  if (/^([a-z\d_-]+\.)+[a-z][a-z\d-]+$/.test(host)) {
    const brand = byDomain(directory, host);
    if (brand) return [{ brand, note: host }];
  }
  const wanted = query.toLowerCase();
  const rank = (names: string[], text = wanted) => {
    const lower = names.map((name) => name.toLowerCase());
    return lower.includes(text) ? 0 : lower.some((name) => name.startsWith(text)) ? 1 : text.length > 1 && lower.some((name) => name.includes(text)) ? 2 : 3;
  };
  /* People add the word to the city: `tokyo airport`, `东京机场`. */
  const city = wanted.replace(/\s*(airport|机场|機場)$/, '') || wanted;
  const upper = query.toUpperCase();
  const coded: Match[] = directory.airports.filter(({ iata, icao }) => iata === upper || icao === upper).map((airport) => ({ airport, place: airport.region, note: airport.iata }));
  const spellings = (code: string) => LANGUAGES.flatMap((words) => [placeName(code, words), standard(code, words)]);
  const codes = [...new Set([...directory.brands.flatMap(({ regions }) => regions), ...directory.airports.map(({ region }) => region)])];
  const found = [
    ...codes.map((place) => ({ match: { place } as Match, weight: 300, rank: rank(spellings(place)) })),
    ...directory.brands.map((brand) => ({ match: { brand } as Match, weight: brand.regions.length, rank: rank([brand.name, brand.zh, brand.zhHant, brand.id, ...(brand.aliases ?? [])]) })),
    ...directory.airports.map((airport) => ({
      match: { airport, place: airport.region, note: airport.iata } as Match, weight: 60 - 15 * sizeOf(airport),
      rank: Math.min(rank([airport.name, airport.zh, airport.zhHant]), rank([airport.city.name, airport.city.zh, airport.city.zhHant], city) + 1),
    })),
  ];
  const named = found.filter((entry) => entry.rank < 3).sort((a, b) => a.rank - b.rank || b.weight - a.weight);
  const exact = named.filter((entry) => entry.match.brand && !entry.rank).map(({ match }) => match);
  /* A code of three letters is often the name of a brand too, and the name is what people mean. */
  const all = [...exact, ...coded, ...flights, ...named.map(({ match }) => match)];
  const run = new Set(all.map(({ airport }) => airport?.brand));
  const seen = new Set<Brand | Airport | string | undefined>();
  return all.filter(({ brand, airport, place }) => {
    const subject = airport ?? brand ?? place;
    if (seen.has(subject) || (brand && run.has(brand.id))) return false;
    seen.add(subject);
    return true;
  }).slice(0, LIMIT);
}
