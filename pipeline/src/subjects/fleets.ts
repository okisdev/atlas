import { type Checks, isDate, isId, isList, isTravelUrl, isText, validation } from '../directory/validation.ts';

const classes = ['first', 'business', 'premium-economy', 'economy'] as const;

interface Cabin {
  class: (typeof classes)[number];
  name?: string;
  seats: number;
  layout: string;
  pitchInches?: number | [number, number];
  widthInches?: number;
  lieFlat?: boolean;
  bedLengthInches?: number;
  amenities?: string[];
}

export interface Fleet {
  id: string;
  airline: string;
  aircraftType: string;
  fleet?: { asOf: string; total: number; onOrder?: number; note?: string };
  versions: { name: string; seats: number; seatMap: string; cabins: Cabin[] }[];
  sources: string[];
  checked: string;
}

const count = (value: number) => Number.isSafeInteger(value) && value > 0;
const inches = (value: number) => Number.isFinite(value) && value > 0;

export function checkFleets(rows: Fleet[], brands: Set<string>, types: Set<string>): void {
  if (!Array.isArray(rows) || !rows.length) throw new Error('fleets.json: needs a nonempty array');
  const checks = validation();
  const { keys, fail, finish } = checks;
  const ids = new Set<string>();
  const pairs = new Set<string>();
  for (const [i, row] of rows.entries()) {
    const where = `fleets.json ${i + 1}`;
    if (!keys(row, ['id', 'airline', 'aircraftType', 'fleet', 'versions', 'sources', 'checked'], where)) continue;
    const { id, airline, aircraftType, fleet, versions, sources, checked } = row;
    if (!isId(id)) fail(`${where}: invalid id`);
    else if (ids.has(id)) fail(`${where}: duplicate id ${id}`);
    ids.add(id);
    if (!isId(airline) || !brands.has(airline)) fail(`${where}: unknown airline`);
    if (!isId(aircraftType) || !types.has(aircraftType)) fail(`${where}: unknown aircraft type`);
    const pair = `${airline} ${aircraftType}`;
    if (pairs.has(pair)) fail(`${where}: duplicate fleet ${pair}`);
    pairs.add(pair);
    if (!isList(sources, isTravelUrl)) fail(`${where}: needs distinct public https sources`);
    if (!isDate(checked)) fail(`${where}: invalid checked date`);
    if (fleet !== undefined && keys(fleet, ['asOf', 'total', 'onOrder', 'note'], where)) {
      if (!isDate(fleet.asOf) || fleet.asOf > checked) fail(`${where}: invalid fleet date`);
      if (!count(fleet.total)) fail(`${where}: invalid fleet total`);
      if (fleet.onOrder !== undefined && (!Number.isSafeInteger(fleet.onOrder) || fleet.onOrder < 0))
        fail(`${where}: invalid onOrder`);
      if (fleet.note !== undefined && !isText(fleet.note)) fail(`${where}: invalid fleet note`);
    }
    if (!Array.isArray(versions) || !versions.length) {
      fail(`${where}: needs versions`);
      continue;
    }
    const names = new Set<string>();
    for (const [index, version] of versions.entries()) {
      const at = `${where} version ${index + 1}`;
      if (!keys(version, ['name', 'seats', 'seatMap', 'cabins'], at)) continue;
      const { name, seats, seatMap, cabins } = version;
      if (!isText(name) || names.has(name)) fail(`${at}: needs a distinct version name`);
      names.add(name);
      if (!isTravelUrl(seatMap)) fail(`${at}: invalid seat map`);
      checkCabins(cabins, seats, at, checks);
    }
  }
  finish();
}

const cabinFields = [
  'class',
  'name',
  'seats',
  'layout',
  'pitchInches',
  'widthInches',
  'lieFlat',
  'bedLengthInches',
  'amenities',
];

function validPitch(pitch: number | [number, number]) {
  if (!Array.isArray(pitch)) return inches(pitch);
  return pitch.length === 2 && pitch.every(inches) && pitch[0] < pitch[1];
}

function checkCabins(cabins: Cabin[], seats: number, at: string, { keys, fail }: Checks) {
  if (!Array.isArray(cabins) || !cabins.length) {
    fail(`${at}: needs cabins`);
    return;
  }
  const products = new Set<string>();
  let total = 0;
  for (const [n, cabin] of cabins.entries()) {
    const location = `${at} cabin ${n + 1}`;
    if (!keys(cabin, cabinFields, location)) continue;
    const { name, layout, pitchInches, widthInches, lieFlat, bedLengthInches, amenities } = cabin;
    if (!classes.includes(cabin.class)) fail(`${location}: invalid class`);
    if (name !== undefined && !isText(name)) fail(`${location}: invalid cabin name`);
    const product = `${cabin.class} ${name ?? ''}`;
    if (products.has(product)) fail(`${location}: duplicate cabin`);
    products.add(product);
    if (!count(cabin.seats)) fail(`${location}: invalid seat count`);
    else total += cabin.seats;
    if (typeof layout !== 'string' || !/^[1-9](-[1-9]){1,2}$/.test(layout)) fail(`${location}: invalid layout`);
    if (pitchInches !== undefined && !validPitch(pitchInches)) fail(`${location}: invalid pitch`);
    if (widthInches !== undefined && !inches(widthInches)) fail(`${location}: invalid width`);
    if (lieFlat !== undefined && typeof lieFlat !== 'boolean') fail(`${location}: invalid lieFlat`);
    if (bedLengthInches !== undefined && (!lieFlat || !inches(bedLengthInches)))
      fail(`${location}: invalid bed length`);
    if (amenities !== undefined && !isList(amenities, isText)) fail(`${location}: invalid amenities`);
  }
  if (!count(seats) || total !== seats) fail(`${at}: cabin seats must match the version total`);
}
