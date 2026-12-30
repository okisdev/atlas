import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { isDate, isList, type Checks } from '../directory/validation.ts';
import type { FlightFeed, Subjects } from '../formats.ts';

export const flightNumber = /^(?=.?[A-Z])[A-Z\d]{2}\d{1,4}[A-Z]?$/;
export const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const legKeys = ['id', 'region', 'from', 'to'];
const flightKeys = [...legKeys, 'number', 'shares', 'start', 'end', 'days', 'departure', 'arrival', 'itinerary'];

export function checkFeed(
  feed: FlightFeed,
  source: string,
  { airlines, airports }: Pick<Subjects, 'airlines' | 'airports'>,
  checks: Checks,
) {
  const { keys, fail } = checks;
  const where = 'flights/' + source;
  if (!keys(feed, ['source', 'start', 'end', 'flights'], where)) return;
  if (!['hk', 'tw', 'tpe', 'us'].includes(source) || feed.source !== source) fail(`${where}: invalid source`);
  if (!isDate(feed.start) || !isDate(feed.end) || feed.start > feed.end) fail(`${where}: invalid coverage`);
  if (!Array.isArray(feed.flights) || !feed.flights.length) return fail(`${where}: no flights`);
  const holders = new Map(airlines.map((r) => [r.id + ' ' + r.region, r]));
  const known = new Set(airports.map((r) => r.iata));
  const seen = new Set<string>();
  for (const [i, item] of feed.flights.entries()) {
    const row = where + ' ' + (i + 1);
    if (!keys(item, source === 'us' ? [...legKeys, 'count'] : flightKeys, row)) continue;
    const { from, to, id, region } = item;
    const airline = holders.get(id + ' ' + region);
    if (!airline || airline.cargo) fail(`${row}: unknown passenger airline ${id} ${region}`);
    if (!known.has(from) || !known.has(to) || from === to) fail(`${row}: invalid leg ${from} to ${to}`);
    const key = source === 'us' ? [id, region, from, to].join(' ') : JSON.stringify(item, Object.keys(item).sort());
    if (seen.has(key)) fail(`${row}: duplicate flight`);
    seen.add(key);
    if (source === 'us') {
      if (!('count' in item) || !Number.isSafeInteger(item.count) || item.count < 1) fail(`${row}: invalid count`);
      continue;
    }
    if (!('number' in item)) {
      fail(`${row}: missing flight number`);
      continue;
    }
    const { number, shares, start, end, days, itinerary, arrival, departure } = item;
    if (typeof number !== 'string' || !flightNumber.test(number) || !airline?.iata.includes(number.slice(0, 2)))
      fail(`${row}: invalid flight number ${number}`);
    if (shares !== undefined && !isList(shares, (n) => typeof n === 'string' && n !== number && flightNumber.test(n)))
      fail(`${row}: invalid codeshare`);
    if (!isDate(start) || !isDate(end) || start > end || start < feed.start || end > feed.end)
      fail(`${row}: invalid dates`);
    if (start === end ? days !== undefined : typeof days !== 'string' || !/^(?=.)1?2?3?4?5?6?7?$/.test(days))
      fail(`${row}: invalid weekdays`);
    if (
      (!arrival && !departure) ||
      [arrival, departure].some((t) => t !== undefined && (typeof t !== 'string' || !clock.test(t)))
    )
      fail(`${row}: invalid local time`);
    if (
      itinerary !== undefined &&
      (!isList(itinerary, (s) => known.has(s)) ||
        itinerary.length < 3 ||
        !itinerary.includes(from) ||
        itinerary[itinerary.indexOf(from) + 1] !== to)
    )
      fail(`${row}: invalid itinerary`);
  }
}

export function loadFlights(directory: string, subjects: Subjects, checks: Checks) {
  const folder = join(directory, 'generated/flights');
  return readdirSync(folder)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => {
      const feed: FlightFeed = JSON.parse(readFileSync(join(folder, file), 'utf8'));
      checkFeed(feed, file.replace(/\.json$/, ''), subjects, checks);
      return feed;
    });
}
