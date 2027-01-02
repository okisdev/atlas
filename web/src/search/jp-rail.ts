import { request } from '@okisdev/foundation';
import { kilometers } from 'atlas-pipeline/distance';
import type {
  JpAccessIndex,
  JpExit,
  JpFareTable,
  JpHub,
  JpHubWalk,
  JpOperator,
  JpRailIndex,
  JpRailMode,
  JpRailNetwork,
  JpRailOverview,
  JpRailStation,
  JpRailTrack,
  JpScheduleFeed,
  JpScheduleIndex,
  JpServiceLine,
  JpStationMeta,
  JpStatutoryLine,
  JpThroughCorridor,
  RailPoint,
} from 'atlas-pipeline/formats';
import { catalog } from '../catalog.ts';
import type { JpLiveLine, JpStatusBoard, JpTrainBoard } from '../jp-board.ts';
import type { Route } from '../page/route.ts';
import { AROUND, INSIDE, START, WHOLE, WORD, type Hit } from './hit.ts';

export const jpHome: Route = { place: 'jp', rail: 'jp' };
export const isJpRail = (route: Route) => route.rail === 'jp';
export const jpOperatorLink = (operator: string): Route => ({ ...jpHome, operator });
export const jpServiceLink = (line: string, tier?: string): Route => ({ ...jpHome, line, tier });
export const jpStationLink = (station: string): Route => ({ ...jpHome, station });
export const jpHubLink = (hub: string): Route => ({ ...jpHome, hub });
export const jpPlanLink = (from?: string, to?: string): Route => ({ ...jpHome, layer: 'route', from, to });

