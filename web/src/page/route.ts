import { useSyncExternalStore } from 'react';

/** Where the reader is. Each part narrows the one before, and any of them can stand alone. */
export interface Route {
  place?: string;
  area?: string;
  access?: string;
  kind?: string;
  type?: string;
  id?: string;
  /** The IATA code of an airport. */
  airport?: string;
  model?: string;
  airframe?: string;
  connection?: string;
  leg?: string;
  flight?: string;
  transit?: string;
  stop?: string;
  pattern?: string;
  at?: string;
  layer?: string;
  sort?: string;
  exit?: string;
  rail?: string;
  operator?: string;
  hub?: string;
  train?: string;
  line?: string;
  lines?: string;
  from?: string;
  to?: string;
  tier?: string;
  run?: string;
  facility?: string;

  day?: string;
  /** The ID of a city. */
  city?: string;
  /** The ID of a station. */
  station?: string;
  /** A hotel of the open brand. */
  hotel?: string;
  /** A store of the open brand in the open place. */
  store?: string;
  /** The ID of a university or a hospital of the open place. */
  university?: string;
  hospital?: string;
  ip?: string;
  /** The digits of a phone number with its calling code. */
  number?: string;
  /** The SWIFT code of an institution. */
  bic?: string;
  /** The files of the directory, or the contact cards among them. It stands alone. */
  data?: string;
  /** The text of a search. It stands alone. */
  q?: string;
}
const PARTS = [
  'place',
  'area',
  'access',
  'kind',
  'type',
  'id',
  'airport',
  'model',
  'airframe',
  'connection',
  'leg',
  'flight',
  'transit',
  'stop',
  'pattern',
  'at',
  'layer',
  'sort',
  'exit',
  'rail',
  'operator',
  'hub',
  'train',
  'line',
  'lines',
  'from',
  'to',
  'tier',
  'run',
  'facility',

  'day',
  'city',
  'station',
  'hotel',
  'store',
  'university',
  'hospital',
  'ip',
  'number',
  'bic',
  'data',
  'q',
] as const;

/** What an entry of the history knows about the ones around it. */
interface Mark {
  /** The entry before holds the results that led here. */
  found?: true;
  /** A search that began over another page, which is the entry before. */
  over?: true;
  /** The result that was opened. */
  at?: string;
}

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
addEventListener('popstate', notify);
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const hrefOf = (route: Route) => {
  const query = new URLSearchParams(PARTS.flatMap((part) => (route[part] ? [[part, route[part]]] : [])));
  return `${location.pathname}${query.size ? `?${query}` : ''}`;
};
export function routeNow(): Route {
  const values = new URLSearchParams(location.search);
  return Object.fromEntries(PARTS.flatMap((part) => (values.get(part) ? [[part, values.get(part)!]] : [])));
}
export const markNow = () => (history.state ?? {}) as Mark;

export function push(route: Route, mark: Mark = {}) {
  if (hrefOf(route) === `${location.pathname}${location.search}`) return;
  history.pushState(mark, '', hrefOf(route));
  notify();
}
export function replace(route: Route, mark: Mark = {}) {
  history.replaceState(mark, '', hrefOf(route));
  notify();
}

export function useRoute(): Route {
  useSyncExternalStore(subscribe, () => location.search);
  return routeNow();
}
