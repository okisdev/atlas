import { useCallback, useSyncExternalStore } from 'react';

/** Where the reader is. Each part narrows the one before, and any of them can stand alone. */
export interface Route {
  place?: string;
  kind?: string;
  type?: string;
  id?: string;
  /** The IATA code of an airport. */
  airport?: string;
  /** The files of the directory, or the contact cards among them. It stands alone. */
  data?: string;
}
const PARTS = ['place', 'kind', 'type', 'id', 'airport', 'data'] as const;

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

export function useRoute(): [Route, (route: Route) => void] {
  const query = useSyncExternalStore(subscribe, () => location.search);
  const values = new URLSearchParams(query);
  const go = useCallback((route: Route) => {
    if (hrefOf(route) === `${location.pathname}${location.search}`) return;
    history.pushState(null, '', hrefOf(route));
    notify();
  }, []);
  return [Object.fromEntries(PARTS.flatMap((part) => (values.get(part) ? [[part, values.get(part)!]] : []))), go];
}
