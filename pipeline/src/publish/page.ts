import { Converter } from 'opencc-js/cn2t';
import { partsOf } from '../directory/descriptions.ts';
import { callingCodes, spaced } from '../directory/phones.ts';
import type { Cards, Evidence, Names, PageDirectory, PageSubjects } from '../formats.ts';
import type { Source } from '../load.ts';

const convert = Converter({ from: 'cn', to: 'hk' });
/** Hong Kong orders the word for a carrier the other way round. */
const traditional = (text: string) => convert(text).replaceAll('運營商', '營運商');
const namesIn = (tag: string) => new Intl.DisplayNames(tag, { type: 'region' });
const [names, namesHant] = [namesIn('zh-Hans'), namesIn('zh-Hant-HK')];

/** The page names the place on its own, so the English leaves it out. */
function describe(about: string, trades: Record<string, string>): Names {
  const { place, trade } = partsOf(about);
  const code = place?.toUpperCase();
  const zhHant =
    code && about.startsWith(`${names.of(code)}的`)
      ? `${namesHant.of(code)}的${traditional(trade)}`
      : traditional(about);
  return { name: trades[trade], zh: about, zhHant };
}

function withoutEvidence<Entry extends object>(entry: Entry) {
  const { sources, checked, ...rest } = entry as Entry & Partial<Record<Evidence, unknown>>;
  return rest;
}

/** What the map loads: the directory without its evidence, and how much each published file holds. */
export function buildPage(
  { directory, subjects, bics, routing }: Source,
  files: Map<string, string | Buffer>,
): PageDirectory {
  const ranges = (kind: string) =>
    new Map(
      [...files]
        .filter(([path]) => path.startsWith(`networks/${kind}/`))
        .map(([file, content]) => [
          file.slice(`networks/${kind}/`.length, -'.txt'.length),
          { file, total: String(content).split('\n').length - 1 },
        ]),
    );
  const owned = [ranges('carriers'), ranges('services')];
  const { books }: Cards = JSON.parse(String(files.get('contacts/cards.json')));
  const carried = new Map<string, string[]>();
  for (const entry of Object.values(subjects).flat()) {
    if (!('id' in entry) || !entry.region) continue;
    const { id, region } = entry;
    carried.set(id, [...(carried.get(id) ?? []), region]);
  }

  return {
    types: Object.fromEntries(directory.types.map(({ id, name, zh, zhHant }) => [id, { name, zh, zhHant }])),
    brands: directory.brands.map(({ id, name, zh, zhHant, aliases, domains, type, about, icon, phones, regions }) => {
      const placed = routing.placements.get(id)?.region;
      return {
        id,
        name,
        zh,
        zhHant,
        aliases,
        domains,
        type,
        icon,
        about: about ? describe(about, directory.trades) : undefined,
        regions: [
          ...new Set([
            ...(carried.get(id) ?? []),
            ...(placed ? [placed] : []),
            ...(phones ?? []).map(({ region }) => region),
            ...regions,
          ]),
        ],
        phones: phones?.map(({ region, number, international }) => ({
          region,
          number,
          international,
          shown: international ? spaced(international) : number,
        })),
        networks: owned.some((found) => found.has(id)) ? owned.flatMap((found) => found.get(id) ?? []) : undefined,
      };
    }),
    ...(Object.fromEntries(
      Object.entries(subjects).map(([name, entries]) => [name, entries.map(withoutEvidence)]),
    ) as unknown as PageSubjects),
    bics: Object.fromEntries([...bics.territories].map(([region, { size }]) => [region, size])),
    callingCodes: callingCodes(),
    books: Object.fromEntries(Object.entries(books).map(([book, { ids }]) => [book, ids.length])),
    networks: Object.fromEntries([...ranges('countries')].map(([code, { total }]) => [code, total])),
  };
}