export const JP_PREFECTURES: Record<string, { name: string; zh: string; zhHant: string; local: string }> = {
  'jp-01': { name: 'Hokkaido', zh: '北海道', zhHant: '北海道', local: '北海道' },
  'jp-02': { name: 'Aomori', zh: '青森县', zhHant: '青森縣', local: '青森県' },
  'jp-03': { name: 'Iwate', zh: '岩手县', zhHant: '岩手縣', local: '岩手県' },
  'jp-04': { name: 'Miyagi', zh: '宫城县', zhHant: '宮城縣', local: '宮城県' },
  'jp-05': { name: 'Akita', zh: '秋田县', zhHant: '秋田縣', local: '秋田県' },
  'jp-06': { name: 'Yamagata', zh: '山形县', zhHant: '山形縣', local: '山形県' },
  'jp-07': { name: 'Fukushima', zh: '福岛县', zhHant: '福島縣', local: '福島県' },
  'jp-08': { name: 'Ibaraki', zh: '茨城县', zhHant: '茨城縣', local: '茨城県' },
  'jp-09': { name: 'Tochigi', zh: '栃木县', zhHant: '栃木縣', local: '栃木県' },
  'jp-10': { name: 'Gunma', zh: '群马县', zhHant: '群馬縣', local: '群馬県' },
  'jp-11': { name: 'Saitama', zh: '埼玉县', zhHant: '埼玉縣', local: '埼玉県' },
  'jp-12': { name: 'Chiba', zh: '千叶县', zhHant: '千葉縣', local: '千葉県' },
  'jp-13': { name: 'Tokyo', zh: '东京都', zhHant: '東京都', local: '東京都' },
  'jp-14': { name: 'Kanagawa', zh: '神奈川县', zhHant: '神奈川縣', local: '神奈川県' },
  'jp-15': { name: 'Niigata', zh: '新潟县', zhHant: '新潟縣', local: '新潟県' },
  'jp-16': { name: 'Toyama', zh: '富山县', zhHant: '富山縣', local: '富山県' },
  'jp-17': { name: 'Ishikawa', zh: '石川县', zhHant: '石川縣', local: '石川県' },
  'jp-18': { name: 'Fukui', zh: '福井县', zhHant: '福井縣', local: '福井県' },
  'jp-19': { name: 'Yamanashi', zh: '山梨县', zhHant: '山梨縣', local: '山梨県' },
  'jp-20': { name: 'Nagano', zh: '长野县', zhHant: '長野縣', local: '長野県' },
  'jp-21': { name: 'Gifu', zh: '岐阜县', zhHant: '岐阜縣', local: '岐阜県' },
  'jp-22': { name: 'Shizuoka', zh: '静冈县', zhHant: '靜岡縣', local: '静岡県' },
  'jp-23': { name: 'Aichi', zh: '爱知县', zhHant: '愛知縣', local: '愛知県' },
  'jp-24': { name: 'Mie', zh: '三重县', zhHant: '三重縣', local: '三重県' },
  'jp-25': { name: 'Shiga', zh: '滋贺县', zhHant: '滋賀縣', local: '滋賀県' },
  'jp-26': { name: 'Kyoto', zh: '京都府', zhHant: '京都府', local: '京都府' },
  'jp-27': { name: 'Osaka', zh: '大阪府', zhHant: '大阪府', local: '大阪府' },
  'jp-28': { name: 'Hyogo', zh: '兵库县', zhHant: '兵庫縣', local: '兵庫県' },
  'jp-29': { name: 'Nara', zh: '奈良县', zhHant: '奈良縣', local: '奈良県' },
  'jp-30': { name: 'Wakayama', zh: '和歌山县', zhHant: '和歌山縣', local: '和歌山県' },
  'jp-31': { name: 'Tottori', zh: '鸟取县', zhHant: '鳥取縣', local: '鳥取県' },
  'jp-32': { name: 'Shimane', zh: '岛根县', zhHant: '島根縣', local: '島根県' },
  'jp-33': { name: 'Okayama', zh: '冈山县', zhHant: '岡山縣', local: '岡山県' },
  'jp-34': { name: 'Hiroshima', zh: '广岛县', zhHant: '廣島縣', local: '広島県' },
  'jp-35': { name: 'Yamaguchi', zh: '山口县', zhHant: '山口縣', local: '山口県' },
  'jp-36': { name: 'Tokushima', zh: '德岛县', zhHant: '德島縣', local: '徳島県' },
  'jp-37': { name: 'Kagawa', zh: '香川县', zhHant: '香川縣', local: '香川県' },
  'jp-38': { name: 'Ehime', zh: '爱媛县', zhHant: '愛媛縣', local: '愛媛県' },
  'jp-39': { name: 'Kochi', zh: '高知县', zhHant: '高知縣', local: '高知県' },
  'jp-40': { name: 'Fukuoka', zh: '福冈县', zhHant: '福岡縣', local: '福岡県' },
  'jp-41': { name: 'Saga', zh: '佐贺县', zhHant: '佐賀縣', local: '佐賀県' },
  'jp-42': { name: 'Nagasaki', zh: '长崎县', zhHant: '長崎縣', local: '長崎県' },
  'jp-43': { name: 'Kumamoto', zh: '熊本县', zhHant: '熊本縣', local: '熊本県' },
  'jp-44': { name: 'Oita', zh: '大分县', zhHant: '大分縣', local: '大分県' },
  'jp-45': { name: 'Miyazaki', zh: '宫崎县', zhHant: '宮崎縣', local: '宮崎県' },
  'jp-46': { name: 'Kagoshima', zh: '鹿儿岛县', zhHant: '鹿兒島縣', local: '鹿児島県' },
  'jp-47': { name: 'Okinawa', zh: '冲绳县', zhHant: '沖繩縣', local: '沖縄県' },
};

const TOEI_SERVICE_TO_LIVE: Record<string, JpLiveLine> = {
  A: 'Asakusa',
  I: 'Mita',
  S: 'Shinjuku',
  E: 'Oedo',
  SA: 'Arakawa',
  NT: 'NipporiToneri',
};
export function toeiLiveLineOf(service: JpServiceLine): JpLiveLine | undefined {
  if (service.operator !== 'toei') return undefined;
  return service.code ? TOEI_SERVICE_TO_LIVE[service.code] : undefined;
}

export interface JpCore {
  index: JpRailIndex;
  operators: JpOperator[];
  lines: JpStatutoryLine[];
  stations: JpRailStation[];
  hubs: JpHub[];
  services: JpServiceLine[];
  through: JpThroughCorridor[];
  meta: Record<string, JpStationMeta>;
  schedules: JpScheduleIndex;
  access: JpAccessIndex;
  operatorById: Map<string, JpOperator>;
  lineById: Map<string, JpStatutoryLine>;
  stationById: Map<string, JpRailStation>;
  stationByDirectoryId: Map<string, JpRailStation>;
  hubById: Map<string, JpHub>;
  serviceById: Map<string, JpServiceLine>;
  servicesByStation: Map<string, JpServiceLine[]>;
  throughByService: Map<string, JpThroughCorridor[]>;
  indoorHubSet: Set<string>;
}

