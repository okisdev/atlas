import type { TransitMode } from './formats.ts';

export interface TransitLeg {
  mode: TransitMode;
  line: string;
  km: number;
  board: number;
  alight: number;
  express?: boolean;
  feeder?: boolean;
}

const EFFECTIVE_FROM = '2026-12-26';
const EXPRESS_SURCHARGE_CENTS = 100;
const MAX_TRANSFERS_PER_JOURNEY = 5;
const MAX_JOURNEY_BOARDING_SPAN_MIN = 120;
const MAX_BUS_TRANSFER_GAP_MIN = 45;
const MAX_RAIL_TRANSFER_GAP_MIN = 15;
const DISTANCE_EPSILON = 1e-9;

/**
 * Adult card distance fare bands for MRT/LRT and basic public buses (cents),
 * effective 26 December 2026 under PTC Fare Review Exercise 2026.
 * Express bus adult card fares are +100 cents across every distance band.
 */
const ADULT_BASIC_BANDS: readonly (readonly [maxKm: number, cents: number])[] = [
  [3.2, 140],
  [4.2, 151],
  [5.2, 162],
  [6.2, 172],
  [7.2, 181],
  [8.2, 188],
  [9.2, 195],
  [10.2, 199],
  [11.2, 203],
  [12.2, 207],
  [13.2, 211],
  [14.2, 215],
  [15.2, 220],
  [16.2, 224],
  [17.2, 228],
  [18.2, 233],
  [19.2, 237],
  [20.2, 240],
  [21.2, 243],
  [22.2, 246],
  [23.2, 249],
  [24.2, 251],
  [25.2, 253],
  [26.2, 255],
  [27.2, 256],
  [28.2, 257],
  [29.2, 258],
  [30.2, 259],
  [31.2, 260],
  [32.2, 261],
  [33.2, 262],
  [34.2, 263],
  [35.2, 264],
  [36.2, 265],
  [37.2, 266],
  [38.2, 267],
  [39.2, 268],
  [40.2, 269],
  [Number.POSITIVE_INFINITY, 270],
];

function isIsoCalendarDay(day: unknown): day is string {
  if (typeof day !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const date = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, date));
  return utc.getUTCFullYear() === year && utc.getUTCMonth() === month - 1 && utc.getUTCDate() === date;
}

function isRail(mode: TransitMode): boolean {
  return mode === 'metro' || mode === 'light-rail';
}

function isValidLeg(value: unknown): value is TransitLeg {
  if (typeof value !== 'object' || value === null) return false;
  const leg = value as Record<string, unknown>;
  if (leg.mode !== 'bus' && leg.mode !== 'metro' && leg.mode !== 'light-rail') return false;
  if (typeof leg.line !== 'string' || leg.line.trim().length === 0) return false;
  if (typeof leg.km !== 'number' || !Number.isFinite(leg.km) || leg.km <= 0) return false;
  if (typeof leg.board !== 'number' || !Number.isFinite(leg.board) || leg.board < 0) return false;
  if (typeof leg.alight !== 'number' || !Number.isFinite(leg.alight) || leg.alight <= leg.board) return false;
  if (leg.express !== undefined && typeof leg.express !== 'boolean') return false;
  if (leg.express && leg.mode !== 'bus') return false;
  return true;
}

/** Root bus service identifier used for Singapore's consecutive same-service exclusion (e.g. 98, 98A, 12e). */
function busServiceRoot(line: string): string {
  const normalized = line.trim().toUpperCase();
  const numbered = /^(\d+)[A-Z]+$/.exec(normalized);
  return numbered ? numbered[1] : normalized;
}

function canTransfer(prev: TransitLeg, curr: TransitLeg, journeyStartBoard: number, transfers: number): boolean {
  if (transfers >= MAX_TRANSFERS_PER_JOURNEY) return false;
  if (curr.board - journeyStartBoard > MAX_JOURNEY_BOARDING_SPAN_MIN) return false;
  const gap = curr.board - prev.alight;
  const maxGap = isRail(prev.mode) && isRail(curr.mode) ? MAX_RAIL_TRANSFER_GAP_MIN : MAX_BUS_TRANSFER_GAP_MIN;
  if (gap > maxGap) return false;
  if (prev.mode === 'bus' && curr.mode === 'bus' && busServiceRoot(prev.line) === busServiceRoot(curr.line)) {
    return false;
  }
  return true;
}

function journeyFareCents(km: number, hasExpress: boolean): number {
  let basic = ADULT_BASIC_BANDS[ADULT_BASIC_BANDS.length - 1][1];
  for (const [maxKm, cents] of ADULT_BASIC_BANDS) {
    if (km <= maxKm + DISTANCE_EPSILON) {
      basic = cents;
      break;
    }
  }
  return hasExpress ? basic + EXPRESS_SURCHARGE_CENTS : basic;
}

/**
 * Estimate Singapore adult distance-based card fare in cents for an ordered sequence of transit legs.
 * Times are absolute service minutes; `day` is an ISO calendar date (`YYYY-MM-DD`).
 * Returns `undefined` for dates before the 26 December 2026 PTC revision or any invalid/incomplete path.
 */
export function fareFor(legs: readonly TransitLeg[], day: string): number | undefined {
  if (!isIsoCalendarDay(day) || day < EFFECTIVE_FROM) return undefined;
  if (!Array.isArray(legs) || legs.length === 0) return undefined;

  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i];
    if (!isValidLeg(leg)) return undefined;
    if (i > 0 && leg.board < legs[i - 1].alight) return undefined;
  }

  let totalCents = 0;
  let journeyStartBoard = legs[0].board;
  const chargeable = (l: TransitLeg) => (l.feeder ? Math.min(l.km, 3.2) : l.km);
  let journeyKm = chargeable(legs[0]);
  let journeyExpress = Boolean(legs[0].express);
  let transfers = 0;

  for (let i = 1; i < legs.length; i++) {
    const prev = legs[i - 1];
    const curr = legs[i];
    if (canTransfer(prev, curr, journeyStartBoard, transfers)) {
      journeyKm += chargeable(curr);
      journeyExpress = journeyExpress || Boolean(curr.express);
      transfers += 1;
    } else {
      totalCents += journeyFareCents(journeyKm, journeyExpress);
      journeyStartBoard = curr.board;
      journeyKm = chargeable(curr);
      journeyExpress = Boolean(curr.express);
      transfers = 0;
    }
  }

  totalCents += journeyFareCents(journeyKm, journeyExpress);
  return totalCents;
}
