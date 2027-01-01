import { isDate, isId, isList, isTravelUrl, isText, validation } from '../directory/validation.ts';

export type ModelCategory = 'narrow-body' | 'wide-body' | 'regional-jet' | 'turboprop';
export type EngineType = 'turbofan' | 'turboprop';
export type EngineMount = 'underwing' | 'rear' | 'wing';
export type WingPosition = 'low' | 'high';
export type TailType = 'conventional' | 't-tail';
export type DeckLayout = 'single' | 'partial-double' | 'double';
export type RangeUnit = 'km' | 'nm';
export type SpeedUnit = 'mach' | 'km/h' | 'kt';

export interface ModelDimensions {
  /** Overall length in metres. */
  lengthM: number;
  /** Overall wingspan in metres. */
  wingspanM: number;
  /** Overall tail height in metres. */
  heightM: number;
  /** Exterior fuselage width in metres. */
  fuselageWidthM?: number;
}

export interface ModelRange {
  value: number;
  unit: RangeUnit;
}

export interface ModelSpeed {
  value: number;
  unit: SpeedUnit;
}

export interface ModelEngines {
  count: number;
  type: EngineType;
  mount: EngineMount;
  models?: string[];
}

export interface ModelDates {
  firstFlight?: string;
  entryIntoService?: string;
}

export interface Model {
  id: string;
  category: ModelCategory;
  dimensions: ModelDimensions;
  range: ModelRange;
  cruiseSpeed: ModelSpeed;
  engines: ModelEngines;
  wingPosition: WingPosition;
  tail: TailType;
  decks?: DeckLayout;
  dates?: ModelDates;
  sources: string[];
  checked: string;
}

const categories = new Set<string>(['narrow-body', 'wide-body', 'regional-jet', 'turboprop']);
const engineTypes = new Set<string>(['turbofan', 'turboprop']);
const engineMounts = new Set<string>(['underwing', 'rear', 'wing']);
const wingPositions = new Set<string>(['low', 'high']);
const tailTypes = new Set<string>(['conventional', 't-tail']);
const deckLayouts = new Set<string>(['single', 'partial-double', 'double']);
const rangeUnits = new Set<string>(['km', 'nm']);
const speedUnits = new Set<string>(['mach', 'km/h', 'kt']);

const isPositiveNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

function isPartialDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (/^\d{4}$/.test(value)) {
    const year = Number(value);
    return year >= 1903 && year <= 2100;
  }
  if (/^\d{4}-\d{2}$/.test(value)) {
    const [year, month] = value.split('-').map(Number);
    return year >= 1903 && year <= 2100 && month >= 1 && month <= 12;
  }
  return isDate(value);
}

