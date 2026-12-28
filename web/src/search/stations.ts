import type { StationNames } from 'atlas-pipeline/formats';
import { isCommon, shardOf } from 'atlas-pipeline/names';
import { placeName, standardName } from '../page/directory.ts';
import { LANGUAGES } from '../page/words/index.ts';
import { type Hit, INSIDE, START, WHOLE, WORD } from './hit.ts';
import { isHan, marked, plain, wordsOf } from './text.ts';

const MOST = 8;
interface Entry {
  station: StationNames;
  names: string[];
  words: string[];
  code?: string;
  weight: number;
}
const read = new WeakMap<StationNames[], Entry[]>();
function entriesOf(list: StationNames[]) {
  let entries = read.get(list);
  if (!entries) {
    entries = list.map((station) => {
      const { name, zh, zhHant, local, code, rank } = station;
      const names = [...new Set([name, zh, zhHant, local].filter((text) => text !== undefined).map(plain))];
      return {
        station,
        names,
        words: names.flatMap(wordsOf),
        code: code?.toLowerCase(),
        weight: 1 / (1 + rank / 1000),
      };
    });
    read.set(list, entries);
  }
  return entries;
}

const spoken = new Map<string, string[]>();
function placeWords(region: string) {
  if (!spoken.has(region))
    spoken.set(region, [
      region,
      ...LANGUAGES.flatMap((words) => [placeName(region, words), standardName(region, words)]).flatMap((name) => {
        const own = plain(name);
        return [own, ...wordsOf(own)];
      }),
    ]);
  return spoken.get(region)!;
}

/** The files of names that can hold what a text looks for. */
export const shardsIn = (text: string) => {
  const words = wordsOf(plain(text)).filter((word) => !isCommon(word));
  return [...new Set(words.slice(0, 4).flatMap((word) => shardOf(word) ?? []))];
};

/** Finds stations by their names and codes, the best known first. A word can also name the territory, as in `seoul station korea`. */
export function stationHits(list: StationNames[], text: string): Hit[] {
  const query = plain(text.trim()).replace(/\s+/g, ' ');
  const tokens = wordsOf(query);
  const telling = tokens.filter((token) => !isCommon(token));
  if (!telling.length) return [];
  const short = telling.join(' ');
  const hits: Hit[] = [];
  for (const { station, names, words, code, weight } of entriesOf(list)) {
    const { id, region } = station;
    const starts = (own: string[], token: string) => own.some((word) => word.startsWith(token));
    const coded = code?.startsWith(query);
    const fit =
      code === query ||
      names.some(
        (name) =>
          name === query ||
          (name.startsWith(short) &&
            wordsOf(name.slice(short.length)).every(isCommon) &&
            !/^[^\s站駅역车車火地]/.test(name.slice(short.length))),
      )
        ? WHOLE
        : coded || names.some((name) => name.startsWith(query))
          ? START
          : telling.some((token) => starts(words, token)) &&
              telling.every((token) => starts(words, token) || starts(placeWords(region), token))
            ? WORD
            : isHan(query) && names.some((name) => name.includes(query))
              ? INSIDE
              : undefined;
    if (fit === undefined) continue;
    hits.push({
      key: `station ${id}`,
      to: { place: region, station: id },
      subject: { station },
      fit,
      weight,
      ...(coded ? { evidence: marked(station.code!, 0, query.length) } : {}),
    });
  }
  return hits.sort((a, b) => a.fit - b.fit || b.weight - a.weight).slice(0, MOST);
}