const cache = new Map<string, Promise<unknown>>();
function loadOnce<T>(key: string, fn: () => Promise<T>): Promise<T> {
  let pending = cache.get(key) as Promise<T> | undefined;
  if (!pending) {
    pending = fn().catch((err) => {
      cache.delete(key);
      throw err;
    });
    cache.set(key, pending);
  }
  return pending;
}

const readJp = <T>(path: string) => catalog<T>(location.origin, 'catalog/jp-rail/' + path);

export function buildJpCore(parts: {
  index: JpRailIndex;
  operators: JpOperator[];
  lines: JpStatutoryLine[];
  stations: JpRailStation[];
  hubs: JpHub[];
  services: JpServiceLine[];
  through: JpThroughCorridor[];
  meta: Record<string, JpStationMeta>;
  schedules: JpScheduleIndex;
  access: JpAccessIndex;
}): JpCore {
  const operatorById = new Map(parts.operators.map((o) => [o.id, o]));
  const lineById = new Map(parts.lines.map((l) => [l.id, l]));
  const stationById = new Map(parts.stations.map((s) => [s.id, s]));
  const stationByDirectoryId = new Map<string, JpRailStation>();
  for (const st of parts.stations) {
    if (st.directoryId) {
      const prev = stationByDirectoryId.get(st.directoryId);
      if (!prev || (st.ridership ?? 0) > (prev.ridership ?? 0)) stationByDirectoryId.set(st.directoryId, st);
    }
    if (st.directoryLinks) {
      for (const link of st.directoryLinks) {
        if (!stationByDirectoryId.has(link)) stationByDirectoryId.set(link, st);
      }
    }
  }
  const hubById = new Map(parts.hubs.map((h) => [h.id, h]));
  const serviceById = new Map(parts.services.map((s) => [s.id, s]));
  const servicesByStation = new Map<string, JpServiceLine[]>();
  for (const svc of parts.services) {
    for (const sid of svc.stops) {
      const list = servicesByStation.get(sid);
      if (list) list.push(svc);
      else servicesByStation.set(sid, [svc]);
    }
  }
  const throughByService = new Map<string, JpThroughCorridor[]>();
  for (const corr of parts.through) {
    for (const sid of corr.services) {
      const list = throughByService.get(sid);
      if (list) list.push(corr);
      else throughByService.set(sid, [corr]);
    }
  }
  return {
    ...parts,
    operatorById,
    lineById,
    stationById,
    stationByDirectoryId,
    hubById,
    serviceById,
    servicesByStation,
    throughByService,
    indoorHubSet: new Set(parts.access.indoorHubs),
  };
}

export function resolveJpStation(core: JpCore, id?: string): JpRailStation | undefined {
  if (!id) return undefined;
  return core.stationById.get(id) ?? core.stationByDirectoryId.get(id);
}

export function jpCore(): Promise<JpCore> {
  return loadOnce('core', async () => {
    const [index, operators, lines, stations, hubs, services, through, meta, schedules, access] = await Promise.all([
      readJp<JpRailIndex>('index.json'),
      readJp<JpOperator[]>('operators.json'),
      readJp<JpStatutoryLine[]>('lines.json'),
      readJp<JpRailStation[]>('stations.json'),
      readJp<JpHub[]>('hubs.json'),
      readJp<JpServiceLine[]>('network/services.json'),
      readJp<JpThroughCorridor[]>('network/through.json'),
      readJp<Record<string, JpStationMeta>>('network/station-meta.json'),
      readJp<JpScheduleIndex>('schedules/index.json'),
      readJp<JpAccessIndex>('access/index.json'),
    ]);
    return buildJpCore({ index, operators, lines, stations, hubs, services, through, meta, schedules, access });
  });
}

export const jpOverview = () => loadOnce('overview', () => readJp<JpRailOverview>('network/overview.json'));
export const jpNetwork = () => loadOnce('network', () => readJp<JpRailNetwork>('network/network.json'));
export const jpExits = () => loadOnce('exits', () => readJp<Record<string, JpExit[]>>('access/exits.json'));
export const jpWalks = () => loadOnce('walks', () => readJp<JpHubWalk[]>('access/walks.json'));
export const jpTrackCell = (file: string) =>
  loadOnce('cell:' + file, () => readJp<JpRailTrack[]>('network/' + file + '.json'));
