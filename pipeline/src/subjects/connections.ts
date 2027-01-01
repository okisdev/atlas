import { isDate, isId, isList, isTravelUrl, isText, nameError, validation } from '../directory/validation.ts';
import type { Names } from '../formats.ts';

export const connectionModes = ['rail', 'metro', 'ferry', 'bus'] as const;

/** A numbered train. Days run from 1 for Monday to 7 for Sunday, and a train without them runs daily. */
export interface ConnectionTrain {
  number: string;
  days?: number[];
}

export interface ConnectionStop extends Names {
  /** The ID of a station in `catalog/stations/`. A stop without one is not in Atlas yet. */
  station?: string;
  /** The ID of a ferry port, shared by the routes that call there. */
  port?: string;
  /** The airport this stop serves on foot, and which of its terminals. */
  airport?: string;
  terminals?: string[];
  /** Only some of the trains stop here. */
  conditional?: true;
  /** IDs of the connections of other operators or lines to change to here. */
  interchange?: string[];
}

export interface Connection extends Names {
  id: string;
  mode: (typeof connectionModes)[number];
  operator: Names;
  /** IATA codes of the airports it stops at, or reaches with one change. */
  airports: string[];
  color?: string;
  stops: ConnectionStop[];
  /** The source lists major stops only. */
  partial?: true;
  /** For passengers who change to or from a flight without entering the territory. */
  transitOnly?: true;
  status?: 'suspended';
  /** `forward` runs in the order of the stops and `back` against it. */
  trains?: { forward?: ConnectionTrain[]; back?: ConnectionTrain[] };
  /** The date the timetable that numbers the trains took effect. */
  effective?: string;
  sources: string[];
  checked: string;
}

const rowKeys = [
  'id',
  'mode',
  'name',
  'zh',
  'zhHant',
  'operator',
  'airports',
  'color',
  'stops',
  'partial',
  'transitOnly',
  'status',
  'trains',
  'effective',
  'sources',
  'checked',
];
const stopKeys = ['name', 'zh', 'zhHant', 'station', 'port', 'airport', 'terminals', 'conditional', 'interchange'];
const isFlag = (value: unknown) => value === undefined || value === true;
const isIata = (value: unknown) => typeof value === 'string' && /^[A-Z]{3}$/.test(value);
const isDay = (value: unknown) => Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 7;

