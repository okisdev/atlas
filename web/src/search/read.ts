import type { Institution } from 'atlas-pipeline/formats';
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

const INDEX = 'networks/lookup/index.json';
/** Reads the address tables. A new deployment names its files anew, so a missing one drops the index that led to it. */
export const readTable: ReadTable = (name) =>
  readFile<never>(`networks/lookup/${name}.json`).catch((error) => {
    kept.delete(INDEX);
    throw error;
  });

export interface Entry extends Institution {
  bic: string;
}
export const institutionsAt = (place: string) =>
  readFile<{ bics: Entry[] }>(`catalog/bics/${place}.json`).then(({ bics }) => bics);