export const jpServiceShapes = (shard: number) =>
  loadOnce('shapes:' + shard, () => readJp<Record<string, RailPoint[][]>>('network/service-shapes-' + shard + '.json'));
export const jpScheduleFeed = (id: string) =>
  loadOnce('sched:' + id, () => readJp<JpScheduleFeed>('schedules/' + id + '.json'));
export const jpFareTable = (id: string) => loadOnce('fare:' + id, () => readJp<JpFareTable>('fares/' + id + '.json'));

export async function jpLiveStatus(): Promise<JpStatusBoard> {
  const res = await request(new URL('/transit/jp/status', location.origin), {
    within: 6000,
    limit: 256 * 1024,
    redirects: 'refuse',
  });
  if (res.status !== 200) throw new Error('Live status unavailable');
  return res.json() as JpStatusBoard;
}

export async function jpLiveTrains(line: JpLiveLine): Promise<JpTrainBoard> {
  const res = await request(new URL('/transit/jp/trains/' + line, location.origin), {
    within: 6000,
    limit: 256 * 1024,
    redirects: 'refuse',
  });
  if (res.status !== 200) throw new Error('Live trains unavailable');
  return res.json() as JpTrainBoard;
}

/** Normalize Japanese katakana -> hiragana, lowercase ASCII, strip hyphens/spaces for code matching. */
export function normalizeJp(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s　\-・･ー]+/g, '');
}

export const jpCodePattern = /^[a-z]{1,3}[-]?\d{1,2}$/i;
export const jpTriggerPattern =
  /[\p{Script=Hiragana}\p{Script=Katakana}]|shinkansen|yamanote|toei|odakyu|keio|tokyu|hankyu|hanshin|kintetsu|meitetsu|keikyu|keisei|seibu|tobu|jr\s*(?:east|west|central|kyushu|shikoku|hokkaido)|新干线|新幹線|山手|都营|都營|东急|東急|阪急|近铁|近鐵|京王|小田急|京急|京成|日本铁路|日本鐵路|日本轨道|日本軌道/iu;

export function jpQuery(text: string): boolean {
  const q = text.trim();
  return jpCodePattern.test(q) || jpTriggerPattern.test(q);
}

function scoreMatch(query: string, candidates: (string | undefined)[]): number | undefined {
  const q = normalizeJp(query);
  if (!q) return undefined;
  let best: number | undefined;
  for (const raw of candidates) {
    if (!raw) continue;
    const c = normalizeJp(raw);
    if (!c) continue;
    const fit = c === q ? WHOLE : c.startsWith(q) ? START : c.includes(q) ? INSIDE : undefined;
    if (fit !== undefined && (best === undefined || fit < best)) best = fit;
  }
  return best;
}

export interface JpSearchResults {
  operators: JpOperator[];
  services: JpServiceLine[];
  hubs: JpHub[];
  stations: JpRailStation[];
}

export function searchJpRail(core: JpCore, raw: string, limit = 15): JpSearchResults {
  const q = normalizeJp(raw);
  if (!q) return { operators: [], services: [], hubs: [], stations: [] };
  const isCode = jpCodePattern.test(raw.trim());

  const opMatches: [number, JpOperator][] = [];
  for (const op of core.operators) {
    const fit = scoreMatch(q, [op.name, op.zh, op.zhHant, op.local, op.id]);
    if (fit !== undefined) opMatches.push([fit * 10000 - op.stations, op]);
  }
  opMatches.sort((a, b) => a[0] - b[0]);

  const svcMatches: [number, JpServiceLine][] = [];
  for (const svc of core.services) {
    const fit = scoreMatch(q, [svc.name, svc.zh, svc.zhHant, svc.local, svc.code]);
    if (fit !== undefined) svcMatches.push([fit * 10000 - svc.stops.length, svc]);
  }
  svcMatches.sort((a, b) => a[0] - b[0]);

  const hubMatches: [number, JpHub][] = [];
  for (const hub of core.hubs) {
    const fit = scoreMatch(q, [hub.name, hub.zh, hub.zhHant, hub.local]);
    if (fit !== undefined) hubMatches.push([fit * 10000 - hub.stations.length * 10, hub]);
  }
  hubMatches.sort((a, b) => a[0] - b[0]);

  const stMatches: [number, JpRailStation][] = [];
  for (const st of core.stations) {
    const m = core.meta[st.id];
    const codes = m?.codes ?? [];
    let fit: number | undefined;
    if (isCode) {
      if (codes.some((c) => normalizeJp(c) === q)) fit = WHOLE;
      else if (codes.some((c) => normalizeJp(c).startsWith(q))) fit = START;
    } else {
      fit = scoreMatch(q, [st.name, st.zh, st.zhHant, st.local, m?.kana, ...codes]);
    }
    if (fit !== undefined) {
      const rid = st.ridership ?? 0;
      stMatches.push([fit * 10_000_000 - rid, st]);
    }
  }
  stMatches.sort((a, b) => a[0] - b[0]);

  return {
    operators: opMatches.slice(0, limit).map(([, o]) => o),
    services: svcMatches.slice(0, limit).map(([, s]) => s),
    hubs: hubMatches.slice(0, limit).map(([, h]) => h),
    stations: stMatches.slice(0, limit).map(([, s]) => s),
  };
}

