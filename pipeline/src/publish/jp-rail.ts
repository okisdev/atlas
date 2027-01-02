import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { isDate, isTimezone } from '../directory/validation.ts';
import type { JpRailDirectory, JpRailIndex, Station } from '../formats.ts';
import { data } from '../paths.ts';

const insideJapan = ([lng, lat]: [number, number]) => lng >= 122 && lng <= 154 && lat >= 20 && lat <= 46;

export function jpRailFiles(stations: Station[]) {
  const files = new Map<string, string>();
  const dir: JpRailDirectory = JSON.parse(
    gunzipSync(readFileSync(join(data, 'generated/jp-rail/directory.json.gz')), {
      maxOutputLength: 14 * 1024 * 1024,
    }).toString(),
  );

  if (
    !isDate(dir.version) ||
    !isTimezone(dir.timezone) ||
    !dir.sources.length ||
    dir.sources.some((s) => !/^[a-f0-9]{64}$/.test(s.sha256)) ||
    dir.operators.length < 150 ||
    dir.lines.length < 550 ||
    dir.stations.length < 9000
  )
    throw new Error('Invalid Japan rail directory');

  const jpDirectoryIds = new Set(stations.filter((s) => s.region === 'jp').map((s) => s.id));
  const operatorIds = new Set<string>();
  for (const op of dir.operators) {
    if (!op.id || !op.name || !op.local || operatorIds.has(op.id) || !op.modes.length)
      throw new Error('Invalid Japan rail operator ' + op.id);
    operatorIds.add(op.id);
  }

  const lineIds = new Set<string>();
  for (const line of dir.lines) {
    if (!line.id || !line.local || lineIds.has(line.id) || !operatorIds.has(line.operator) || line.lengthKm < 0)
      throw new Error('Invalid Japan rail statutory line ' + line.id);
    lineIds.add(line.id);
  }

  const stationIds = new Set<string>();
  const prefStats = new Map<string, { stations: number; operators: Set<string> }>();
  let matchedDirectory = 0;
  let withRidership = 0;

  for (const st of dir.stations) {
    if (
      !st.id ||
      !st.local ||
      stationIds.has(st.id) ||
      !operatorIds.has(st.operator) ||
      !insideJapan(st.position) ||
      !/^jp-(0[1-9]|[1-3]\d|4[0-7])$/.test(st.prefecture) ||
      !st.n02Codes.length ||
      !st.lines.length ||
      st.lines.some((ref) => !lineIds.has(ref.line) || !operatorIds.has(ref.operator))
    )
      throw new Error('Invalid Japan rail station ' + st.id);
    if (st.directoryId) {
      if (!jpDirectoryIds.has(st.directoryId)) throw new Error('Unknown JP directory ID ' + st.directoryId);
      matchedDirectory++;
    }
    if (st.directoryLinks?.some((id) => !jpDirectoryIds.has(id)))
      throw new Error('Unknown JP directory link on ' + st.id);
    if (st.ridership !== undefined) {
      if (!Number.isInteger(st.ridership) || st.ridership < 0) throw new Error('Invalid ridership on ' + st.id);
      withRidership++;
    }
    stationIds.add(st.id);
    const stat = prefStats.get(st.prefecture) ?? { stations: 0, operators: new Set<string>() };
    stat.stations++;
    stat.operators.add(st.operator);
    prefStats.set(st.prefecture, stat);
  }

  for (const line of dir.lines) {
    if (line.stations.some((id) => !stationIds.has(id)))
      throw new Error('Unknown station on Japan rail line ' + line.id);
  }

  const hubIds = new Set<string>();
  for (const hub of dir.hubs) {
    if (
      !hub.id ||
      hubIds.has(hub.id) ||
      !insideJapan(hub.position) ||
      hub.stations.length < 2 ||
      hub.stations.some((id) => !stationIds.has(id)) ||
      hub.operators.some((id) => !operatorIds.has(id))
    )
      throw new Error('Invalid Japan rail hub ' + hub.id);
    hubIds.add(hub.id);
  }

  const index: JpRailIndex = {
    version: dir.version,
    timezone: dir.timezone,
    sources: dir.sources,
    counts: {
      operators: dir.operators.length,
      lines: dir.lines.length,
      stations: dir.stations.length,
      hubs: dir.hubs.length,
      matchedDirectory,
      withRidership,
    },
    prefectures: Object.fromEntries(
      [...prefStats.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([pref, stat]) => [pref, { stations: stat.stations, operators: stat.operators.size }]),
    ),
  };

  files.set('catalog/jp-rail/index.json', JSON.stringify(index));
  files.set('catalog/jp-rail/operators.json', JSON.stringify(dir.operators));
  files.set('catalog/jp-rail/lines.json', JSON.stringify(dir.lines));
  files.set('catalog/jp-rail/stations.json', JSON.stringify(dir.stations));
  files.set('catalog/jp-rail/hubs.json', JSON.stringify(dir.hubs));
  return files;
}
