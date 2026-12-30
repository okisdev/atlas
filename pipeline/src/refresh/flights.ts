import { existsSync, readFileSync, renameSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { isDate, validation } from '../directory/validation.ts';
import { download } from '../download.ts';
import type { Flight, FlightFeed, Subjects } from '../formats.ts';
import { loadSource } from '../load.ts';
import { data } from '../paths.ts';
import { checkFeed, clock, flightNumber } from '../subjects/flights.ts';
import { refreshUS } from './bts.ts';
import { readTable } from './airports.ts';

const hongKong = 'https://www.hongkongairport.com/flightinfo-rest/rest/flights/past';
const taiwan = 'https://www.caa.gov.tw/FileAtt.ashx?lang=1&id=16679';
const taoyuan = 'https://odp.taoyuan-airport.com/dataset/2025092301?format=csv';
const weekly = 'https://odp.taoyuan-airport.com/dataset/2022110903?format=csv';

type Carriers = Pick<Subjects, 'airlines' | 'airports'>;
type Schedule = Extract<FlightFeed, { flights: Flight[] }>;
const day = 86_400_000;
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
const weekday = (date: string) => String(new Date(date).getUTCDay() || 7);
const sorted = (days: string) => [...new Set(days)].sort().join('');
const numberOf = (s: string) => (typeof s === 'string' ? s.replace(/\s/g, '').toUpperCase() : '');
const sharesOf = (number: string, values: string[]) =>
  [...new Set(values.map(numberOf).filter((n) => n !== number && flightNumber.test(n)))].sort();
const validWeek = (days: string) => /^[01][02][03][04][05][06][07]$/.test(days) && days !== '0000000';

function table(csv: string, columns: string[]) {
  const text = csv.trim();
  const rows = readTable(text);
  if (!rows.length || rows.length !== text.split('\n').length - 1 || columns.some((key) => !(key in rows[0])))
    throw new Error('Missing columns or incomplete timetable');
  return rows;
}

function index({ airlines, airports }: Carriers) {
  const airportsByCode = new Set(airports.map((r) => r.iata));
  const iata = Map.groupBy(
    airlines.filter((a) => !a.cargo).flatMap((a) => a.iata.map((code) => ({ code, a }))),
    (r) => r.code,
  );
  const icao = new Map(airlines.flatMap((a) => a.icao.map((code) => [code, a] as const)));
  return (number: string, path: string[], at: number, operator?: string) => {
    const from = path[at],
      to = path[at + 1];
    const code = number.slice(0, 2);
    const options = iata.get(code);
    const entry = operator ? icao.get(operator) : options?.length === 1 ? options[0].a : undefined;
    if (
      !entry ||
      entry.cargo ||
      !flightNumber.test(number) ||
      !entry.iata.includes(code) ||
      !airportsByCode.has(from) ||
      !airportsByCode.has(to) ||
      from === to
    )
      return;
    const through =
      path.length > 2 && new Set(path).size === path.length && path.every((code) => airportsByCode.has(code));
    return { id: entry.id, region: entry.region, from, to, number, ...(through ? { itinerary: path } : {}) };
  };
}

function schedule(source: Schedule['source'], flights: Flight[]): Schedule {
  const unique = [...new Map(flights.map((f) => [JSON.stringify(f), f])).values()].sort(
    (a, b) =>
      a.id.localeCompare(b.id, 'en') ||
      a.from.localeCompare(b.from, 'en') ||
      a.to.localeCompare(b.to, 'en') ||
      a.number.localeCompare(b.number, 'en') ||
      a.start.localeCompare(b.start, 'en'),
  );
  if (!unique.length) throw new Error(`${source}: no matching flights`);
  return {
    source,
    start: unique.map((f) => f.start).sort()[0],
    end: unique
      .map((f) => f.end)
      .sort()
      .at(-1)!,
    flights: unique,
  };
}

interface Movement {
  status: string;
  origin?: string[];
  destination?: string[];
  time: string;
  flight: { airline: string; no: string }[];
}
interface Board {
  date: string;
  arrival: boolean;
  cargo: boolean;
  list: Movement[];
}

export function observations(subjects: Carriers, boards: Board[]) {
  const match = index(subjects);
  const records = new Map<string, Flight>();
  const dates = boards.map((r) => r.date).sort();
  if (Date.parse(dates.at(-1)!) - Date.parse(dates[0]) >= 7 * day)
    throw new Error('Observations must fit in one week.');
  for (const { date, list, arrival, cargo } of boards) {
    if (cargo || !isDate(date)) continue;
    for (const row of list) {
      if (
        !row ||
        typeof row.status !== 'string' ||
        !clock.test(row.time) ||
        !(arrival ? row.status.startsWith('At gate ') : row.status.startsWith('Dep '))
      )
        continue;
      const ports = arrival ? row.origin : row.destination;
      if (!Array.isArray(ports) || !ports.length || !Array.isArray(row.flight)) continue;
      const [first, ...others] = row.flight;
      if (!first?.airline) continue;
      const path = arrival ? [...ports, 'HKG'] : ['HKG', ...ports];
      const leg = match(numberOf(first.no), path, arrival ? path.length - 2 : 0, first.airline);
      if (!leg) continue;
      const shares = sharesOf(
        leg.number,
        others.map((f) => f?.no),
      );
      const entry = {
        ...leg,
        ...(shares.length ? { shares } : {}),
        ...(arrival ? { arrival: row.time } : { departure: row.time }),
      };
      const key = JSON.stringify(entry);
      const previous = records.get(key);
      if (!previous) records.set(key, { ...entry, start: date, end: date });
      else if (previous.start !== date) {
        previous.days = sorted((previous.days ?? weekday(previous.start)) + weekday(date));
        if (previous.start > date) previous.start = date;
        if (previous.end < date) previous.end = date;
      }
    }
  }
  return schedule('hk', [...records.values()]);
}

function time(s: string) {
  const value = s
    ?.split('T')
    .at(-1)
    ?.replace(/^(\d{1,2})(\d\d)$/, (_, h, m) => h.padStart(2, '0') + ':' + m)
    .replace(/^(\d\d:\d\d):\d\d$/, '$1');
  return value && clock.test(value) ? value : undefined;
}
export function timetable(subjects: Carriers, source: 'tw' | 'tpe', csv: string) {
  const match = index(subjects);
  const taiwanAirports = new Set(subjects.airports.filter((a) => a.region === 'tw').map((a) => a.iata));
  const flights: Flight[] = [];
  const rows = table(
    csv,
    source === 'tpe'
      ? ['飛行日期', '航空公司', '航班號', '出發地', '表訂起飛時間', '目的地', '表定抵達時間']
      : [
          'Airline',
          'FlightNumber',
          'CodeShareInfo',
          'DepartureAirport',
          'ArrivalAirport',
          'DepartureDateTime',
          'ArrivalDateTime',
          'ScheduleStartDate',
          'ScheduleEndDate',
          'WeekDay',
        ],
  );
  for (const r of rows) {
    if (source === 'tpe') {
      if (!r.航空公司 || ![r.出發地, r.目的地].some((a) => taiwanAirports.has(a))) continue;
      const leg = match(numberOf(r.航班號), [r.出發地, r.目的地], 0);
      const departure = time(r.表訂起飛時間),
        arrival = time(r.表定抵達時間);
      if (!leg || leg.number.slice(0, 2) !== r.航空公司 || !isDate(r.飛行日期) || !departure || !arrival) continue;
      flights.push({
        ...leg,
        start: r.飛行日期,
        end: r.飛行日期,
        departure,
        arrival,
      });
    } else {
      const number = numberOf(r.FlightNumber);
      if (number.slice(0, 2) !== r.Airline) continue;
      const start = r.ScheduleStartDate.replaceAll('/', '-'),
        end = r.ScheduleEndDate.replaceAll('/', '-');
      if (!isDate(start) || !isDate(end) || start > end || !validWeek(r.WeekDay)) continue;
      const shares = sharesOf(number, r.CodeShareInfo.split(';'));
      const stops = [1, 2, 3, 4, 5].filter((n) => r['TransitAirport_' + n]);
      const path = [r.DepartureAirport, ...stops.map((n) => r['TransitAirport_' + n]), r.ArrivalAirport];
      for (let i = 0; i < path.length - 1; i++) {
        const leg = match(number, path, i);
        const departure = time(i ? r['TransitAirportDeparture_' + stops[i - 1]] : r.DepartureDateTime);
        const arrival = time(i < stops.length ? r['TransitAirportArrival_' + stops[i]] : r.ArrivalDateTime);
        if (!leg || !departure || !arrival) continue;
        flights.push({
          ...leg,
          start,
          end,
          ...(start !== end ? { days: sorted(r.WeekDay.replaceAll('0', '')) } : {}),
          ...(shares.length ? { shares } : {}),
          departure,
          arrival,
        });
      }
    }
  }
  return schedule(source, flights);
}

/** The weekly file omits the origin and calls both time columns 預定時間. */
export function withWeekdays(dated: Schedule, csv: string) {
  const rows = table(csv.replace('預定時間', 'departure'), [
    '航空公司代碼',
    '班次',
    '航班目的地',
    'departure',
    '預定時間',
    '有效起始日期',
    '有效終止日期',
    '起飛或抵達的星期',
  ]);
  const key = (number: string, to: string, departure?: string, arrival?: string) =>
    [number, to, departure, arrival].join(' ');
  const byFlight = Map.groupBy(rows, (r) =>
    key(numberOf(r.航空公司代碼 + r.班次), r.航班目的地, time(r.departure), time(r.預定時間)),
  );
  const flights = dated.flights.map((f) => {
    if (f.from !== 'TPE' && f.to !== 'TPE') return f;
    const day = weekday(f.start);
    const matches = byFlight
      .get(key(f.number, f.to, f.departure, f.arrival))
      ?.filter(
        (r) =>
          isDate(r.有效起始日期) &&
          isDate(r.有效終止日期) &&
          validWeek(r.起飛或抵達的星期) &&
          r.有效起始日期 <= f.start &&
          r.有效終止日期 >= f.start &&
          r.起飛或抵達的星期.includes(day),
      );
    if (matches?.length !== 1) return f;
    const [{ 有效起始日期: start, 有效終止日期: end, 起飛或抵達的星期: days }] = matches;
    return start === end ? f : { ...f, start, end, days: sorted(days.replaceAll('0', '')) };
  });
  return schedule('tpe', flights);
}

async function lastWeek(subjects: Carriers) {
  const today = Date.parse(iso(Date.now() + 8 * 3_600_000));
  const boards: Board[] = [];
  for (let back = 7; back > 0; back--) {
    const date = iso(today - back * day);
    const pair = await Promise.all(
      [false, true].map(async (arrival) => {
        const response: Board[] = JSON.parse(
          String(await download(`${hongKong}?date=${date}&arrival=${arrival}&lang=en&cargo=false`, 15000)),
        );
        const board = response.find((item) => item.date === date && item.arrival === arrival && !item.cargo);
        if (!board || board.list.length < 100) throw new Error(`Incomplete HKG board on ${date}`);
        return board;
      }),
    );
    boards.push(...pair);
  }
  return observations(subjects, boards);
}

export function saveSchedule(
  subjects: Carriers,
  feed: FlightFeed,
  folder = join(data, 'generated/flights'),
  accept = false,
) {
  const checks = validation();
  checkFeed(feed, feed.source, subjects, checks);
  checks.finish();
  const file = join(folder, feed.source + '.json');
  const previous: FlightFeed | undefined = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined;
  if (previous) {
    const older = feed.end < previous.end;
    const fewer = feed.flights.length < previous.flights.length * 0.8;
    const weeks = (input: FlightFeed) => input.flights.filter((f) => 'days' in f).length;
    const lostWeeks = feed.source === 'tpe' && weeks(feed) < weeks(previous) * 0.8;
    if (older && (feed.source === 'hk' || feed.source === 'us')) throw new Error(`${feed.source}: older observations`);
    if (!accept && (older || fewer || lostWeeks))
      throw new Error(
        `${feed.source}: older or incomplete schedule. Verify the dates and totals before using --accept.`,
      );
  }
  const temporary = file + '.' + process.pid + '.tmp';
  try {
    const { source, start, end, flights } = feed;
    const rows = flights.map((row) => JSON.stringify(row)).join(',\n    ');
    writeFileSync(
      temporary,
      `{
  "source": "${source}",
  "start": "${start}",
  "end": "${end}",
  "flights": [
    ${rows}
  ]
}
`,
    );
    renameSync(temporary, file);
  } finally {
    rmSync(temporary, { force: true });
  }
}

if (import.meta.main) {
  const { subjects } = loadSource(data);
  const accept = process.argv.includes('--accept');
  const sources = process.argv.slice(2).filter((arg) => arg !== '--accept');
  if (accept && sources.length !== 1) throw new Error('Name one verified source with --accept.');
  const jobs = {
    us: () => refreshUS(subjects),
    hk: () => lastWeek(subjects),
    tw: async () => timetable(subjects, 'tw', String(await download(taiwan))),
    tpe: async () => {
      const [dated, week] = await Promise.all([download(taoyuan), download(weekly)]);
      return withWeekdays(timetable(subjects, 'tpe', String(dated)), String(week));
    },
  };
  const chosen = sources.length ? sources : Object.keys(jobs);
  for (const source of chosen) if (!Object.hasOwn(jobs, source)) throw new Error(`Unknown source ${source}`);
  const results = await Promise.allSettled(
    [...new Set(chosen)].map(async (source) => {
      const feed = await jobs[source as keyof typeof jobs]();
      saveSchedule(subjects, feed, undefined, accept);
      console.log(source, feed.start, feed.end, feed.flights.length);
    }),
  );
  for (const result of results)
    if (result.status === 'rejected') {
      console.error(result.reason);
      process.exitCode = 1;
    }
}
