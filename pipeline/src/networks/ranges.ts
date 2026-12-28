import { isIP } from 'node:net';

export type Family = 4 | 6;
export interface Range {
  family: Family;
  first: bigint;
  last: bigint;
}

const widths = { 4: 32n, 6: 128n };

/** The family and the value of an address, or undefined for any other text. */
export function parseAddress(text: string): { family: Family; value: bigint } | undefined {
  const family = isIP(text);
  if (family === 4)
    return { family, value: text.split('.').reduce((value, octet) => (value << 8n) | BigInt(octet), 0n) };
  if (family !== 6 || /[%.]/.test(text)) return undefined;
  const [head, tail] = text.split('::');
  const leading = head ? head.split(':') : [];
  const trailing = tail ? tail.split(':') : [];
  const groups = [...leading, ...Array(8 - leading.length - trailing.length).fill('0'), ...trailing];
  return { family, value: BigInt(`0x${groups.map((group) => group.padStart(4, '0')).join('')}`) };
}

export function formatAddress(family: Family, value: bigint) {
  if (family === 4) return [24n, 16n, 8n, 0n].map((shift) => (value >> shift) & 255n).join('.');
  const groups = value
    .toString(16)
    .padStart(32, '0')
    .match(/.{4}/g)!
    .map((group) => group.replace(/^0+(?=.)/, ''));
  return new URL(`http://[${groups.join(':')}]`).hostname.slice(1, -1);
}

/** Reads a CIDR as an inclusive range. Text that is not canonical, such as one with host bits, is undefined. */
export function parseNetwork(text: unknown): Range | undefined {
  const [address, length, ...extra] = String(text).split('/');
  const parsed = parseAddress(address);
  if (!parsed || extra.length || !/^(0|[1-9]\d{0,2})$/.test(length ?? '')) return undefined;
  const { family, value: first } = parsed;
  const hostBits = widths[family] - BigInt(length);
  if (hostBits < 0n || (first >> hostBits) << hostBits !== first || formatAddress(family, first) !== address)
    return undefined;
  return { family, first, last: first + (1n << hostBits) - 1n };
}

/** Sorts ranges, IPv4 first, and joins those that touch or overlap. */
export function mergeRanges(ranges: Range[]) {
  const merged: Range[] = [];
  const sorted = [...ranges].sort(
    (a, b) => a.family - b.family || (a.first < b.first ? -1 : a.first > b.first ? 1 : 0),
  );
  for (const { family, first, last } of sorted) {
    const previous = merged.at(-1);
    if (previous && previous.family === family && first <= previous.last + 1n) {
      if (last > previous.last) previous.last = last;
    } else merged.push({ family, first, last });
  }
  return merged;
}

/** What the merged `ranges` hold outside the merged `removed`. */
export function subtractRanges(ranges: Range[], removed: Range[]) {
  const left: Range[] = [];
  for (const { family, first, last } of ranges) {
    let start = first;
    for (const hole of removed) {
      if (hole.family !== family || hole.last < start || hole.first > last) continue;
      if (hole.first > start) left.push({ family, first: start, last: hole.first - 1n });
      start = hole.last + 1n;
    }
    if (start <= last) left.push({ family, first: start, last });
  }
  return left;
}

/** The fewest CIDRs that cover exactly the merged ranges. */
export function toNetworks(ranges: Range[]) {
  const networks: string[] = [];
  for (const { family, first, last } of ranges) {
    const width = widths[family];
    for (let start = first; start <= last;) {
      let hostBits = 0n;
      while (hostBits < width && !((start >> hostBits) & 1n) && start + (2n << hostBits) - 1n <= last) hostBits += 1n;
      networks.push(`${formatAddress(family, start)}/${width - hostBits}`);
      start += 1n << hostBits;
    }
  }
  return networks;
}

export const countAddresses = (ranges: Range[], family: Family) =>
  ranges.reduce((total, range) => (range.family === family ? total + range.last - range.first + 1n : total), 0n);

export const networkRule = (network: string) =>
  `${network.includes(':') ? 'IP-CIDR6' : 'IP-CIDR'},${network},no-resolve`;
export const networkFile = (networks: string[]) => networks.map((network) => `${network}\n`).join('');

export function rangesOf(networks: string[], where: string) {
  return mergeRanges(
    networks.map((network) => {
      const range = parseNetwork(network);
      if (!range) throw new Error(`${where}: ${network} is not a network`);
      return range;
    }),
  );
}
