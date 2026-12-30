import type { Airport, FlightCatalog, FlightFeed, PageDirectory } from 'atlas-pipeline/formats';
import type { Route } from './route.ts';

type Service = Pick<FlightFeed, 'start' | 'end' | 'source'> & { sample: boolean } & FlightFeed['flights'][number];

export interface Connection {
  code: string;
  from: Airport;
  to: Airport;
  services: Service[];
}
const flightKey = (number: string) => number.replace(/^([A-Z0-9]{2})0+(?=\d)/, '$1');

export function networkOf(directory: PageDirectory, catalog: FlightCatalog, { airport, id, place, flight }: Route) {
  const airports = new Map(directory.airports.map((a) => [a.iata, a]));
  const airlines = directory.airlines.filter((a) => !a.cargo && a.id === id && (!place || a.region === place));
  const wanted = flight && flightKey(flight);
  const issuers = wanted ? directory.airlines.filter((a) => !a.cargo && a.iata.includes(wanted.slice(0, 2))) : [];
  const marketing = issuers.length === 1 && airlines.includes(issuers[0]);
  const hubs = new Set(airlines.flatMap((a) => a.hubs ?? []));
  const connections = new Map<string, Connection>();
  const latest = new Map<string, Service>();
  const served = new Set<Airport>();
  const carriers = new Set<string>();
  const sources = new Set<FlightFeed['source']>();
  let itinerary: string[] | undefined;
  for (const feed of catalog.feeds) {
    for (const row of feed.flights) {
      if (airport && row.from !== airport && row.to !== airport) continue;
      const own = airport || (row.id === id && (!place || row.region === place));
      if (wanted) {
        if (!('number' in row)) continue;
        const shared = (airport || marketing) && row.shares?.some((n) => flightKey(n) === wanted);
        if (!shared && (!own || flightKey(row.number) !== wanted)) continue;
        itinerary ??= row.itinerary;
      } else if (!own) continue;
      const origin = airports.get(row.from),
        dest = airports.get(row.to);
      if (!origin || !dest) continue;
      served.add(origin);
      served.add(dest);
      carriers.add(row.id);
      sources.add(feed.source);
      const reverse =
        !flight &&
        (airport
          ? dest.iata === airport
          : hubs.has(dest.iata) !== hubs.has(origin.iata)
            ? hubs.has(dest.iata)
            : dest.iata < origin.iata);
      const [from, to] = reverse ? [dest, origin] : [origin, dest];
      const code = from.iata + '-' + to.iata;
      const connection = connections.get(code) ?? { code, from, to, services: [] };
      const service = {
        sample: feed.coverage === 'sample',
        start: feed.start,
        end: feed.end,
        ...row,
        source: feed.source,
      };
      if ('days' in service && service.days) {
        const { start, end, ...details } = service;
        const key = JSON.stringify(details);
        const previous = latest.get(key);
        if (previous && Date.parse(start) - Date.parse(previous.end) === 86_400_000) {
          previous.end = end;
          continue;
        }
        latest.set(key, service);
      }
      connection.services.push(service);
      connections.set(code, connection);
    }
  }
  const pairs = [...connections.values()].sort(
    (a, b) => Number(hubs.has(b.from.iata)) - Number(hubs.has(a.from.iata)) || a.code.localeCompare(b.code, 'en'),
  );
  if (itinerary) {
    const order = new Map(itinerary.map((code, i) => [code, i]));
    pairs.sort((a, b) => (order.get(a.from.iata) ?? Infinity) - (order.get(b.from.iata) ?? Infinity));
  }
  return {
    pairs,
    legs: pairs.map(({ from, to }) => ({ from: from.iata, to: to.iata })),
    airlines: directory.brands.filter((b) => carriers.has(b.id)),
    cities: new Set([...served].map((a) => a.city.id ?? a.region + ' ' + a.city.name)).size,
    regions: new Set([...served].map((a) => a.region)).size,
    coverage: catalog.feeds
      .filter((f) => sources.has(f.source))
      .map(({ source, start, end, checked, sources, coverage }) => ({
        source,
        start,
        end,
        checked,
        sources,
        coverage,
      })),
  };
}

export type Network = ReturnType<typeof networkOf>;

export const connectionOf = (network: Network | undefined, code: string | undefined) =>
  network?.pairs.find((p) => p.code === code || p.to.iata + '-' + p.from.iata === code);
