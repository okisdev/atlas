import type { RailEdition, RailFeed, RailTrip } from './formats.ts';

type Calendar = Pick<RailFeed, 'trips' | 'days'>;
const minutesPerDay = 1440;

export function railDay(date: string, offset: number) {
  return new Date(Date.parse(date) + offset * 86_400_000).toISOString().slice(0, 10);
}

/** Midnight on the requested date is measured in minutes from the trip's origin day. */
export function* railRunsOn({ trips, days }: Calendar, date: string) {
  const origins = [date];
  for (const trip of trips) {
    const last = trip.stops.at(-1);
    if (!last) continue;
    for (let i = 0; i * minutesPerDay <= last[1]; i++) {
      const day = (origins[i] ??= railDay(date, -i));
      if (days[trip.service]?.includes(day)) yield { trip, day, midnight: i * minutesPerDay };
    }
  }
}

export function railBoards(feed: Calendar, codes: string[], date: string, to?: string[]) {
  const from = new Set(codes);
  const destinations = to && new Set(to);
  const rows: {
    trip: RailTrip;
    day: string;
    index: number;
    end?: number;
    arrival: number;
    departure: number;
    time: number;
  }[] = [];
  for (const { trip, day, midnight } of railRunsOn(feed, date)) {
    const { stops } = trip;
    for (const [index, [code, arrival, departure]] of stops.entries()) {
      if (!from.has(code)) continue;
      const arrivalOnly = index === stops.length - 1 || departure >= midnight + minutesPerDay;
      const time = (!destinations && arrivalOnly ? arrival : departure) - midnight;
      if (time < 0 || time >= minutesPerDay) continue;
      if (destinations) {
        const end = stops.findIndex(([next], i) => i > index && destinations.has(next));
        if (end !== -1) rows.push({ trip, day, index, end, arrival: stops[end][1], departure, time });
      } else {
        rows.push({ trip, day, index, arrival, departure, time });
      }
    }
  }
  return rows.sort((a, b) => a.time - b.time).map(({ time, ...row }) => row);
}

export function trainsOn(feed: Calendar, date: string, minute: number) {
  const trains: { trip: RailTrip; day: string; minute: number; index: number }[] = [];
  if (!(minute >= 0 && minute < minutesPerDay)) return trains;
  for (const { trip, day, midnight } of railRunsOn(feed, date)) {
    const time = midnight + minute;
    if (time < trip.stops[0][2] || time > trip.stops.at(-1)![1]) continue;
    const index = trip.stops.findLastIndex(([, arrival]) => arrival <= time);
    trains.push({ trip, day, minute: time, index });
  }
  return trains;
}

export function railShard(value: string) {
  let n = 0;
  for (const ch of value) n = (31 * n + ch.charCodeAt(0)) >>> 0;
  return String(n % 32);
}

export function railClock(minutes: number) {
  const day = Math.floor(minutes / 1440);
  return (
    String(Math.floor(minutes / 60) % 24).padStart(2, '0') +
    ':' +
    String(minutes % 60).padStart(2, '0') +
    (day ? ' +' + day : '')
  );
}

export function editionOn(editions: RailEdition[], day: string) {
  return editions.find((e) => e.from <= day && day <= e.until);
}