export async function jpRailHits(text: string): Promise<Hit[]> {
  const q = text.trim();
  if (q.length < 2) return [];
  const core = await jpCore();
  const hits: Hit[] = [];
  if (/^(?:japan rail|jp rail|日本铁路|日本鐵路|日本轨道|日本軌道|新幹線|新干线)$/i.test(q)) {
    hits.push({
      key: 'jp-rail-network',
      to: jpHome,
      subject: {
        jpRail: 'network',
        label: { name: 'Japan rail', zh: '日本轨道交通', zhHant: '日本軌道交通' },
        code: '176',
      },
      fit: WHOLE,
      weight: 4000,
    });
  }
  const found = searchJpRail(core, q, 6);
  for (const [i, op] of found.operators.entries()) {
    hits.push({
      key: 'jp-op:' + op.id,
      to: jpOperatorLink(op.id),
      subject: { jpRail: 'operator', label: op, local: op.local },
      fit: START,
      weight: 2500 - i * 10,
    });
  }
  for (const [i, svc] of found.services.entries()) {
    hits.push({
      key: 'jp-svc:' + svc.id,
      to: jpServiceLink(svc.id),
      subject: { jpRail: 'service', label: svc, code: svc.code, local: svc.local },
      fit: START,
      weight: 2400 - i * 10,
    });
  }
  for (const [i, hub] of found.hubs.entries()) {
    hits.push({
      key: 'jp-hub:' + hub.id,
      to: jpHubLink(hub.id),
      subject: { jpRail: 'hub', label: hub, local: hub.local },
      fit: WORD,
      weight: 2300 - i * 10,
    });
  }
  for (const [i, st] of found.stations.entries()) {
    const m = core.meta[st.id];
    const op = core.operatorById.get(st.operator);
    const code = m?.codes?.[0];
    hits.push({
      key: 'jp-st:' + st.id,
      to: jpStationLink(st.id),
      subject: { jpRail: 'station', label: st, code: code ?? op?.local, local: st.local },
      fit: jpCodePattern.test(q) ? WHOLE : AROUND,
      weight: 2200 - i * 10,
    });
  }
  return hits;
}

export function jstMinutesNow(now = Date.now()): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tokyo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(now));
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  const mins = h * 60 + m;
  return mins < 240 ? mins + 1440 : mins;
}

export function formatJstMin(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}

export interface JpDepartureRow {
  routeIdx: number;
  minutes: number;
  typeKey: string;
  destId: string;
  destName: string;
  destLocal: string;
  trainNo?: string;
}

export function jpStationCalendars(feed: JpScheduleFeed, stationId: string): number[] {
  const matchingStops = new Set(
    Object.entries(feed.stops)
      .filter(([, s]) => s.station === stationId)
      .map(([id]) => id),
  );
  if (!matchingStops.size) return [];
  const activeProfiles = new Set<number>();
  for (let pi = 0; pi < feed.profiles.length; pi++) {
    const prof = feed.profiles[pi];
    for (let i = 0; i < prof.length - 1; i++) {
      if (matchingStops.has(prof[i][0])) {
        activeProfiles.add(pi);
        break;
      }
    }
  }
  const active = new Set<number>();
  for (const run of feed.runs) {
    if (activeProfiles.has(run[2])) active.add(run[1]);
  }
  return [...active].sort((a, b) => {
    const ca = feed.calendars[a]?.id ?? '';
    const cb = feed.calendars[b]?.id ?? '';
    const rank = (id: string) => (/weekday/i.test(id) ? 0 : /saturdayholiday|daily/i.test(id) ? 1 : 2);
    return rank(ca) - rank(cb) || a - b;
  });
}

