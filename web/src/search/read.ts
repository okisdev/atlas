import type {
  AirportGuide,
  AircraftCatalog,
  FlightCatalog,
  Hotel,
  Institution,
  Organization,
  OrganizationKind,
  OrganizationNames,
  Station,
  StationNames,
  Store,
} from 'atlas-pipeline/formats';
import type { ReadTable } from '../lookup/tables.ts';

const kept = new Map<string, Promise<unknown>>();

/** Reads a published file once. A failure is not kept, so the next try asks again. */
function readFile<T>(path: string): Promise<T> {
  const known = kept.get(path) as Promise<T> | undefined;
  if (known) return known;
  const file = fetch(`/latest/${path}`, { signal: AbortSignal.timeout(10_000) }).then((response): Promise<T> =>
    response.ok ? response.json() : Promise.reject(new Error(`${path}: HTTP ${response.status}`)),
  );
  kept.set(path, file);
  file.catch(() => kept.delete(path));
  return file;
}

/**
 * Reads the tables of a folder. A new deployment cuts its chunks anew, so one that is missing or was cut for another index
 * drops the index that led to it.
 */
const tableReader = (folder: string): ReadTable => {
  const pathOf = (name: string) => `${folder}/${name}.json`;
  const index = pathOf('index');
  return async <T>(name: string) => {
    if (name === 'index') return readFile<T>(index);
    try {
      const [{ version }, chunk] = await Promise.all([
        readFile<{ version: string }>(index),
        readFile<T & { version: string }>(pathOf(name)),
      ]);
      if (chunk.version !== version) throw new Error(`${pathOf(name)}: not of version ${version}`);
      return chunk;
    } catch (error) {
      kept.delete(index);
      kept.delete(pathOf(name));
      throw error;
    }
  };
};
export const readTable = tableReader('networks/lookup');
export const readPlaces = tableReader('networks/places');
export const readNumberTable = tableReader('numbers');

export const readGuide = () => readFile<AirportGuide>('catalog/airport-guide.json');
export const readAircraft = () => readFile<AircraftCatalog>('catalog/aircraft-types.json');
export const readFlights = () => readFile<FlightCatalog>('catalog/flights.json');

export const hotelsUnder = (brand: string) =>
  readFile<{ hotels: Hotel[] }>(`catalog/hotels/${brand}.json`).then(({ hotels }) => hotels);

export const storesUnder = (brand: string, place: string) =>
  readFile<{ stores: Store[] }>(`catalog/stores/${brand}/${place}.json`).then(({ stores }) => stores);

export const organizationsAt = (kind: OrganizationKind, place: string) =>
  readFile<Record<string, Organization[]>>(`catalog/${kind}/${place}.json`).then((file) => file[kind]);
export const organizationNames = (kind: OrganizationKind) =>
  readFile<Record<string, OrganizationNames[]>>(`catalog/${kind}/names.json`).then((file) => file[kind]);

export const stationsAt = (place: string) =>
  readFile<{ stations: Station[] }>(`catalog/stations/${place}.json`).then(({ stations }) => stations);
export const stationNames = (shard: string) =>
  readFile<{ stations: StationNames[] }>(`catalog/stations/names/${shard}.json`).then(({ stations }) => stations);

export interface Entry extends Institution {
  bic: string;
}
export const institutionsAt = (place: string) =>
  readFile<{ bics: Entry[] }>(`catalog/bics/${place}.json`).then(({ bics }) => bics);
