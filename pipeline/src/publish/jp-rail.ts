import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { isDate, isTimezone } from '../directory/validation.ts';
import type {
  IndoorGraph,
  JpAccessIndex,
  JpExit,
  JpFareTable,
  JpHubWalk,
  JpRailDirectory,
  JpRailIndex,
  JpRailNetwork,
  JpScheduleFeed,
  JpScheduleIndex,
  JpServiceLine,
  JpStationMeta,
  JpThroughCorridor,
  Station,
  StationPlan,
} from '../formats.ts';
import { data } from '../paths.ts';

const insideJapan = ([lng, lat]: [number, number]) => lng >= 122 && lng <= 154 && lat >= 20 && lat <= 46;

function readGz<T>(filePath: string): T {
  return JSON.parse(gunzipSync(readFileSync(filePath), { maxOutputLength: 14 * 1024 * 1024 }).toString()) as T;
}

export function jpRailFiles(stations: Station[]) {
  const files = new Map<string, string>();
  const dir = readGz<JpRailDirectory>(join(data, 'generated/jp-rail/directory.json.gz'));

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

  const sources = [...dir.sources];
  const counts: JpRailIndex['counts'] = {
    operators: dir.operators.length,
    lines: dir.lines.length,
    stations: dir.stations.length,
    hubs: dir.hubs.length,
    matchedDirectory,
    withRidership,
  };

  // Independent ODbL 1.0 physical track, service, through-running & station-meta layer
  const netDir = join(data, 'generated/jp-rail/network');
  if (existsSync(join(netDir, 'network.json.gz'))) {
    const net = readGz<JpRailNetwork>(join(netDir, 'network.json.gz'));
    const services = readGz<JpServiceLine[]>(join(netDir, 'services.json.gz'));
    const through = readGz<JpThroughCorridor[]>(join(netDir, 'through.json.gz'));
    const meta = readGz<Record<string, JpStationMeta>>(join(netDir, 'station-meta.json.gz'));

    if (
      !isDate(net.date) ||
      !/^[a-f0-9]{64}$/.test(net.sha256) ||
      !net.cells.length ||
      net.tracks !== net.cells.reduce((sum, cell) => sum + cell.total, 0) ||
      net.tracks < 80000
    )
      throw new Error('Invalid Japan rail physical network');

    const serviceIds = new Set<string>();
    for (const s of services) {
      if (
        !s.id ||
        serviceIds.has(s.id) ||
        !operatorIds.has(s.operator) ||
        s.stops.length < 2 ||
        s.stops.some((id) => !stationIds.has(id)) ||
        s.statutoryLines.some((id) => !lineIds.has(id)) ||
        s.shapeShard < 0 ||
        s.shapeShard > 15
      )
        throw new Error('Invalid Japan passenger service ' + s.id);
      serviceIds.add(s.id);
    }
    for (const corr of through) {
      if (
        !corr.id ||
        corr.operators.some((id) => !operatorIds.has(id)) ||
        corr.services.some((id) => !serviceIds.has(id))
      )
        throw new Error('Invalid Japan through-running corridor ' + corr.id);
    }
    for (const sid of Object.keys(meta)) {
      if (!stationIds.has(sid)) throw new Error('Unknown station in Japan station-meta ' + sid);
    }

    for (const entry of readdirSync(netDir).sort()) {
      if (!/^[a-z]+(-[a-z0-9]+)*\.json\.gz$/.test(entry)) throw new Error('Unexpected Japan network file ' + entry);
      const raw = gunzipSync(readFileSync(join(netDir, entry)), { maxOutputLength: 14 * 1024 * 1024 }).toString();
      files.set('catalog/jp-rail/network/' + entry.slice(0, -3), raw);
    }

    sources.push({
      name: 'Geofabrik Japan OpenStreetMap Extract',
      edition: net.date,
      sha256: net.sha256,
      license: 'ODbL 1.0 (separate derived database in catalog/jp-rail/network)',
    });
    counts.services = services.length;
    counts.tracks = net.tracks;
    counts.cells = net.cells.length;
    counts.stationCodes = Object.values(meta).filter((m) => m.codes?.length).length;
    counts.stationKana = Object.values(meta).filter((m) => Boolean(m.kana)).length;
    counts.throughLinks = through.length;
  }

  // Open CC BY / CC0 schedules & fares (Toei ODPT + verified GTFS-JP rail/tram/DMV feeds)
  const schedDir = join(data, 'generated/jp-rail/schedules');
  const fareDir = join(data, 'generated/jp-rail/fares');
  if (existsSync(join(schedDir, 'index.json.gz'))) {
    const schedIndex = readGz<JpScheduleIndex>(join(schedDir, 'index.json.gz'));
    if (
      !isDate(schedIndex.version) ||
      !isTimezone(schedIndex.timezone) ||
      !schedIndex.feeds.length ||
      schedIndex.feeds.some((f) => !operatorIds.has(f.operator) || !/^[a-f0-9]{64}$/.test(f.sha256) || f.trips < 1)
    )
      throw new Error('Invalid Japan rail schedule index');

    for (const sid of Object.keys(schedIndex.byStation)) {
      if (!stationIds.has(sid)) throw new Error('Unknown station in Japan schedule index ' + sid);
    }
    for (const opId of Object.keys(schedIndex.byOperator)) {
      if (!operatorIds.has(opId)) throw new Error('Unknown operator in Japan schedule index ' + opId);
    }

    let totalTrips = 0;
    let fareFeeds = 0;
    let farePairs = 0;
    for (const meta of schedIndex.feeds) {
      const feedPath = join(schedDir, meta.file + '.gz');
      if (!existsSync(feedPath)) throw new Error('Missing Japan schedule feed ' + meta.file);
      const feedRaw = gunzipSync(readFileSync(feedPath), { maxOutputLength: 14 * 1024 * 1024 }).toString();
      const feed = JSON.parse(feedRaw) as JpScheduleFeed;
      if (
        feed.id !== meta.id ||
        feed.operator !== meta.operator ||
        feed.runs.length !== meta.trips ||
        !feed.calendars.length ||
        !feed.routes.length ||
        !feed.profiles.length
      )
        throw new Error('Invalid Japan schedule feed ' + meta.id);
      for (const st of Object.values(feed.stops)) {
        if (st.station && !stationIds.has(st.station))
          throw new Error('Unknown station in Japan schedule feed ' + meta.id + ': ' + st.station);
      }
      files.set('catalog/jp-rail/schedules/' + meta.file, feedRaw);
      totalTrips += feed.runs.length;

      if (meta.fareFile) {
        const farePath = join(fareDir, meta.fareFile + '.gz');
        if (!existsSync(farePath)) throw new Error('Missing Japan fare file ' + meta.fareFile);
        const fareRaw = gunzipSync(readFileSync(farePath), { maxOutputLength: 14 * 1024 * 1024 }).toString();
        const fares = JSON.parse(fareRaw) as JpFareTable;
        if (fares.feed !== meta.id || fares.operator !== meta.operator || fares.currency !== 'JPY')
          throw new Error('Invalid Japan fare table ' + meta.id);
        files.set('catalog/jp-rail/fares/' + meta.fareFile, fareRaw);
        fareFeeds++;
        farePairs += meta.fares;
      }
    }

    files.set('catalog/jp-rail/schedules/index.json', JSON.stringify(schedIndex));
    sources.push({
      name: 'ODPT Toei Public API & GTFS Data Repository Japan Open Rail Feeds',
      edition: schedIndex.version,
      sha256: schedIndex.feeds[0].sha256,
      license: 'Per-feed open licenses (CC BY 4.0 / CC0 1.0 / CC BY 2.1 JP) in catalog/jp-rail/schedules/index.json',
    });
    counts.scheduledFeeds = schedIndex.feeds.length;
    counts.scheduledStations = Object.keys(schedIndex.byStation).length;
    counts.scheduledTrips = totalTrips;
    counts.fareFeeds = fareFeeds;
    counts.farePairs = farePairs;
    counts.liveLines = schedIndex.feeds.some((f) => f.id === 'toei') ? 6 : 0;
  }

  // Independent ODbL 1.0 nationwide exits, 401-hub transfer walks & mega-hub indoor maps
  const accessDir = join(data, 'generated/jp-rail/access');
  if (existsSync(join(accessDir, 'index.json.gz'))) {
    const access = readGz<JpAccessIndex>(join(accessDir, 'index.json.gz'));
    const exits = readGz<Record<string, JpExit[]>>(join(accessDir, 'exits.json.gz'));
    const walks = readGz<JpHubWalk[]>(join(accessDir, 'walks.json.gz'));
    if (!isDate(access.date) || !/^[a-f0-9]{64}$/.test(access.sha256) || access.exits < 4000 || access.walks < 400)
      throw new Error('Invalid Japan rail access index');

    for (const sid of Object.keys(exits)) {
      if (!stationIds.has(sid)) throw new Error('Unknown station in Japan rail exits ' + sid);
    }
    for (const w of walks) {
      if (!stationIds.has(w.from) || !stationIds.has(w.to) || !hubIds.has(w.hub) || w.metres < 1)
        throw new Error('Invalid Japan hub walk ' + w.hub);
    }
    for (const hid of access.indoorHubs) {
      if (!hubIds.has(hid)) throw new Error('Unknown indoor hub ' + hid);
      const raw = gunzipSync(readFileSync(join(accessDir, 'indoor', hid + '.json.gz')), {
        maxOutputLength: 14 * 1024 * 1024,
      }).toString();
      const plan = JSON.parse(raw) as StationPlan;
      if (plan.station !== hid || !plan.floors.length) throw new Error('Invalid Japan indoor plan ' + hid);
      files.set('catalog/jp-rail/access/indoor/' + hid + '.json', raw);
    }
    for (const hid of access.walkGraphHubs) {
      if (!hubIds.has(hid)) throw new Error('Unknown walk graph hub ' + hid);
      const raw = gunzipSync(readFileSync(join(accessDir, 'walk', hid + '.json.gz')), {
        maxOutputLength: 14 * 1024 * 1024,
      }).toString();
      const graph = JSON.parse(raw) as IndoorGraph;
      if (!graph.nodes.length || !graph.links.length) throw new Error('Invalid Japan indoor walk graph ' + hid);
      files.set('catalog/jp-rail/access/walk/' + hid + '.json', raw);
    }

    files.set('catalog/jp-rail/access/index.json', JSON.stringify(access));
    files.set('catalog/jp-rail/access/exits.json', JSON.stringify(exits));
    files.set('catalog/jp-rail/access/walks.json', JSON.stringify(walks));
    counts.exits = access.exits;
    counts.exitStations = access.exitStations;
    counts.walks = access.walks;
    counts.indoorHubs = access.indoorHubs.length;
  }

  const index: JpRailIndex = {
    version: dir.version,
    timezone: dir.timezone,
    sources,
    counts,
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
