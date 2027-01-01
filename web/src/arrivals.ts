export interface BusArrival {
  line: string;
  destination: string;
  visit: number;
  monitored: boolean;
  time: number;
  position?: [number, number];
  load?: 'SEA' | 'SDA' | 'LSD';
  type?: 'SD' | 'DD' | 'BD';
  accessible: boolean;
}
export interface ArrivalBoard {
  stop: string;
  updated: number;
  rows: BusArrival[];
}

export function arrivalBoard(stop: string, raw: unknown, now: number): ArrivalBoard {
  if (!raw || typeof raw !== 'object' || !('services' in raw) || !Array.isArray(raw.services))
    throw new Error('Missing services');
  const rows: BusArrival[] = [];
  let supplied = false;
  for (const service of raw.services) {
    if (!/^[a-z0-9]{1,8}$/i.test(service?.no ?? '')) throw new Error('Invalid service');
    for (const item of [service.next, service.next2 ?? service.subsequent, service.next3]) {
      if (!item?.time) continue;
      supplied = true;
      const time = Date.parse(item.time);
      if (!Number.isFinite(time) || time < now - 60000 || time > now + 4 * 3600000) continue;
      const monitored = item.monitored === 1;
      const position: [number, number] | undefined =
        monitored &&
        Number.isFinite(item.lng) &&
        Number.isFinite(item.lat) &&
        item.lng >= 103.4 &&
        item.lng <= 104.3 &&
        item.lat >= 1.1 &&
        item.lat <= 1.7
          ? [item.lng, item.lat]
          : undefined;
      rows.push({
        line: String(service.no),
        destination: /^\d{5}$/.test(item.destination_code) ? String(item.destination_code) : '',
        visit: Number(item.visit_number) === 2 ? 2 : 1,
        monitored,
        time,
        position,
        load: ['SEA', 'SDA', 'LSD'].includes(item.load) ? item.load : undefined,
        type: ['SD', 'DD', 'BD'].includes(item.type) ? item.type : undefined,
        accessible: item.feature === 'WAB',
      });
    }
  }
  if (supplied && !rows.length) throw new Error('Expired arrivals');
  return { stop, updated: now, rows: rows.sort((a, b) => a.time - b.time) };
}
