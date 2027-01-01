import { program, replace } from '@okisdev/foundation/node';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from '@okisdev/foundation';
import type { Airline, Airport, FlightFeed, Subjects } from '../formats.ts';
import { readTable } from './airports.ts';

const table = 'https://www.transtats.bts.gov/DL_SelectFields.aspx?gnoyr_VQ=FJE&QO_fu146_anzr=Nv4%20Pn44vr45';
const fields = ['YEAR', 'MONTH', 'CLASS', 'DEPARTURES_PERFORMED', 'AIRLINE_ID', 'CARRIER', 'ORIGIN', 'DEST'];

export function requestFor(html: string) {
  const latest = html.match(/Latest Available Data:\s*([A-Za-z]+) (\d{4})/);
  if (!latest || !/T-100 International Segment\s+\(All Carriers\)/.test(html))
    throw new Error('Missing BTS international segment release');
  const [, name, year] = latest;
  const month = [...html.matchAll(/<option value="(\d+)">([A-Za-z]+)<\/option>/g)].find(
    ([, , label]) => label === name,
  )?.[1];
  if (!month || !/^(?:[1-9]|1[0-2])$/.test(month)) throw new Error(`Unknown BTS month: ${name}`);
  const start = `${year}-${month.padStart(2, '0')}-01`;
  const end = new Date(Date.UTC(Number(year), Number(month), 0)).toISOString().slice(0, 10);
  if (end >= new Date().toISOString().slice(0, 10)) throw new Error(`Incomplete BTS month: ${start}`);
  const body = new URLSearchParams({ cboGeography: 'All', cboYear: year, cboPeriod: month, btnDownload: 'Download' });
  for (const [, key, value] of html.matchAll(/<input type="hidden" name="(__\w+)"[^>]* value="([^"]*)"/g))
    body.set(key, value);
  if (!body.has('__VIEWSTATE') || !body.has('__EVENTVALIDATION')) throw new Error('Missing BTS download form');
  for (const field of fields) body.set(field, 'on');
  return { start, end, body };
}

type Carrier = Pick<Airline, 'id' | 'region' | 'dot' | 'cargo'>;

export function flightsOf(csv: string, start: string, airlines: Carrier[], airports: Pick<Airport, 'iata'>[]) {
  const text = csv.trim();
  const rows = readTable(text);
  if (!rows.length || fields.some((field) => !(field in rows[0])) || rows.length !== text.split('\n').length - 1)
    throw new Error('Invalid BTS segment table');
  const scheduled = rows.filter((row) => {
    if (`${row.YEAR}-${row.MONTH.padStart(2, '0')}-01` !== start) throw new Error(`Expected BTS data for ${start}`);
    return row.CLASS === 'F';
  });
  const passenger = Map.groupBy(
    airlines.filter((a) => !a.cargo).flatMap((a) => (a.dot ?? []).map((dot) => ({ dot, a }))),
    (r) => r.dot,
  );
  const listed = Map.groupBy(airports, ({ iata }) => iata);
  const flights = new Map<string, { id: string; region: string; from: string; to: string; count: number }>();
  for (const [certificate, segments] of Map.groupBy(scheduled, (row) => row.AIRLINE_ID)) {
    const matches = passenger.get(certificate);
    if (matches?.length !== 1) continue;
    const { id, region } = matches[0].a;
    for (const { ORIGIN: from, DEST: to, DEPARTURES_PERFORMED: value } of segments) {
      const count = Number(value);
      if (!/^\d+(?:\.0+)?$/.test(value) || !Number.isSafeInteger(count))
        throw new Error('Invalid BTS departures performed');
      if (!count || from === to || listed.get(from)?.length !== 1 || listed.get(to)?.length !== 1) continue;
      const key = `${id}/${region}/${from}/${to}`;
      flights.set(key, { id, region, from, to, count: count + (flights.get(key)?.count ?? 0) });
    }
  }
  return [...flights.keys()].sort().map((key) => flights.get(key)!);
}

export async function refreshUS({ airlines, airports }: Pick<Subjects, 'airlines' | 'airports'>): Promise<FlightFeed> {
  const headers = { 'user-agent': 'Mozilla/5.0' };
  const signal = AbortSignal.timeout(60_000);
  const page = await request(table, { headers, signal, within: 60_000, limit: 4 * 1024 * 1024 });
  const { body, start, end } = requestFor(page.text());
  const cookie = page.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');
  const response = await request(table, {
    within: 60_000,
    limit: 16 * 1024 * 1024,
    redirects: 'refuse',
    method: 'POST',
    body,
    headers: { ...headers, cookie, referer: table },
    signal,
  });
  if (!response.headers.get('content-type')?.includes('application/zip'))
    throw new Error(`BTS download failed: HTTP ${response.status} ${response.headers.get('content-type')}`);
  const archive = response.body;
  const scratch = mkdtempSync(join(tmpdir(), 'atlas-bts-'));
  try {
    await replace(join(scratch, 'segments.zip'), archive);
    const csv = (
      await program('unzip', ['-p', 'segments.zip', 'T_T100I_SEGMENT_ALL_CARRIER.csv'], {
        directory: scratch,
        limit: 1 << 24,
        within: 30_000,
      })
    ).text();
    const flights = flightsOf(csv, start, airlines, airports);
    if (flights.length < 1000) throw new Error(`${start}: only ${flights.length} BTS segments`);
    return { source: 'us', start, end, flights };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
