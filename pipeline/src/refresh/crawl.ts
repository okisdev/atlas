import { download } from '../download.ts';

/** A place as a crawl of All the Places has it. */
export interface Properties {
  [name: string]: string | undefined;
}
export interface Feature {
  properties: Properties;
  geometry: { coordinates: [number, number] } | null;
}

const runs = 'https://data.alltheplaces.xyz/runs/history.json';
const output = 'https://alltheplaces-data.openaddresses.io/runs/';
export const fileOf = (run: string, spider: string) => `${output}${run}/output/${spider}.geojson`;
export const statisticsOf = (run: string) => `${output}${run}/stats/_results.json`;

/** The crawls, the newest first. */
export async function recentRuns() {
  const history: { run_id: string }[] = JSON.parse(String(await download(runs)));
  return history.map(({ run_id }) => run_id).toSorted((a, b) => b.localeCompare(a));
}

export const round = (degrees: number) => Math.round(degrees * 1e4) / 1e4;

/** Some sites file these territories under China and the United States. Their phone numbers and postal codes tell. */
export function regionOf({ 'addr:country': country, 'addr:postcode': postcode = '', phone = '' }: Properties) {
  const own = {
    CN: { '+852': 'hk', '+853': 'mo', '+886': 'tw' }[phone.slice(0, 4)],
    US: { '006': 'pr', '007': 'pr', '008': 'vi', '009': 'pr' }[postcode.slice(0, 3)],
  }[country ?? ''];
  return own ?? country?.toLowerCase();
}