/** Throws every fault at once. `airports` holds IATA codes and `stations` the IDs of Atlas stations. */
export function checkConnections(rows: Connection[], airports: Set<string>, stations: Set<string>): void {
  const { fail, keys, finish } = validation();
  const file = 'travel/connections.json';
  if (!Array.isArray(rows) || !rows.length) throw new Error(`${file}: needs a list of connections`);
  const byId = new Map<string, Connection>();
  const valid: Connection[] = [];
  for (const [index, row] of rows.entries()) {
    const where = `${file} ${row?.id ?? index + 1}`;
    if (!keys(row, rowKeys, where)) continue;
    if (!isId(row.id)) fail(`${where}: invalid id`);
    else if (byId.has(row.id)) fail(`${where}: duplicate id`);
    else byId.set(row.id, row);
    if (!connectionModes.includes(row.mode)) fail(`${where}: mode is one of ${connectionModes.join(', ')}`);
    const error = nameError(row);
    if (error) fail(`${where}: ${error}`);
    if (keys(row.operator, ['name', 'zh', 'zhHant'], `${where} operator`)) {
      const operatorError = nameError(row.operator);
      if (operatorError) fail(`${where} operator: ${operatorError}`);
    }
    if (!isList(row.airports, isIata)) fail(`${where}: needs distinct IATA codes`);
    else for (const code of row.airports) if (!airports.has(code)) fail(`${where}: no airport is called ${code}`);
    if (row.color !== undefined && !/^#[0-9A-F]{6}$/.test(row.color)) fail(`${where}: color is written as #00888A`);
    if (!isFlag(row.partial) || !isFlag(row.transitOnly)) fail(`${where}: a flag is true or left out`);
    if (row.status !== undefined && row.status !== 'suspended') fail(`${where}: status is suspended or left out`);
    if (!isList(row.sources, isTravelUrl)) fail(`${where}: needs https sources`);
    if (!isDate(row.checked)) fail(`${where}: needs the date it was checked`);
    checkTrains(row, where);
    if (!Array.isArray(row.stops) || row.stops.length < 2) {
      fail(`${where}: needs two or more stops`);
      continue;
    }
    if (checkStops(row, where)) valid.push(row);
  }
  for (const row of valid) checkLinks(row);
  finish();

  function checkTrains({ trains, effective }: Connection, where: string) {
    if ((trains === undefined) !== (effective === undefined)) fail(`${where}: trains and effective come together`);
    if (effective !== undefined && !isDate(effective)) fail(`${where}: effective is a date`);
    if (trains === undefined || !keys(trains, ['forward', 'back'], `${where} trains`)) return;
    if (!trains.forward && !trains.back) fail(`${where}: trains need a direction`);
    const seen = new Set<string>();
    for (const list of [trains.forward, trains.back]) {
      if (list === undefined) continue;
      if (!Array.isArray(list) || !list.length) {
        fail(`${where}: a direction needs trains`);
        continue;
      }
      for (const train of list) {
        if (!keys(train, ['number', 'days'], `${where} train`)) continue;
        if (typeof train.number !== 'string' || !/^[A-Z]{0,2}\d{1,5}$/.test(train.number))
          fail(`${where}: invalid train number ${train.number}`);
        else if (seen.has(train.number)) fail(`${where}: duplicate train ${train.number}`);
        seen.add(train.number);
        if (train.days !== undefined && !isList(train.days, isDay))
          fail(`${where}: train ${train.number} has bad days`);
      }
    }
  }

  function checkStops({ airports: served, stops }: Connection, where: string) {
    const seen = new Set<string>();
    let sound = true;
    for (const [index, stop] of stops.entries()) {
      const at = `${where} stop ${index + 1}`;
      if (!keys(stop, stopKeys, at)) {
        sound = false;
        continue;
      }
      const error = nameError(stop);
      if (error) fail(`${at}: ${error}`);
      if (stop.station !== undefined && !stations.has(stop.station))
        fail(`${at}: no station is called ${stop.station}`);
      if (stop.port !== undefined && !isId(stop.port)) fail(`${at}: invalid port`);
      const place = stop.station ?? stop.port ?? stop.name;
      if (seen.has(place)) fail(`${at}: ${place} stands twice`);
      seen.add(place);
      if (!isFlag(stop.conditional)) fail(`${at}: a flag is true or left out`);
      if (stop.airport !== undefined && !(Array.isArray(served) && served.includes(stop.airport)))
        fail(`${at}: ${stop.airport} is missing from airports`);
      if (stop.terminals !== undefined && (!stop.airport || !isList(stop.terminals, isText)))
        fail(`${at}: terminals belong to an airport`);
      if (stop.interchange !== undefined && !isList(stop.interchange, isId)) {
        fail(`${at}: interchange is a list of ids`);
        sound = false;
      }
    }
    return sound;
  }

  function checkLinks(row: Connection) {
    const where = `${file} ${row.id}`;
    const reached = new Set(row.stops.map(({ airport }) => airport));
    for (const { interchange = [] } of row.stops)
      for (const id of interchange) {
        const other = byId.get(id);
        if (!other || other === row) fail(`${where}: no other connection is called ${id}`);
        else if (Array.isArray(other.stops)) {
          if (!other.stops.some((stop) => Array.isArray(stop?.interchange) && stop.interchange.includes(row.id)))
            fail(`${where}: ${id} does not link back`);
          for (const stop of other.stops) reached.add(stop?.airport);
        }
      }
    if (Array.isArray(row.airports))
      for (const code of row.airports) if (!reached.has(code)) fail(`${where}: no stop or interchange reaches ${code}`);
  }
}
