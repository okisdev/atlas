import { kilometers } from '../distance.ts';
import type { Airport, Flight, FlightSnapshot } from '../formats.ts';

const day = 86_400_000;
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
const formatters = new Map<string, Intl.DateTimeFormat>();

/** The offsets on both sides of a clock change may yield two instants, or none. */
function instant(local: number, timeZone: string) {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    formatters.set(timeZone, formatter);
  }
  const asLocal = (utc: number) => {
    const fields = Object.fromEntries(formatter.formatToParts(utc).map(({ type, value }) => [type, Number(value)]));
    return Date.UTC(fields.year, fields.month - 1, fields.day, fields.hour, fields.minute);
  };
  const offsets = new Set([local - day, local + day].map((t) => asLocal(t) - t));
  const matches = [...offsets].map((offset) => local - offset).filter((t) => asLocal(t) === local);
  if (matches.length === 1) return matches[0];
}

export function minutesOf(row: Flight, origin: string, destination: string) {
  if (!row.departure || !row.arrival || row.arrivalDayOffset === undefined || row.start !== row.end) return;
  const start = instant(Date.parse(row.start + 'T' + row.departure + 'Z'), origin);
  const end = instant(Date.parse(row.start + 'T' + row.arrival + 'Z') + row.arrivalDayOffset * day, destination);
  if (start !== undefined && end !== undefined && end > start) return (end - start) / 60_000;
}

type Timetable = Extract<FlightSnapshot, { dateBasis: 'departure' }>;
export type Planned = Flight & { source: Timetable['source']; sample: boolean };
export type Departure = Planned & { evidence: Timetable['source'][]; minutes?: number; ambiguous?: true };
export const flightKey = (number: string) => number.replace(/^([A-Z0-9]{2})0+(?=\d)/, '$1');

function joinRows(rows: Planned[]): Departure[] {
  const [first, ...others] = rows;
  const evidence = rows.map((r) => r.source);
  const clocks = first.departure && first.arrival;
  const uncertain = () => rows.map((r) => ({ ...r, evidence: [r.source], ambiguous: true as const }));
  if (new Set(evidence).size !== rows.length) return uncertain();
  const joined: Departure = { ...first, evidence };
  for (const row of others) {
    if (!clocks || first.departure !== row.departure || first.arrival !== row.arrival) return uncertain();
    for (const field of [
      'arrivalDayOffset',
      'departureTerminal',
      'arrivalTerminal',
      'aircraftType',
      'itinerary',
    ] as const) {
      const value = row[field];
      if (value === undefined) continue;
      if (joined[field] !== undefined && JSON.stringify(joined[field]) !== JSON.stringify(value)) return uncertain();
      Object.assign(joined, { [field]: value });
    }
    joined.sample ||= row.sample;
    if (row.shares) joined.shares = [...new Set([...(joined.shares ?? []), ...row.shares])];
  }
  return [joined];
}

export function scheduleOf(rows: Planned[], airports: Pick<Airport, 'iata' | 'timezone'>[], wanted?: string) {
  const zones = new Map(airports.map((a) => [a.iata, a.timezone]));
  const dates: Planned[] = [];
  for (const row of rows) {
    const { days, ...service } = row;
    const end = Date.parse(row.end);
    if (end - Date.parse(row.start) > 366 * day) throw new Error('Timetable interval exceeds one year');
    for (let t = Date.parse(row.start); t <= end; t += day) {
      if (days && !days.includes(String(new Date(t).getUTCDay() || 7))) continue;
      dates.push({ ...service, start: iso(t), end: iso(t) });
    }
  }
  const key = (r: Flight) => [r.start, r.id, r.region, r.from, r.to, flightKey(r.number)].join(' ');
  const departures: Departure[] = [];
  for (const group of Map.groupBy(dates, key).values()) {
    if (wanted && !group.some((r) => flightKey(r.number) === wanted || r.shares?.some((n) => flightKey(n) === wanted)))
      continue;
    for (const r of joinRows(group)) {
      const from = zones.get(r.from),
        to = zones.get(r.to);
      if (from && to) r.minutes = minutesOf(r, from, to);
      departures.push(r);
    }
  }
  return departures.sort(
    (a, b) => a.start.localeCompare(b.start) || (a.departure ?? '').localeCompare(b.departure ?? ''),
  );
}

export function monday(date: string) {
  const t = Date.parse(date);
  return iso(t - ((new Date(t).getUTCDay() + 6) % 7) * day);
}

export function flightDays(feeds: FlightSnapshot[], airports: Airport[]) {
  const planned: Planned[] = [];
  for (const f of feeds)
    if (f.dateBasis === 'departure')
      for (const r of f.flights) planned.push({ ...r, source: f.source, sample: f.coverage === 'sample' });
  const departures = scheduleOf(planned, airports);
  const points = new Map(airports.map((a) => [a.iata, a.position]));
  const weeks = Array.from(
    Map.groupBy(departures, (r) => [monday(r.start), r.id, r.region, r.from, r.to].join(' ')),
    ([key, group]) => {
      const [start, id, region, from, to] = key.split(' ');
      const certain = group.filter((r) => !r.ambiguous);
      return {
        start,
        id,
        region,
        from,
        to,
        km: Math.round(kilometers(points.get(from)!, points.get(to)!)),
        count: certain.length,
        unresolved: group.length - certain.length,
        aircraft: [...new Set(certain.flatMap((r) => (r.aircraftType ? [r.aircraftType] : [])))].sort(),
      };
    },
  );
  return { departures, weeks };
}
