import type { Store } from './formats.ts';

/** One line of the pinned table: the stores of a brand in a territory. */
export interface StoreLine {
  brand: string;
  region: string;
  stores: Store[];
}
/** The stores of each brand, by territory. */
export type Stores = Map<string, Map<string, Store[]>>;

export function readStores(table: string, brands: { id: string }[], isTerritory: (region: string) => boolean): Stores {
  const known = new Set(brands.map(({ id }) => id));
  const stores: Stores = new Map();
  for (const line of table.split('\n')) {
    if (!line) continue;
    const { brand, region, stores: listed }: StoreLine = JSON.parse(line);
    if (!known.has(brand)) throw new Error(`stores: no brand is called ${brand}`);
    if (!isTerritory(region)) throw new Error(`stores ${brand}: ${region} is not a territory`);
    if (new Set(listed.map(({ id }) => id)).size !== listed.length)
      throw new Error(`stores ${brand} ${region}: an ID stands twice`);
    if (!stores.has(brand)) stores.set(brand, new Map());
    stores.get(brand)!.set(region, listed);
  }
  return stores;
}

export const storeFiles = (stores: Stores) =>
  new Map(
    [...stores].flatMap(([brand, places]) =>
      [...places].map(([region, listed]): [string, string] => [
        `catalog/stores/${brand}/${region}.json`,
        JSON.stringify({ stores: listed }),
      ]),
    ),
  );
