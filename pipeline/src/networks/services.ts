import type { Row } from './snapshot.ts';

const size = ({ first, last }: Row) => last - first;

/**
 * Cuts networks that lie inside one another into ranges that do not overlap. The narrowest network has each address,
 * because a service that rents from a cloud is listed inside the ranges of that cloud.
 */
export function narrowest(networks: Row[]): Row[] {
  const sorted = [...networks].sort(
    (a, b) =>
      a.family - b.family ||
      (a.first < b.first ? -1 : a.first > b.first ? 1 : 0) ||
      (size(a) > size(b) ? -1 : size(a) < size(b) ? 1 : 0),
  );
  const rows: Row[] = [];
  const around: Row[] = [];
  let next = 0n;
  const close = (network: Row) => {
    if (next <= network.last) rows.push({ ...network, first: next });
    next = network.last + 1n;
  };
  for (const network of sorted) {
    while (around.length && (around.at(-1)!.family !== network.family || around.at(-1)!.last < network.first))
      close(around.pop()!);
    const outer = around.at(-1);
    if (outer && next < network.first) rows.push({ ...outer, first: next, last: network.first - 1n });
    next = network.first;
    around.push(network);
  }
  while (around.length) close(around.pop()!);
  return rows;
}
