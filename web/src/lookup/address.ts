import type { LookupIndex } from 'atlas-pipeline/formats';

export type Family = keyof LookupIndex;
export interface Address {
  ip: string;
  family: Family;
  /** Fixed width hex, which the tables are sorted by. */
  key: string;
}

const octet = '(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const ipv4 = new RegExp(`^${octet}(\\.${octet}){3}$`);
const hex = (part: string, width: number, radix: number) =>
  Number.parseInt(part, radix).toString(16).padStart(width, '0');

/** The address in the form a URL gives it. */
export function readAddress(text: string): Address | undefined {
  if (ipv4.test(text))
    return {
      ip: text,
      family: 4,
      key: text
        .split('.')
        .map((part) => hex(part, 2, 10))
        .join(''),
    };
  if (!text.includes(':') || !/^[\da-f:.]+$/i.test(text)) return;
  const ip = URL.parse(`http://[${text}]`)?.hostname.slice(1, -1);
  if (!ip) return;
  const [head = '', tail = ''] = ip.split('::');
  const [leading, trailing] = [head, tail].map((part) => (part ? part.split(':') : []));
  const groups = [...leading, ...Array<string>(8 - leading.length - trailing.length).fill('0'), ...trailing];
  return { ip, family: 6, key: groups.map((group) => hex(group, 4, 16)).join('') };
}

export interface Span {
  family: Family;
  first: string;
  last: string;
}

/**
 * The addresses that an unfinished one leaves open. The last part counts as it stands, so `8.8` is `8.8.*` and not `8.80.*`,
 * and the span without it comes second, for a part that nobody has addresses in.
 */
export function readSpans(text: string): Span[] {
  const span = (family: Family, parts: string[]): Span => {
    const digits = family === 4 ? 8 : 32;
    const prefix = parts.map((part) => (family === 4 ? hex(part, 2, 10) : hex(part, 4, 16))).join('');
    return { family, first: prefix.padEnd(digits, '0'), last: prefix.padEnd(digits, 'f') };
  };
  const spans = (family: Family, separator: string, most: number, valid: (part: string) => boolean) => {
    const parts = text.split(separator);
    const open = parts.pop()!;
    if (!parts.length || parts.length > most || !parts.every(valid) || (open && !valid(open))) return [];
    return open ? [span(family, [...parts, open]), span(family, parts)] : [span(family, parts)];
  };
  if (text.includes('.')) return spans(4, '.', 3, (part) => /^\d{1,3}$/.test(part) && Number(part) < 256);
  return spans(6, ':', 7, (part) => /^[\da-f]{1,4}$/i.test(part));
}
