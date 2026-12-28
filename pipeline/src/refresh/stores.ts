import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { isTerritory, readTerritories } from '../directory/territories.ts';
import { validation } from '../directory/validation.ts';
import { download } from '../download.ts';
import type { City, Store } from '../formats.ts';
import { kilometers } from '../networks/places.ts';
import { cacheFile, digest, type StoreSnapshot } from '../networks/snapshot.ts';
import { cache, data } from '../paths.ts';
import type { StoreLine } from '../stores.ts';
import { type Feature, fileOf, type Properties, recentRuns, regionOf, round, statisticsOf } from './crawl.ts';

/** A chain: its item in Wikidata, which the crawl gives every store, and the crawls of its own site, the widest first. */
export interface Chain {
  item: string;
  spiders: string[];
}

export const chains: Record<string, Chain> = {
  /* Fuel. */
  '76': { item: 'Q1658320', spiders: ['phillips_66_conoco_76'] },
  arco: { item: 'Q304769', spiders: ['marathon_petroleum_us'] },
  bp: { item: 'Q152057', spiders: ['bp'] },
  caltex: { item: 'Q277470', spiders: ['caltex', 'z_energy_nz'] },
  chevron: { item: 'Q319642', spiders: ['chevron_us'] },
  conoco: { item: 'Q109341187', spiders: ['phillips_66_conoco_76'] },
  eneos: { item: 'Q1640290', spiders: ['eneos_jp'] },
  gulf: { item: 'Q5617505', spiders: ['gulf_pr_us', 'gulf_gb', 'gulf_ge', 'gulf_ar'] },
  idemitsu: { item: 'Q114731101', spiders: ['apollostation_jp'] },
  'marathon-petroleum': { item: 'Q458363', spiders: ['marathon_petroleum_us'] },
  'phillips-66': { item: 'Q1656230', spiders: ['phillips_66_conoco_76'] },
  shell: { item: 'Q110716465', spiders: ['shell', 'shell_au'] },
  speedway: { item: 'Q7575683', spiders: ['speedway_us'] },
  sunoco: { item: 'Q1423218', spiders: ['sunoco_us'] },
  'total-energies': { item: 'Q154037', spiders: ['total_energies'] },
  valero: { item: 'Q1283291', spiders: ['valero', 'valero_gb_ie', 'valero_mx'] },
};

const version = join(data, 'generated/stores.json');
/** How many crawls to compare. One with less than this part of the most stores was cut short. */
const tries = 10;
const complete = 0.9;
const largestChange = 0.2;
/** Kilometers to the nearest city of the territory, beyond which a position is wrong. */
const farthest = 330;
/** Kilometers within which a second crawl means the store that the first one has. */
const same = 0.15;

/** `１０` as `10`, on one line. */
const tidy = (text = '') =>
  text
    .replaceAll(/[！-～]/g, (sign) => sign.normalize('NFKC'))
    .replace(/[\s|]+/g, ' ')
    .trim();
/** Points of the compass, kinds of roads and numerals that stay in capitals. */
const abbreviation = /^(NE|NW|SE|SW|US|FM|CR|SR|RN|II|III|IV|VI|BP|SS|IC|PLC|LLC)$/;
/** `3905 LA VISTA RD.` as `3905 La Vista Rd.`, when nothing in it is in small letters. */
export const calm = (text: string) =>
  /\p{Ll}/u.test(text)
    ? text
    : text
        .replaceAll(/(?<![\p{L}\p{M}\d])\p{Lu}[\p{Lu}\p{M}]+(?![\p{L}\p{M}\d])/gu, (word) =>
          abbreviation.test(word) ? word : word[0] + word.slice(1).toLowerCase(),
        )
        .replaceAll(/(?<=\d)(ST|ND|RD|TH)\b/g, (ending) => ending.toLowerCase());
const plain = (text: string) => text.toLowerCase().replaceAll(/[^\p{L}\p{N}]/gu, '');

/** What tells a store from the others of its brand, or nothing when the crawl has only the brand. */
function nameOf({ branch, name, brand = '', 'brand:en': english = '', 'brand:ja': japanese = '' }: Properties) {
  const own = tidy(branch) || tidy(name);
  return [brand, english, japanese].some((known) => plain(known) === plain(own)) ? '' : calm(own);
}

/** Whether a position can be in the territory at all. */
export function placeChecker(cities: Pick<City, 'region' | 'position'>[]) {
  const inside = Map.groupBy(cities, ({ region }) => region);
  return (region: string, position: Store['position']) =>
    (inside.get(region) ?? []).some((city) => kilometers(city.position, position) < farthest);
}