export function jpStationDepartures(feed: JpScheduleFeed, stationId: string, calIdx: number): JpDepartureRow[] {
  const matchingStops = new Set(
    Object.entries(feed.stops)
      .filter(([, s]) => s.station === stationId)
      .map(([id]) => id),
  );
  if (!matchingStops.size) return [];

  // Map profileIdx -> stop offset at this station (skip final alighting stop where dep == last stop)
  const profileOffsets = new Map<number, number[]>();
  for (let pi = 0; pi < feed.profiles.length; pi++) {
    const prof = feed.profiles[pi];
    for (let i = 0; i < prof.length - 1; i++) {
      if (matchingStops.has(prof[i][0])) {
        const list = profileOffsets.get(pi);
        if (list) list.push(prof[i][2]);
        else profileOffsets.set(pi, [prof[i][2]]);
      }
    }
  }

  const out: JpDepartureRow[] = [];
  for (const run of feed.runs) {
    if (run[1] !== calIdx) continue;
    const offsets = profileOffsets.get(run[2]);
    if (!offsets) continue;
    const destId = run[5];
    const destObj = feed.stops[destId] ?? feed.externalDestinations?.[destId];
    const destName = destObj?.name ?? destId;
    const destLocal = destObj?.local ?? destId;
    for (const off of offsets) {
      out.push({
        routeIdx: run[0],
        minutes: run[3] + off,
        typeKey: run[4],
        destId,
        destName,
        destLocal,
        trainNo: run[6],
      });
    }
  }
  out.sort((a, b) => a.minutes - b.minutes || a.routeIdx - b.routeIdx);
  return out;
}

export function jpLookupFare(
  table: JpFareTable,
  fromStopId: string,
  toStopId: string,
): { ticket: number; ic?: number; childTicket?: number; childIc?: number } | undefined {
  if (table.flat) {
    const [ticket, ic, childTicket, childIc] = table.flat;
    return { ticket, ic, childTicket, childIc };
  }
  const fi = table.stopZones ? table.stopZones[fromStopId] : table.keys.indexOf(fromStopId);
  const ti = table.stopZones ? table.stopZones[toStopId] : table.keys.indexOf(toStopId);
  if (fi === undefined || ti === undefined || fi < 0 || ti < 0) return undefined;
  const row = table.pairs[fi]?.find(([dest]) => dest === ti);
  if (!row) return undefined;
  return { ticket: row[1], ic: row[2], childTicket: row[3], childIc: row[4] };
}

export interface JpRouteLeg {
  kind: 'ride' | 'walk';
  from: string;
  to: string;
  minutes: number;
  distanceKm?: number;
  metres?: number;
  serviceId?: string;
  operatorId?: string;
  mode?: JpRailMode;
  color?: string;
  stops?: string[];
  separateGates?: boolean;
  stepFree?: boolean;
  indoor?: boolean;
  surcharge?: boolean;
  throughCorridor?: string;
  evidence?: 'live' | 'schedule' | 'topology';
}

export interface JpRoutePlan {
  from: string;
  to: string;
  totalMinutes: number;
  transfers: number;
  separateGateCount: number;
  hasSurcharge: boolean;
  legs: JpRouteLeg[];
}

const MODE_SPEED_KMH: Record<JpRailMode, number> = {
  shinkansen: 215,
  rail: 52,
  subway: 34,
  monorail: 36,
  agt: 34,
  maglev: 45,
  tram: 18,
  funicular: 14,
};

interface GraphEdge {
  to: string;
  cost: number;
  minutes: number;
  kind: 'ride' | 'walk';
  serviceId?: string;
  walk?: JpHubWalk;
}

const graphCache = new WeakMap<JpCore, Map<string, GraphEdge[]>>();

