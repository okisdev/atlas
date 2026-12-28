import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { download } from '../download.ts';
import type { Hotel } from '../formats.ts';
import { data } from '../paths.ts';
import type { Hotels } from '../subjects/hotels.ts';

/** A hotel group: its file in the crawl, and the brand behind each address of its site. */
interface Group {
  spider: string;
  /** A crawl with fewer hotels was cut short. */
  least: number;
  brands: Record<string, string>;
  /** Hotels that the site puts in the wrong territory. */
  moved?: Record<string, string>;
}
interface Feature {
  properties: Record<string, string | undefined>;
  geometry: { coordinates: [number, number] } | null;
}

const root = join(data, 'generated/hotels');
const version = join(data, 'generated/hotels.json');
const runs = 'https://data.alltheplaces.xyz/runs/history.json';
const fileOf = (run: string, spider: string) =>
  `https://alltheplaces-data.openaddresses.io/runs/${run}/output/${spider}.geojson`;
/** How many weekly crawls to look through for a complete one. */
const tries = 10;
const largestChange = 0.2;

const groups: Group[] = [
  {
    spider: 'ihg_hotels',
    least: 6500,
    brands: {
      armyhotels: 'ihg-army-hotels',
      atwellsuites: 'atwell-suites',
      avidhotels: 'avid-hotels',
      candlewood: 'candlewood-suites',
      crowneplaza: 'crowne-plaza',
      evenhotels: 'even-hotels',
      'garner-hotels': 'garner-hotels',
      'holiday-inn-the-niu': 'holiday-inn',
      holidayinn: 'holiday-inn',
      holidayinnclubvacations: 'holiday-inn-club-vacations',
      holidayinnexpress: 'holiday-inn-express',
      holidayinnresorts: 'holiday-inn',
      hotelindigo: 'hotel-indigo',
      intercontinental: 'intercontinental',
      kimptonhotels: 'kimpton',
      'noted-collection': 'noted-collection',
      regent: 'regent',
      'ruby-hotels': 'ruby-hotels',
      spnd: 'ihg',
      staybridge: 'staybridge-suites',
      vignettecollection: 'vignette-collection',
      voco: 'voco',
    },
    moved: { plsgc: 'tc', plsgr: 'tc' },
  },
];

const tidy = (text: string) =>
  text
    .replace(/^Independent \(SPHC\) /, '')
    .replace(/\s+/g, ' ')
    .trim();
const round = (degrees: number) => Math.round(degrees * 1e4) / 1e4;

/** The hotels of a crawl by brand. One that is listed under two brands belongs to the one its name starts with. */
export function hotelsOf(features: Feature[], { brands, moved = {} }: Pick<Group, 'brands' | 'moved'>) {
  const found = new Map<string, { brand: string; hotel: Hotel }>();
  const unknown = new Set<string>();
  const unread: string[] = [];
  for (const { properties, geometry } of features) {
    const url = properties.website ?? '';
    const [, slug, id] = /^https:\/\/[^/]+\/([^/]+)\/.*\/([a-z\d]+)\/hoteldetail$/.exec(url) ?? [];
    if (!id) continue;
    const brand = brands[slug];
    if (!brand) {
      unknown.add(slug);
      continue;
    }
    const region = moved[id] ?? properties['addr:country']?.toLowerCase();
    if (!geometry || !region || !properties.name || properties.name.includes('${')) {
      unread.push(url);
      continue;
    }
    const name = tidy(properties.name);
    const spelled = (text: string) => text.toLowerCase().replaceAll(/[^a-z]/g, '');
    const fits = (brand: string) => (spelled(name).startsWith(spelled(brand)) ? brand.length : 0);
    const other = found.get(id);
    if (other && fits(other.brand) >= fits(brand)) continue;
    const [longitude, latitude] = geometry.coordinates;
    const { phone, 'addr:street_address': street, 'addr:postcode': postcode } = properties;
    const address = [street, postcode].filter(Boolean).join(', ');
    found.set(id, {
      brand,
      hotel: {
        id,
        region,
        name,
        city: tidy(properties['addr:city'] ?? '') || name,
        ...(address ? { address: tidy(address) } : {}),
        ...(phone ? { phone: tidy(phone) } : {}),
        url,
        position: [round(longitude), round(latitude)],
      },
    });
  }
  const hotels: Hotels = new Map();
  for (const { brand, hotel } of [...found.values()].sort((a, b) => a.hotel.id.localeCompare(b.hotel.id, 'en')))
    hotels.set(brand, [...(hotels.get(brand) ?? []), hotel]);
  return { hotels, unknown: [...unknown], unread };
}

/** One hotel on each line, so that a change of one shows as one. */
export const fileText = (hotels: Hotel[]) =>
  `{\n${hotels.map(({ id, ...hotel }) => `  ${JSON.stringify(id)}: ${JSON.stringify(hotel)}`).join(',\n')}\n}\n`;

async function newest({ spider, least }: Group) {
  const history: { run_id: string }[] = JSON.parse(String(await download(runs)));
  const recent = history.map(({ run_id }) => run_id).toSorted((a, b) => b.localeCompare(a));
  for (const run of recent.slice(0, tries)) {
    /* A crawl that was cut short may have no file or half of one. */
    const features = await download(fileOf(run, spider))
      .then((file): Feature[] => JSON.parse(String(file)).features)
      .catch((): Feature[] => []);
    console.log(`${spider} ${run}: ${features.length}`);
    if (features.length >= least) return { run, features };
  }
  throw new Error(`${spider}: none of the last ${tries} crawls is complete`);
}

if (import.meta.main) {
  const accept = process.argv.includes('--accept');
  const crawls: Record<string, string> = {};
  const all: Hotels = new Map();
  for (const group of groups) {
    const { run, features } = await newest(group);
    const { hotels, unknown, unread } = hotelsOf(features, group);
    if (unknown.length) throw new Error(`${group.spider}: no brand for ${unknown.join(', ')}`);
    for (const url of unread) console.log(`Not read, add it by hand: ${url}`);
    crawls[group.spider] = run;
    for (const [brand, entries] of hotels) all.set(brand, entries);
  }
  const before = existsSync(root)
    ? new Map(
        readdirSync(root).map((file) => [
          file.slice(0, -'.json'.length),
          Object.keys(JSON.parse(readFileSync(join(root, file), 'utf8'))).length,
        ]),
      )
    : new Map<string, number>();
  for (const [brand, total] of before) {
    const now = all.get(brand)?.length ?? 0;
    if (!accept && Math.abs(now - total) > Math.max(10, total * largestChange))
      throw new Error(`${brand}: ${total} hotels became ${now}. Pass --accept once that is confirmed.`);
  }
  mkdirSync(root, { recursive: true });
  for (const brand of before.keys()) if (!all.has(brand)) rmSync(join(root, `${brand}.json`));
  for (const [brand, entries] of all) {
    writeFileSync(join(root, `${brand}.json`), fileText(entries));
    console.log(`${brand}: ${entries.length}`);
  }
  writeFileSync(version, `${JSON.stringify({ crawls }, null, 2)}\n`);
}
