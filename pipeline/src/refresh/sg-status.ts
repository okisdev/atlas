import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { replace } from '@okisdev/foundation/node';
import type { TransitStatus } from '../formats.ts';
import { data } from '../paths.ts';
import { isText } from '../directory/validation.ts';

function field(value: unknown) {
  if (!isText(value) || value.length > 500) throw new Error('Invalid transport update');
  return value;
}
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid observation');
  return value as Record<string, unknown>;
}

export function observations(input: unknown, now: number): TransitStatus {
  const { updated, alerts, crowding, lifts } = record(input);
  const timestamp = Date.parse(field(updated));
  if (!Number.isFinite(timestamp) || timestamp > now || now - timestamp > 600000)
    throw new Error('Expired transport update');
  const status: TransitStatus = { updated: timestamp, alerts: [], lifts: [], crowds: [] };
  if (alerts) {
    const { Message, AffectedSegments } = record(record(alerts).value);
    if (!Array.isArray(Message) || !Array.isArray(AffectedSegments)) throw new Error('Invalid status');
    const lines = AffectedSegments.map((x) => field(record(x).Line));
    status.alerts = Message.map((item) => ({ lines, text: field(record(item).Content) }));
  }
  if (crowding) {
    const rows = record(crowding).value;
    if (!Array.isArray(rows)) throw new Error('Missing crowd measurements');
    for (const row of rows) {
      const { StartTime, EndTime, CrowdLevel, Station } = record(row);
      const start = Date.parse(field(StartTime)),
        until = Date.parse(field(EndTime));
      if (!(start <= now && now < until && until - start <= 1800000)) continue;
      const level = ({ l: 'low', m: 'medium', h: 'high' } as const)[field(CrowdLevel).toLowerCase() as 'l' | 'm' | 'h'];
      if (level) status.crowds.push({ station: field(Station), level, until });
    }
  }
  if (lifts) {
    const rows = record(lifts).value;
    if (!Array.isArray(rows)) throw new Error('Unresolved lift status');
    status.lifts = rows.map((item) => ({
      station: field(record(item).StationCode),
      text: field(record(item).LiftDesc),
    }));
  }
  if (!alerts && !crowding && !lifts) throw new Error('Missing observations');
  return status;
}
if (import.meta.main) {
  const file = process.argv[2];
  if (!file || statSync(file).size > 4 * 1024 * 1024) throw new Error('Expected an exported status file');
  const result = observations(JSON.parse(readFileSync(file, 'utf8')), Date.now());
  await replace(join(data, 'generated/transit/sg/status.json'), JSON.stringify(result));
}