function buildRouteGraph(core: JpCore, walks: JpHubWalk[]): Map<string, GraphEdge[]> {
  const cached = graphCache.get(core);
  if (cached) return cached;
  const adj = new Map<string, GraphEdge[]>();
  const add = (from: string, edge: GraphEdge) => {
    const list = adj.get(from);
    if (list) list.push(edge);
    else adj.set(from, [edge]);
  };

  for (const svc of core.services) {
    if (svc.mode === 'shinkansen') continue;
    const speed = MODE_SPEED_KMH[svc.mode] ?? 40;
    for (let i = 0; i < svc.stops.length - 1; i++) {
      const a = svc.stops[i];
      const b = svc.stops[i + 1];
      const sa = core.stationById.get(a);
      const sb = core.stationById.get(b);
      if (!sa || !sb || a === b) continue;
      const dist = kilometers(sa.position, sb.position);
      const mins = Math.max(1.2, (dist / speed) * 60 + 0.7);
      add(a, { to: b, cost: mins, minutes: mins, kind: 'ride', serviceId: svc.id });
      add(b, { to: a, cost: mins, minutes: mins, kind: 'ride', serviceId: svc.id });
    }
  }

  // Also include complete MLIT statutory lines (ensures full unbroken Shinkansen & regional rail continuity)
  for (const ln of core.lines) {
    const speed = MODE_SPEED_KMH[ln.mode] ?? 40;
    for (let i = 0; i < ln.stations.length - 1; i++) {
      const a = ln.stations[i];
      const b = ln.stations[i + 1];
      const sa = core.stationById.get(a);
      const sb = core.stationById.get(b);
      if (!sa || !sb || a === b) continue;
      const dist = kilometers(sa.position, sb.position);
      const mins = Math.max(1.2, (dist / speed) * 60 + (ln.mode === 'shinkansen' ? 1.5 : 0.7));
      // Slight preference (+0.15) for OSM passenger service systems when both exist at the same speed
      const cost = mins + (ln.mode === 'shinkansen' ? 0 : 0.15);
      add(a, { to: b, cost, minutes: mins, kind: 'ride', serviceId: ln.id });
      add(b, { to: a, cost, minutes: mins, kind: 'ride', serviceId: ln.id });
    }
  }

  for (const w of walks) {
    const penalty = w.separateGates ? 6 : 3;
    add(w.from, { to: w.to, cost: w.minutes + penalty, minutes: w.minutes, kind: 'walk', walk: w });
    add(w.to, { to: w.from, cost: w.minutes + penalty, minutes: w.minutes, kind: 'walk', walk: w });
  }

  graphCache.set(core, adj);
  return adj;
}