/** The stores of a chain by territory, from its crawls in order. A shop and a pump at one spot are one store. */
export function storesOf(
  { item, spiders }: Chain,
  crawls: Map<string, Feature[]>,
  fits: ReturnType<typeof placeChecker>,
) {
  const places = new Map<string, Store[]>();
  const ids = new Set<string>();
  const spots = new Map<string, Store['position'][]>();
  let left = 0;
  for (const spider of spiders) {
    const added: Store['position'][] = [];
    const taken = new Set<string>();
    for (const { properties, geometry } of crawls.get(spider)!) {
      if (properties['brand:wikidata'] !== item) continue;
      const region = regionOf(properties);
      const position =
        geometry && ([round(geometry.coordinates[0]), round(geometry.coordinates[1])] as [number, number]);
      if (!position || !region || !isTerritory(region) || !fits(region, position)) {
        left++;
        continue;
      }
      const spot = position.join();
      const cell = position.map((degrees) => Math.floor(degrees * 100)).join();
      if (taken.has(spot) || (spots.get(cell) ?? []).some((other) => kilometers(other, position) < same)) continue;
      taken.add(spot);
      added.push(position);
      const code = tidy(properties.ref) || spot;
      const id = ids.has(`${region} ${code}`) ? `${code} ${spot}` : code;
      ids.add(`${region} ${id}`);
      const name = nameOf(properties);
      const city = calm(tidy(properties['addr:city']));
      const address = calm(
        tidy(
          properties['addr:full'] ??
            properties['addr:street_address'] ??
            [properties['addr:housenumber'], properties['addr:street']].filter(Boolean).join(' '),
        ),
      );
      const phone = tidy(properties.phone?.split(';')[0]);
      if (!places.has(region)) places.set(region, []);
      places.get(region)!.push({
        id,
        ...(name ? { name } : {}),
        ...(city ? { city } : {}),
        ...(address ? { address } : {}),
        ...(phone ? { phone } : {}),
        position,
      });
    }
    /* Two stores of one crawl may face each other across a road, so only later crawls look at its spots. */
    for (const position of added)
      for (const east of [-1, 0, 1])
        for (const north of [-1, 0, 1]) {
          const cell = [Math.floor(position[0] * 100) + east, Math.floor(position[1] * 100) + north].join();
          if (!spots.has(cell)) spots.set(cell, []);
          spots.get(cell)!.push(position);
        }
  }
  for (const listed of places.values()) listed.sort((a, b) => (a.id < b.id ? -1 : 1));
  return { places, left };
}

/** The newest crawl of each site that holds about as many stores as the best of the last ones. */
export function newestComplete(runs: { run: string; totals: Map<string, number> }[], spider: string) {
  const most = Math.max(...runs.map(({ totals }) => totals.get(spider) ?? 0));
  return most ? runs.find(({ totals }) => (totals.get(spider) ?? 0) >= most * complete)?.run : undefined;
}

if (import.meta.main) {
  const accept = process.argv.includes('--accept');
  const runs = await Promise.all(
    (await recentRuns()).slice(0, tries).map(async (run) => {
      const { results }: { results: { spider: string; features: number }[] } = JSON.parse(
        String(await download(statisticsOf(run))),
      );
      return { run, totals: new Map(results.map(({ spider, features }) => [spider, features])) };
    }),
  );
  const crawls: Record<string, string> = {};
  const features = new Map<string, Feature[]>();
  const wanted = [...new Set(Object.values(chains).flatMap(({ spiders }) => spiders))].sort();
  for (const spider of wanted) {
    const run = newestComplete(runs, spider);
    if (!run) throw new Error(`${spider}: none of the last ${tries} crawls has a store`);
    crawls[spider] = run;
  }
  const queue = [...wanted];
  mkdirSync(cache, { recursive: true });
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let spider = queue.shift(); spider; spider = queue.shift()) {
        const file = join(cache, `crawl-${crawls[spider]}-${spider}.geojson`);
        if (!existsSync(file)) writeFileSync(file, await download(fileOf(crawls[spider], spider), 300_000));
        features.set(spider, JSON.parse(readFileSync(file, 'utf8')).features);
      }
    }),
  );
  const checks = validation();
  const cities = [...readTerritories<City>(data, 'cities', checks, isTerritory)].map(({ region, entry }) => ({
    region,
    position: entry.position,
  }));
  const fits = placeChecker(cities);
  const before: StoreSnapshot | undefined = existsSync(version) ? JSON.parse(readFileSync(version, 'utf8')) : undefined;
  const totals: Record<string, number> = {};
  const lines: StoreLine[] = [];
  for (const [brand, chain] of Object.entries(chains).sort(([a], [b]) => (a < b ? -1 : 1))) {
    const { places, left } = storesOf(chain, features, fits);
    const total = [...places.values()].reduce((sum, { length }) => sum + length, 0);
    if (!total) throw new Error(`${brand}: no store has the item ${chain.item}`);
    const known = before?.totals[brand];
    if (!accept && known && Math.abs(total - known) > Math.max(10, known * largestChange))
      throw new Error(`${brand}: ${known} stores became ${total}. Pass --accept once that is confirmed.`);
    totals[brand] = total;
    for (const [region, stores] of [...places].sort(([a], [b]) => (a < b ? -1 : 1)))
      lines.push({ brand, region, stores });
    console.log(
      `${brand}: ${total} in ${places.size} places${left ? `, ${left} left out without a position in their territory` : ''}`,
    );
  }
  const content = gzipSync(lines.map((line) => `${JSON.stringify(line)}\n`).join(''), { level: 9 });
  const files = { store: digest(content) };
  writeFileSync(cacheFile('store', files.store), content);
  writeFileSync(join(cache, 'store.jsonl.gz'), content);
  const release = `stores-${files.store.slice(0, 12)}`;
  writeFileSync(version, `${JSON.stringify({ release, crawls, totals, files } satisfies StoreSnapshot, null, 2)}\n`);
  console.log(
    `${Object.values(totals).reduce((sum, total) => sum + total, 0)} stores, ${content.length} bytes, ${release}`,
  );
}
