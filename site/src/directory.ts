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
  phones?: { region: string; number: string }[];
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
export interface Directory {
  types: Record<string, Texts>;
  brands: Brand[];
  carriers: Carrier[];
  airlines: Airline[];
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
  /** The number or code that matched. */
  note?: string;
}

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

/** Reads a code of an airline, alone or at the front of a flight number. */
function byFlight({ airlines }: Directory, query: string, brands: Map<string, Brand>): Match[] {
  const code = /^((?=.?[A-Z])[A-Z\d]{2}|[A-Z]{3})(?:[ -]?\d{1,4}[A-Z]?)?$/.exec(query.toUpperCase())?.[1];
  if (!code) return [];
  const matches = airlines.filter(({ iata, icao }) => iata.includes(code) || icao.includes(code));
  return matches.map(({ id, region }) => ({ brand: brands.get(id), place: region, note: code }));
}

const LIMIT = 40;

/** Reads any text as a domain, a network code, a number, an AS number, a flight, a place or a name. */
export function search(directory: Directory, text: string): Match[] {
  const query = text.trim();
  if (!query) return [];
  const brands = new Map(directory.brands.map((brand) => [brand.id, brand]));
  const flights = byFlight(directory, query, brands);
  const asn = /^as\s?(\d+)$/i.exec(query)?.[1];
  if (asn) {
    const matches: Match[] = directory.carriers.filter(({ asns }) => asns.includes(Number(asn))).map(({ id, region }) => ({ brand: brands.get(id), place: region ?? undefined, note: `AS${asn}` }));
    if (matches.length) return [...matches, ...flights];
  }
  if (/^\+?[\d\s()-]+$/.test(query)) {
    const digits = query.replace(/\D/g, '');
    const networks: Match[] = directory.carriers.filter(({ plmns }) => plmns.includes(digits)).map(({ id, region }) => ({ brand: brands.get(id), place: region ?? undefined, note: digits }));
    const same = (number: string) => number === digits || (query.startsWith('+') && number.length > 4 && digits.endsWith(number.replace(/^0/, '')));
    const phones: Match[] = directory.brands.flatMap((brand) => (brand.phones ?? []).filter(({ number }) => same(number)).map(({ region, number }) => ({ brand, place: region, note: number })));
    if (networks.length || phones.length) return [...networks, ...phones].slice(0, LIMIT);
  }
  const host = query.toLowerCase().replace(/^[a-z][\w+.-]*:\/\//, '').replace(/^[^/@]*@/, '').replace(/[/?#].*$/, '').replace(/:\d+$/, '').replace(/\.$/, '');
  if (/^([a-z\d_-]+\.)+[a-z][a-z\d-]+$/.test(host)) {
    const brand = byDomain(directory, host);
    if (brand) return [{ brand, note: host }];
  }
  const wanted = query.toLowerCase();
  const rank = (names: string[]) => {
    const lower = names.map((name) => name.toLowerCase());
    return lower.includes(wanted) ? 0 : lower.some((name) => name.startsWith(wanted)) ? 1 : wanted.length > 1 && lower.some((name) => name.includes(wanted)) ? 2 : 3;
  };
  const spellings = (code: string) => LANGUAGES.flatMap((words) => [placeName(code, words), standard(code, words)]);
  const codes = [...new Set(directory.brands.flatMap(({ regions }) => regions))];
  const found = [
    ...codes.map((place) => ({ match: { place } as Match, weight: 300, rank: rank(spellings(place)) })),
    ...directory.brands.map((brand) => ({ match: { brand } as Match, weight: brand.regions.length, rank: rank([brand.name, brand.zh, brand.zhHant, brand.id, ...(brand.aliases ?? [])]) })),
  ];
  const named = found.filter((entry) => entry.rank < 3).sort((a, b) => a.rank - b.rank || b.weight - a.weight).map(({ match }) => match);
  return [...flights, ...named.filter(({ brand }) => !brand || !flights.some((flight) => flight.brand === brand))].slice(0, LIMIT);
}