export function planJpJourney(core: JpCore, walks: JpHubWalk[], fromId: string, toId: string): JpRoutePlan | undefined {
  if (fromId === toId || !core.stationById.has(fromId) || !core.stationById.has(toId)) return undefined;
  const adj = buildRouteGraph(core, walks);

  // State key: stationId + '|' + currentServiceId (so staying on same service or through-corridor avoids transfer cost!)
  interface State {
    key: string;
    station: string;
    service: string;
    cost: number;
  }
  const dist = new Map<string, number>();
  const prev = new Map<string, { fromKey: string; edge: GraphEdge }>();
  const startKey = fromId + '|';
  dist.set(startKey, 0);
  const heap: State[] = [{ key: startKey, station: fromId, service: '', cost: 0 }];

  const pushHeap = (item: State) => {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p].cost <= heap[i].cost) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const popHeap = (): State | undefined => {
    if (!heap.length) return undefined;
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      while (true) {
        let best = i;
        const l = i * 2 + 1;
        const r = i * 2 + 2;
        if (l < heap.length && heap[l].cost < heap[best].cost) best = l;
        if (r < heap.length && heap[r].cost < heap[best].cost) best = r;
        if (best === i) break;
        [heap[i], heap[best]] = [heap[best], heap[i]];
        i = best;
      }
    }
    return top;
  };

  let endKey: string | undefined;
  let expanded = 0;
  while (heap.length && expanded < 120_000) {
    const cur = popHeap()!;
    if (cur.cost > (dist.get(cur.key) ?? Infinity)) continue;
    if (cur.station === toId) {
      endKey = cur.key;
      break;
    }
    expanded++;
    const edges = adj.get(cur.station);
    if (!edges) continue;
    for (const edge of edges) {
      const nextSvc = edge.kind === 'ride' ? (edge.serviceId ?? '') : '';
      let extra = 0;
      if (edge.kind === 'ride' && cur.service && cur.service !== nextSvc) {
        const curCorrs = core.throughByService.get(cur.service);
        const sharesThrough = curCorrs?.some((c) => c.services.includes(nextSvc));
        extra = sharesThrough ? 1 : 5;
      }
      const ncost = cur.cost + edge.cost + extra;
      const nkey = edge.to + '|' + nextSvc;
      if (ncost < (dist.get(nkey) ?? Infinity)) {
        dist.set(nkey, ncost);
        prev.set(nkey, { fromKey: cur.key, edge });
        pushHeap({ key: nkey, station: edge.to, service: nextSvc, cost: ncost });
      }
    }
  }
  if (!endKey) return undefined;

  // Reconstruct raw edges
  const steps: { from: string; edge: GraphEdge }[] = [];
  let k = endKey;
  while (k !== startKey) {
    const p = prev.get(k);
    if (!p) return undefined;
    steps.push({ from: p.fromKey.split('|')[0], edge: p.edge });
    k = p.fromKey;
  }
  steps.reverse();

  // Merge consecutive edges on the same service into clean legs
  const legs: JpRouteLeg[] = [];
  for (const step of steps) {
    const { from, edge } = step;
    if (edge.kind === 'walk' && edge.walk) {
      legs.push({
        kind: 'walk',
        from,
        to: edge.to,
        minutes: edge.walk.minutes,
        metres: edge.walk.metres,
        separateGates: edge.walk.separateGates,
        stepFree: edge.walk.stepFree,
        indoor: edge.walk.indoor,
      });
      continue;
    }
    const svc = edge.serviceId ? core.serviceById.get(edge.serviceId) : undefined;
    const stat = !svc && edge.serviceId ? core.lineById.get(edge.serviceId) : undefined;
    const lineObj = svc ?? stat;
    const prevLeg = legs.at(-1);
    const sa = core.stationById.get(from);
    const sb = core.stationById.get(edge.to);
    const segKm = sa && sb ? kilometers(sa.position, sb.position) : 0;
    if (prevLeg && prevLeg.kind === 'ride' && prevLeg.serviceId === edge.serviceId) {
      prevLeg.to = edge.to;
      prevLeg.minutes += edge.minutes;
      prevLeg.distanceKm = (prevLeg.distanceKm ?? 0) + segKm;
      prevLeg.stops?.push(edge.to);
    } else {
      const op = lineObj ? core.operatorById.get(lineObj.operator) : undefined;
      legs.push({
        kind: 'ride',
        from,
        to: edge.to,
        minutes: edge.minutes,
        distanceKm: segKm,
        serviceId: edge.serviceId,
        operatorId: lineObj?.operator,
        mode: lineObj?.mode,
        color: lineObj?.color,
        stops: [from, edge.to],
        surcharge: lineObj?.mode === 'shinkansen',
        evidence: op?.evidence ?? 'topology',
      });
    }
  }

  // Mark consecutive ride legs that share a through-running corridor, and round minutes
  let totalMinutes = 0;
  let rideLegs = 0;
  let separateGateCount = 0;
  let hasSurcharge = false;
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i];
    leg.minutes = Math.max(1, Math.round(leg.minutes));
    if (leg.distanceKm !== undefined) leg.distanceKm = Math.round(leg.distanceKm * 10) / 10;
    totalMinutes += leg.minutes;
    if (leg.kind === 'ride') {
      rideLegs++;
      if (leg.surcharge) hasSurcharge = true;
      const next = legs[i + 1];
      if (next?.kind === 'ride' && leg.serviceId && next.serviceId) {
        const shared = core.throughByService.get(leg.serviceId)?.find((c) => c.services.includes(next.serviceId!));
        if (shared) {
          leg.throughCorridor = shared.id;
          next.throughCorridor = shared.id;
        } else if (leg.operatorId !== next.operatorId) {
          separateGateCount++;
        }
      }
    } else if (leg.separateGates) {
      separateGateCount++;
    }
  }

  return {
    from: fromId,
    to: toId,
    totalMinutes,
    transfers: Math.max(0, rideLegs - 1),
    separateGateCount,
    hasSurcharge,
    legs,
  };
}