export function checkModels(rows: Model[], types: Set<string>): void {
  const checks = validation();
  const { fail, keys } = checks;
  if (!Array.isArray(rows) || !rows.length) {
    fail('models.json: needs a nonempty array of aircraft models');
    checks.finish();
    return;
  }
  const seen = new Set<string>();
  for (const [index, row] of rows.entries()) {
    const where = `models.json ${index + 1}`;
    if (
      !keys(
        row,
        [
          'id',
          'category',
          'dimensions',
          'range',
          'cruiseSpeed',
          'engines',
          'wingPosition',
          'tail',
          'decks',
          'dates',
          'sources',
          'checked',
        ],
        where,
      )
    )
      continue;
    const {
      id,
      category,
      dimensions,
      range,
      cruiseSpeed,
      engines,
      wingPosition,
      tail,
      decks,
      dates,
      sources,
      checked,
    } = row;
    if (!isId(id)) fail(`${where}: invalid id`);
    else if (seen.has(id)) fail(`${where}: duplicate id ${id}`);
    else {
      seen.add(id);
      if (!types.has(id)) fail(`${where}: unknown aircraft type ${id}`);
    }
    if (typeof category !== 'string' || !categories.has(category)) fail(`${where}: invalid category`);

    if (keys(dimensions, ['lengthM', 'wingspanM', 'heightM', 'fuselageWidthM'], `${where} dimensions`)) {
      const { lengthM, wingspanM, heightM, fuselageWidthM } = dimensions;
      if (!isPositiveNumber(lengthM) || !isPositiveNumber(wingspanM) || !isPositiveNumber(heightM)) {
        fail(`${where}: dimensions need positive lengthM, wingspanM and heightM`);
      } else {
        if (heightM >= lengthM || heightM >= wingspanM)
          fail(`${where}: heightM must be smaller than lengthM and wingspanM`);
        if (fuselageWidthM !== undefined) {
          if (!isPositiveNumber(fuselageWidthM) || fuselageWidthM >= lengthM || fuselageWidthM >= wingspanM)
            fail(`${where}: invalid fuselageWidthM`);
        }
      }
    }

    if (keys(range, ['value', 'unit'], `${where} range`)) {
      if (!isPositiveNumber(range.value) || range.value >= 50000) fail(`${where}: invalid range value`);
      if (typeof range.unit !== 'string' || !rangeUnits.has(range.unit)) fail(`${where}: invalid range unit`);
    }

    if (keys(cruiseSpeed, ['value', 'unit'], `${where} cruiseSpeed`)) {
      const { value, unit } = cruiseSpeed;
      if (typeof unit !== 'string' || !speedUnits.has(unit)) fail(`${where}: invalid cruiseSpeed unit`);
      else if (
        !isPositiveNumber(value) ||
        (unit === 'mach' && (value < 0.3 || value > 3)) ||
        (unit === 'km/h' && (value < 100 || value > 3000)) ||
        (unit === 'kt' && (value < 50 || value > 1600))
      )
        fail(`${where}: invalid cruiseSpeed value`);
    }

    if (keys(engines, ['count', 'type', 'mount', 'models'], `${where} engines`)) {
      const { count, type, mount, models } = engines;
      if (!Number.isInteger(count) || count < 1 || count > 8) fail(`${where}: invalid engine count`);
      if (typeof type !== 'string' || !engineTypes.has(type)) fail(`${where}: invalid engine type`);
      else if ((category === 'turboprop') !== (type === 'turboprop'))
        fail(`${where}: engine type must match aircraft category`);
      if (typeof mount !== 'string' || !engineMounts.has(mount)) fail(`${where}: invalid engine mount`);
      if (models !== undefined && !isList(models, isText))
        fail(`${where}: engine models must be distinct nonempty strings`);
    }

    if (typeof wingPosition !== 'string' || !wingPositions.has(wingPosition)) fail(`${where}: invalid wingPosition`);
    if (typeof tail !== 'string' || !tailTypes.has(tail)) fail(`${where}: invalid tail`);
    if (decks !== undefined && (typeof decks !== 'string' || !deckLayouts.has(decks))) fail(`${where}: invalid decks`);

    if (dates !== undefined && keys(dates, ['firstFlight', 'entryIntoService'], `${where} dates`)) {
      const { firstFlight, entryIntoService } = dates;
      if (firstFlight === undefined && entryIntoService === undefined)
        fail(`${where}: dates needs firstFlight or entryIntoService`);
      if (firstFlight !== undefined && !isPartialDate(firstFlight)) fail(`${where}: invalid firstFlight date`);
      if (entryIntoService !== undefined && !isPartialDate(entryIntoService))
        fail(`${where}: invalid entryIntoService date`);
      if (isPartialDate(firstFlight) && isPartialDate(entryIntoService)) {
        const prefix = Math.min(firstFlight.length, entryIntoService.length);
        if (firstFlight.slice(0, prefix) > entryIntoService.slice(0, prefix))
          fail(`${where}: entryIntoService precedes firstFlight`);
      }
    }

    if (!isList(sources, isTravelUrl)) fail(`${where}: needs distinct https sources without iata.org or credentials`);
    if (!isDate(checked)) fail(`${where}: needs the date it was checked`);
  }
  checks.finish();
}
