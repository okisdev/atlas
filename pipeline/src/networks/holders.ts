import type { NetworkKind } from '../formats.ts';

export const kinds: NetworkKind[] = ['isp', 'hosting', 'business', 'education', 'government'];
export interface AsHolder {
  name: string;
  kind?: NetworkKind;
}

/** Reads the pinned table of AS numbers: a number, a kind that may be empty, and a name up to the end of the line. */
export function readHolders(text: string) {
  const holders = new Map<string, AsHolder>();
  for (const line of text.split('\n')) {
    if (!line) continue;
    const [asn, kind, ...name] = line.split(',');
    if (!/^\d+$/.test(asn) || (kind && !kinds.includes(kind as NetworkKind))) throw new Error(`Not an AS: ${line}`);
    holders.set(asn, { name: name.join(','), ...(kind ? { kind: kind as NetworkKind } : {}) });
  }
  return holders;
}

const street = /^(no|nr)\.?\s?\d|^\d+[\s,]|\b(street|avenue|road|building|floor)\b/i;

/** The better of two names for one AS. The first source sometimes has only the street of the company, or nothing. */
export function nameOf(first: string, second: string | undefined) {
  const name = first.replace(/^AS\d+ - /, '').trim();
  return second && (!name || (street.test(name) && !street.test(second))) ? second : name;
}
