export interface TrainCall {
  platform: string;
  line: string;
  destination: string;
  zh?: string;
  time?: number;
  label?: string;
  labelZh?: string;
  length?: number;
  via?: string;
  special?: boolean;
  remark?: string;
  remarkZh?: string;
  departure: boolean;
  stopped?: boolean;
}
export interface TrainBoard {
  updated: number;
  rows: TrainCall[];
  delayed: boolean;
  message?: string;
  unknown?: boolean;
}
function timestamp(raw: unknown) {
  if (typeof raw !== 'string' || !/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d$/.test(raw)) return NaN;
  return Date.parse(raw.replace(' ', 'T') + '+08:00');
}
const string = (x: unknown) => (typeof x === 'string' ? x.trim().slice(0, 500) : '');
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid MTR board');
  return value as Record<string, unknown>;
}
function list(value: unknown) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 80) throw new Error('Invalid MTR list');
  return value.map(object);
}
export function trainBoard(key: string, raw: unknown, now: number): TrainBoard {
  const input = object(raw);
  const updated = timestamp(input.sys_time ?? input.system_time ?? input.timestamp);
  if (!Number.isFinite(updated) || updated > now + 15000 || now - updated > 45000) throw new Error('Expired board');
  const rows: TrainCall[] = [];
  const board: TrainBoard = { updated, rows, delayed: input.isdelay === 'Y' || input.Isdelay === 'Y' };
  if (input.status === 0) {
    if (input.error && object(input.error).errorCode === 'NT-204') return { ...board, unknown: true };
    if (input.url && string(input.message)) return { ...board, message: string(input.message) };
    throw new Error('Unavailable train service');
  }
  if (input.status !== 1) return { ...board, unknown: true };
  if (key.startsWith('LR-')) {
    if (!Array.isArray(input.platform_list)) throw new Error('Missing platforms');
    for (const p of list(input.platform_list)) {
      const platform = typeof p.platform_id === 'number' ? String(p.platform_id) : string(p.platform_id);
      if (!/^\d{1,2}$/.test(platform)) throw new Error('Invalid platform');
      for (const row of list(p.route_list)) {
        const special = row.special === 1;
        const line = string(special ? row.additionalInfo1 : row.route_no);
        const label = string(row.time_en);
        const mins = label.match(/^(\d+)\s*min/i)?.[1];
        if (!line || !label || !string(row.dest_en)) throw new Error('Missing Light Rail service');
        rows.push({
          line,
          platform,
          destination: string(row.dest_en),
          zh: string(row.dest_ch),
          special,
          remark: string(row.routeRemarkEng2),
          remarkZh: string(row.routeRemarkChi2),
          length: row.train_length === 1 || row.train_length === 2 ? row.train_length : undefined,
          departure: row.arrival_departure === 'D',
          time: mins ? updated + Number(mins) * 60000 : undefined,
          label,
          labelZh: string(row.time_ch),
          stopped: row.stop === 1,
        });
      }
    }
  } else {
    const train = object(object(input.data)[key]);
    const listTime = timestamp(train.curr_time ?? input.curr_time);
    if (!Number.isFinite(listTime) || Math.abs(now - listTime) > 45000) throw new Error('Old predictions');
    board.updated = Math.min(updated, listTime);
    if (train.UP === undefined && train.DOWN === undefined) throw new Error('Missing directions');
    for (const r of [...list(train.UP), ...list(train.DOWN)]) {
      const time = timestamp(r.time),
        destination = string(r.dest),
        platform = typeof r.plat === 'number' ? String(r.plat) : string(r.plat);
      if (!/^[A-Z]{3}$/.test(destination) || !platform || !Number.isFinite(time) || time > now + 86400000)
        throw new Error('Invalid prediction');
      if (time < now - 30000) continue;
      rows.push({
        line: key.split('-')[0],
        platform,
        destination,
        time,
        via: r.route === 'RAC' ? 'RAC' : undefined,
        departure: (r.timeType ?? r.timetype) === 'D',
      });
    }
  }
  rows.sort((a, b) => a.platform.localeCompare(b.platform, 'en', { numeric: true }) || (a.time ?? 0) - (b.time ?? 0));
  return board;
}

export function railNotices(xml: string, now: number) {
  if (!/<list(?:\s[^>]*)?>[\s\S]*<\/list>|<list[^>]*\/>/.test(xml)) throw new Error('Invalid traffic news');
  const notices = [];
  for (const [, message] of xml.matchAll(/<message>([\s\S]*?)<\/message>/g)) {
    const tag = (key: string) =>
      string(new RegExp('<' + key + '>([^<]+)</' + key + '>').exec(message)?.[1]).replaceAll('&amp;', '&');
    const en = tag('CONTENT_EN'),
      zh = tag('CONTENT_CN'),
      published = timestamp(tag('ANNOUNCEMENT_DATE'));
    if (
      !/\bMTR\b|Light Rail|East Rail Line|Airport Express (?:Line|train)|Hong Kong Tramways/i.test(en) &&
      !/(港鐵|港铁|輕鐵|轻铁|鐵路服務|鐵路綫|電車服務)/.test(zh)
    )
      continue;
    if (!Number.isFinite(published) || now - published > 86400000 || published > now + 60000) continue;
    notices.push({ en, zh, published });
  }
  return notices.slice(0, 10);
}
