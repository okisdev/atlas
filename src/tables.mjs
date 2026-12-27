import { mergeRanges, networkFile, toNetworks } from './networks.mjs';

function group(ranges, key) {
  const groups = new Map();
  for (const range of ranges) {
    const name = key(range);
    if (name === undefined) continue;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(range);
  }
  return groups;
}

/** The networks in use in each territory and announced by each carrier, as a file each. */
export function networkFiles(countries, networks, carriers, isTerritory) {
  const files = new Map();
  const owner = new Map(carriers.flatMap(({ id, asns }) => asns.map((asn) => [String(asn), id])));
  for (const [kind, groups] of [
    ['countries', group(countries, ({ value }) => (isTerritory(value.toLowerCase()) ? value.toLowerCase() : undefined))],
    ['carriers', group(networks, ({ value }) => owner.get(value))],
  ]) {
    for (const [id, ranges] of groups) files.set(`${kind}/${id}.txt`, networkFile(toNetworks(mergeRanges(ranges))));
  }
  return files;
}
