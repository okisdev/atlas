import { isDate, isId, isList, isTravelUrl, isText, validation } from '../directory/validation.ts';

const statuses = ['registered', 'retired', 'preserved', 'scrapped', 'destroyed'] as const;

/** Dates bound confirmed coverage, including start and excluding end. Undated facts only match undated searches. */
interface Period {
  start?: string;
  end?: string;
}

export interface Airframe {
  id: string;
  aircraftType: string;
  msn: string;
  registrations: (Period & { registration: string; icaoHex?: string })[];
  operators: (Period & { brand: string })[];
  name?: string;
  firstFlight?: string;
  delivery?: string;
  manufactureYear?: number;
  status?: (typeof statuses)[number];
  livery?: string;
  sources: string[];
  checked: string;
}

const mark = (registration: string) => registration.trim().toUpperCase().replace('-', '');
export const serial = (msn: string) =>
  msn
    .trim()
    .toUpperCase()
    .replaceAll('-', '')
    .replace(/^0+(?=\d+$)/, '');

function matches(period: Period, checked: string, date?: string) {
  if (date === undefined) return true;
  return (
    isDate(date) && date <= checked && !!period.start && period.start <= date && (!period.end || date < period.end)
  );
}

export function airframesByRegistration(rows: readonly Airframe[], registration: string, date?: string) {
  const key = mark(registration);
  return rows.filter(({ registrations, checked }) =>
    registrations.some((r) => mark(r.registration) === key && matches(r, checked, date)),
  );
}

export function airframesByHex(rows: readonly Airframe[], hex: string, date?: string) {
  const key = hex.trim().toUpperCase();
  return rows.filter(({ registrations, checked }) =>
    registrations.some((r) => r.icaoHex === key && matches(r, checked, date)),
  );
}

export function airframesByOperator(rows: readonly Airframe[], brand: string, date?: string) {
  return rows.filter(({ operators, checked }) => operators.some((o) => o.brand === brand && matches(o, checked, date)));
}

export function airframesByMsn(rows: readonly Airframe[], msn: string, aircraftType?: string) {
  const key = serial(msn);
  return rows.filter(
    (row) => serial(row.msn) === key && (aircraftType === undefined || row.aircraftType === aircraftType),
  );
}

export function airframeAt(row: Airframe, date: string) {
  const registration = row.registrations.find((r) => matches(r, row.checked, date));
  const operator = row.operators.find((o) => matches(o, row.checked, date));
  return { registration: registration?.registration, icaoHex: registration?.icaoHex, operator: operator?.brand };
}

/** A last recorded assignment bounds the known lifetime without implying an exact retirement date. */
export function airframeAge({ firstFlight, status, registrations, checked }: Airframe, asOf: string) {
  if (!firstFlight || !isDate(asOf) || asOf < firstFlight || asOf > checked) return undefined;
  const end = registrations.at(-1)?.end;
  if (status && status !== 'registered' && (!end || asOf >= end)) return undefined;
  return Number(asOf.slice(0, 4)) - Number(firstFlight.slice(0, 4)) - Number(asOf.slice(5) < firstFlight.slice(5));
}

export function checkAirframes(rows: Airframe[], brands: Set<string>, types: Set<string>): void {
  if (!Array.isArray(rows) || !rows.length) throw new Error('airframes.json: needs airframes');
  const { keys, fail, finish } = validation();
  const ids = new Set<string>();
  const serials = new Set<string>();
  const claims = new Map<string, Period[]>();
  const fields = [
    'id',
    'aircraftType',
    'msn',
    'registrations',
    'operators',
    'name',
    'firstFlight',
    'delivery',
    'manufactureYear',
    'status',
    'livery',
    'sources',
    'checked',
  ];
  for (const [index, row] of rows.entries()) {
    const where = 'airframes.json ' + (index + 1);
    if (!keys(row, fields, where)) continue;
    const { id, aircraftType, msn, firstFlight, delivery, manufactureYear, status, sources, checked } = row;
    if (!isId(id) || ids.has(id)) fail(`${where}: invalid or duplicate id ${id}`);
    ids.add(id);
    if (!types.has(aircraftType)) fail(`${where}: unknown aircraft type ${aircraftType}`);
    if (typeof msn !== 'string' || !/^[A-Z0-9]+(-[A-Z0-9]+)*$/.test(msn)) fail(`${where}: invalid MSN`);
    else {
      const key = aircraftType + ' ' + serial(msn);
      if (serials.has(key)) fail(`${where}: duplicate MSN for ${aircraftType}`);
      serials.add(key);
    }
    if (!isDate(checked) || !isList(sources, isTravelUrl)) fail(`${where}: invalid checked date or sources`);
    for (const date of [firstFlight, delivery]) {
      if (date !== undefined && (!isDate(date) || date > checked)) fail(`${where}: invalid flight or delivery date`);
    }
    if (firstFlight && delivery && firstFlight > delivery) fail(`${where}: delivery before first flight`);
    if (
      manufactureYear !== undefined &&
      (!Number.isInteger(manufactureYear) ||
        manufactureYear < 1903 ||
        manufactureYear > Number(String(firstFlight ?? delivery ?? checked).slice(0, 4)))
    )
      fail(`${where}: invalid manufacture year`);
    if (status !== undefined && !statuses.includes(status)) fail(`${where}: invalid status`);
    for (const field of ['name', 'livery'] as const) {
      if (row[field] !== undefined && !isText(row[field])) fail(`${where}: invalid ${field}`);
    }

    function claim(key: string, period: Period) {
      const others = claims.get(key) ?? [];
      if (
        others.some(
          (p) => (!p.end || !period.start || p.end > period.start) && (!period.end || !p.start || period.end > p.start),
        )
      )
        fail(`${where}: overlapping assignments for ${key}`);
      others.push(period);
      claims.set(key, others);
    }

    for (const kind of ['operators', 'registrations'] as const) {
      const history = row[kind];
      if (!Array.isArray(history) || !history.length) {
        fail(`${where}: needs ${kind}`);
        continue;
      }
      let prior: Period | undefined;
      const allowed = kind === 'operators' ? ['brand', 'start', 'end'] : ['registration', 'icaoHex', 'start', 'end'];
      for (const period of history) {
        if (!keys(period, allowed, where)) continue;
        const { start, end } = period;
        if (
          (start !== undefined && (!isDate(start) || start > checked)) ||
          (end !== undefined && (!isDate(end) || !start || start >= end || end > checked)) ||
          (prior && (!prior.end || !start || start < prior.end))
        )
          fail(`${where}: invalid or overlapping ${kind} periods`);
        prior = period;
        if (kind === 'operators') {
          if (!('brand' in period) || !brands.has(period.brand)) fail(`${where}: unknown operator`);
          if (firstFlight && start && start < firstFlight) fail(`${where}: operator before first flight`);
          continue;
        }
        if (
          !('registration' in period) ||
          typeof period.registration !== 'string' ||
          !/^(?=.{3,10}$)[A-Z0-9]+(-[A-Z0-9]+)?$/.test(period.registration)
        ) {
          fail(`${where}: invalid registration`);
          continue;
        }
        claim(mark(period.registration), period);
        const hex = period.icaoHex;
        if (hex !== undefined) {
          if (typeof hex !== 'string' || !/^[0-9A-F]{6}$/.test(hex) || hex === '000000' || hex === 'FFFFFF')
            fail(`${where}: invalid ICAO hex`);
          else claim('ICAO ' + hex, period);
        }
      }
    }
  }
  finish();
}
