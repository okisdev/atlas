import type { PageDirectory as Directory } from 'atlas-pipeline/formats';
import { codeReader } from './codes.ts';
import { domainReader } from './domains.ts';
import type { Hit } from './hit.ts';
import { nameReader } from './names.ts';
import { numberReader } from './numbers.ts';

/** Every way to read what was typed. Each one says what it finds in the text, and none keeps the others from being asked. */
const READERS = [nameReader, numberReader, codeReader, domainReader];
export const LIMIT = 40;

/** The best hit of each subject, in order. */
export function ranked(hits: Hit[]): Hit[] {
  const best = new Map<string, Hit>();
  for (const hit of hits) {
    const other = best.get(hit.key);
    if (
      !other ||
      hit.fit < other.fit ||
      (hit.fit === other.fit &&
        (hit.weight > other.weight || (hit.weight === other.weight && hit.evidence && !other.evidence)))
    )
      best.set(hit.key, hit);
  }
  /* A brand that only stands for an airport gives way to the airport. */
  const run = new Set(
    [...best.values()].map(({ subject }) => ('airport' in subject ? subject.airport.brand : undefined)),
  );
  return [...best.values()]
    .filter(({ subject }) => !('brand' in subject && run.has(subject.brand.id)))
    .sort((a, b) => a.fit - b.fit || b.weight - a.weight)
    .slice(0, LIMIT);
}

/** Prepares the directory once, and then answers as fast as it is typed. */
export function createSearch(directory: Directory): (text: string) => Hit[] {
  const readers = READERS.map((reader) => reader(directory));
  return (text) => ranked(readers.flatMap((read) => read(text)));
}
