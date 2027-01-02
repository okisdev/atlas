export const JP_LIVE_LINES = ['Asakusa', 'Mita', 'Shinjuku', 'Oedo', 'Arakawa', 'NipporiToneri'] as const;
export type JpLiveLine = (typeof JP_LIVE_LINES)[number];

const LIVE_SET = new Set<string>(JP_LIVE_LINES);
export const isJpLiveLine = (value: string): value is JpLiveLine => LIVE_SET.has(value);

export interface JpLineStatus {
  line: JpLiveLine;
  updated: number;
  validUntil?: number;
  originTime?: number;
  normal: boolean;
  statusJa?: string;
  statusEn?: string;
  textJa: string;
  textEn?: string;
}

export interface JpStatusBoard {
  updated: number;
  lines: JpLineStatus[];
}

export interface JpLiveTrain {
  number: string;
  type: string;
  owner?: string;
  direction?: string;
  from: string;
  to?: string;
  origin?: string;
  destination?: string;
  delay: number;
  updated: number;
}

export interface JpTrainBoard {
  line: JpLiveLine;
  updated: number;
  trains: JpLiveTrain[];
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim().slice(0, 600) : '');

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid ODPT record');
  return value as Record<string, unknown>;
}

function isoTime(raw: unknown): number {
  if (typeof raw !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(raw)) return NaN;
  return Date.parse(raw);
}

function shortStation(raw: unknown): string {
  const s = text(raw);
  if (!s) return '';
  if (s.startsWith('odpt.Station:Toei.')) return s.slice('odpt.Station:Toei.'.length);
  if (s.startsWith('odpt.Station:')) return 'ext:' + s.slice('odpt.Station:'.length);
  return s;
}

function tail(raw: unknown): string {
  const s = text(raw);
  if (!s) return '';
  const dot = s.lastIndexOf('.');
  const colon = s.lastIndexOf(':');
  return s.slice(Math.max(dot, colon) + 1);
}

function firstStation(raw: unknown): string | undefined {
  if (Array.isArray(raw) && raw.length > 0) {
    const s = shortStation(raw[0]);
    return s || undefined;
  }
  const s = shortStation(raw);
  return s || undefined;
}

const NORMAL_JA = /(?:遅延はありません|平常運転|平常通り|平常どおり|支障はありません)/;
const NORMAL_EN = /\b(?:normal\s+operation|no\s+delays?|operating\s+normally)\b/i;

export function jpStatusBoard(raw: unknown, now: number): JpStatusBoard {
  if (!Array.isArray(raw) || raw.length > 40) throw new Error('Invalid Japan rail status payload');
  const lines: JpLineStatus[] = [];
  let newest = 0;

  for (const item of raw) {
    const row = record(item);
    const railway = text(row['odpt:railway']);
    if (!railway.startsWith('odpt.Railway:Toei.')) continue;
    const suffix = railway.slice('odpt.Railway:Toei.'.length);
    if (!isJpLiveLine(suffix)) continue;

    const updated = isoTime(row['dc:date']);
    const validUntil = isoTime(row['dct:valid']);
    if (!Number.isFinite(updated) || updated > now + 60_000) continue;
    if (Number.isFinite(validUntil)) {
      if (validUntil < now - 60_000) continue;
    } else if (now - updated > 900_000) {
      continue;
    }

    const infoText = row['odpt:trainInformationText'] ? record(row['odpt:trainInformationText']) : {};
    const infoStatus = row['odpt:trainInformationStatus'] ? record(row['odpt:trainInformationStatus']) : {};
    const textJa = text(infoText.ja) || text(row['odpt:trainInformationText']);
    const textEn = text(infoText.en) || undefined;
    const statusJa = text(infoStatus.ja) || undefined;
    const statusEn = text(infoStatus.en) || undefined;
    if (!textJa && !textEn && !statusJa) continue;

    const statusDisrupted =
      Boolean(statusJa && !NORMAL_JA.test(statusJa)) || Boolean(statusEn && !NORMAL_EN.test(statusEn));
    const normal = !statusDisrupted && (NORMAL_JA.test(textJa) || (textEn ? NORMAL_EN.test(textEn) : false));

    const originTime = isoTime(row['odpt:timeOfOrigin']);
    lines.push({
      line: suffix,
      updated,
      ...(Number.isFinite(validUntil) ? { validUntil } : {}),
      ...(Number.isFinite(originTime) ? { originTime } : {}),
      normal,
      ...(statusJa ? { statusJa } : {}),
      ...(statusEn ? { statusEn } : {}),
      textJa: textJa || statusJa || '',
      ...(textEn ? { textEn } : {}),
    });
    if (updated > newest) newest = updated;
  }

  if (!lines.length) throw new Error('Unavailable or expired Japan rail status');
  lines.sort((a, b) => JP_LIVE_LINES.indexOf(a.line) - JP_LIVE_LINES.indexOf(b.line));
  return { updated: newest, lines };
}

export function jpTrainBoard(line: JpLiveLine, raw: unknown, now: number): JpTrainBoard {
  if (!Array.isArray(raw) || raw.length > 250) throw new Error('Invalid Japan train position payload');
  if (raw.length === 0) return { line, updated: now, trains: [] };

  const expectedRailway = 'odpt.Railway:Toei.' + line;
  const trains: JpLiveTrain[] = [];
  let newest = 0;
  let matchedRailway = 0;

  for (const item of raw) {
    const row = record(item);
    if (text(row['odpt:railway']) !== expectedRailway) continue;
    matchedRailway++;

    const updated = isoTime(row['dc:date']);
    const validUntil = isoTime(row['dct:valid']);
    if (!Number.isFinite(updated) || updated > now + 60_000) continue;
    if (Number.isFinite(validUntil)) {
      if (validUntil < now - 60_000) continue;
    } else if (now - updated > 600_000) {
      continue;
    }

    const number = text(row['odpt:trainNumber']);
    const from = shortStation(row['odpt:fromStation']);
    if (!number || !from) continue;

    const to = row['odpt:toStation'] ? shortStation(row['odpt:toStation']) : undefined;
    const delayRaw = row['odpt:delay'];
    const delay =
      typeof delayRaw === 'number' && Number.isFinite(delayRaw) && delayRaw >= 0 && delayRaw <= 86400
        ? Math.round(delayRaw)
        : 0;
    const type = tail(row['odpt:trainType']) || 'Local';
    const owner = tail(row['odpt:trainOwner']) || undefined;
    const direction = tail(row['odpt:railDirection']) || undefined;
    const origin = firstStation(row['odpt:originStation']);
    const destination = firstStation(row['odpt:destinationStation']);

    trains.push({
      number,
      type,
      ...(owner ? { owner } : {}),
      ...(direction ? { direction } : {}),
      from,
      ...(to ? { to } : {}),
      ...(origin ? { origin } : {}),
      ...(destination ? { destination } : {}),
      delay,
      updated,
    });
    if (updated > newest) newest = updated;
  }

  if (matchedRailway > 0 && trains.length === 0) throw new Error('Expired Japan train positions');
  trains.sort(
    (a, b) =>
      (a.direction ?? '').localeCompare(b.direction ?? '') ||
      a.from.localeCompare(b.from) ||
      a.number.localeCompare(b.number),
  );
  return { line, updated: newest || now, trains };
}
