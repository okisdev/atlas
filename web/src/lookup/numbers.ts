import type { NumberCarrier, NumberChunk, NumberIndex, NumberPlace } from 'atlas-pipeline/formats';
import type { ReadTable } from './tables.ts';

/** Where a number was given out and to whom. */
export interface Origin {
  region?: string;
  place?: NumberPlace;
  carrier?: NumberCarrier;
}

/** Reads the digits of a number that starts with its calling code. An unfinished one gives what all that start like it share. */
export async function originOf(digits: string, read: ReadTable): Promise<Origin> {
  const index = await read<NumberIndex>('index');
  if (!index) throw new Error('The number tables are not available');
  const file = index.files.find((start) => digits.startsWith(start));
  const chunk = file && (await read<NumberChunk>(file));
  if (!chunk) return {};
  for (let length = digits.length; length >= file.length; length--) {
    const found = chunk.prefixes[digits.slice(0, length)];
    if (!found) continue;
    const [place, carrier] = found;
    const region = (chunk.places[place ?? -1] ?? chunk.carriers[carrier ?? -1])?.region;
    return {
      ...(region ? { region } : {}),
      ...(place === null ? {} : { place: chunk.places[place] }),
      ...(carrier === null ? {} : { carrier: chunk.carriers[carrier] }),
    };
  }
  return {};
}

/** The longest number there is, with its calling code. */
const LONGEST = 15;
/** A mobile number of mainland China, which people there write without the calling code. */
const mainland = /^1[3-9]\d{5,9}$/;

/**
 * The full numbers that a text can stand for, the likeliest first. Without a sign for abroad, a text is one only when it is
 * a mobile number of mainland China or long enough to hold a calling code.
 */
export function readNumbers(text: string): string[] {
  if (!/^\s*\+?[\d\s().-]+$/.test(text)) return [];
  const digits = text.replace(/\D/g, '');
  const abroad = /^\s*(\+|00)/.test(text);
  const full = abroad ? digits.replace(/^00/, '') : digits;
  if (full.length > LONGEST) return [];
  if (abroad) return full.length > 2 ? [full] : [];
  return [...(mainland.test(full) ? [`86${full}`] : []), ...(full.length > 10 && !full.startsWith('0') ? [full] : [])];
}
