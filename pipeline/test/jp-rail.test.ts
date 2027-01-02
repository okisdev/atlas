import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import type {
  IndoorGraph,
  JpAccessIndex,
  JpExit,
  JpFareTable,
  JpHubWalk,
  JpRailDirectory,
  JpRailIndex,
  JpRailNetwork,
  JpRailOverview,
  JpRailTrack,
  JpScheduleFeed,
  JpScheduleIndex,
  JpServiceLine,
  JpStationMeta,
  JpThroughCorridor,
  StationPlan,
} from '../src/formats.ts';
import { data, published } from '../src/paths.ts';

const directory: JpRailDirectory = JSON.parse(
  gunzipSync(readFileSync(join(data, 'generated/jp-rail/directory.json.gz')), {
    maxOutputLength: 14 * 1024 * 1024,
  }).toString(),
);
const stationsById = new Map(directory.stations.map((s) => [s.id, s]));
const operatorsById = new Map(directory.operators.map((o) => [o.id, o]));
const hubsById = new Map(directory.hubs.map((h) => [h.id, h]));

test('Japan rail directory covers all 47 prefectures and all 176 cleaned MLIT N02-25 operators', () => {
  assert.equal(directory.operators.length, 176);
  assert.ok(directory.lines.length >= 590);
  assert.ok(directory.stations.length >= 9500);
  const prefs = new Set(directory.stations.map((s) => s.prefecture));
  assert.equal(prefs.size, 47);
  // Swapped MLIT N02-25 Echizen Railway / Mikuni-Awara Line record must be cleaned up.
  assert.ok(!directory.operators.some((o) => o.local === '三国芦原線'));
  assert.ok(directory.lines.some((l) => l.operator === 'echizen' && l.local === '三国芦原線'));
  // Freshness checks: Keisei Matsudo Line (merged Apr 2025), Utsunomiya LRT, Okinawa Yui Rail, Linimo.
  assert.ok(directory.lines.some((l) => l.operator === 'keisei' && l.local === '松戸線'));
  assert.ok(directory.lines.some((l) => l.operator === 'utsunomiya-lrt'));
  assert.ok(directory.operators.find((o) => o.id === 'yui-rail')?.modes.includes('monorail'));
  assert.ok(directory.operators.find((o) => o.id === 'linimo')?.modes.includes('maglev'));
});

test('mode classification fixes Track-Act heavy subways while preserving real trams and funiculars', () => {
  const osaka = operatorsById.get('osaka-metro')!;
  assert.ok(osaka.modes.includes('subway'));
  assert.ok(!osaka.modes.includes('tram'));
  const midosuji = directory.lines.find((l) => l.operator === 'osaka-metro' && l.local.includes('御堂筋'))!;
  assert.equal(midosuji.mode, 'subway');
  assert.equal(midosuji.n02Type, '21');

  assert.deepEqual(operatorsById.get('sapporo-municipal')?.modes, ['subway']);
  assert.ok(operatorsById.get('toei')?.modes.includes('tram'));
  assert.ok(operatorsById.get('toei')?.modes.includes('agt'));
  assert.ok(operatorsById.get('toei')?.modes.includes('subway'));
  assert.equal(operatorsById.get('toei')?.evidence, 'live');
  assert.equal(operatorsById.get('tosaden')?.evidence, 'schedule');
  assert.equal(operatorsById.get('takao-cable')?.class, 'funicular');
});

test('major cross-name hubs group distinct operator stations without merging TX Asakusa', () => {
  const umeda = hubsById.get('jp-hub-osaka-umeda')!;
  assert.ok(umeda.crossName);
  assert.ok(umeda.stations.length >= 6);
  assert.ok(umeda.operators.includes('jr-west'));
  assert.ok(umeda.operators.includes('hankyu'));
  assert.ok(umeda.operators.includes('hanshin'));
  assert.ok(umeda.operators.includes('osaka-metro'));

  const tokyo = hubsById.get('jp-hub-tokyo')!;
  assert.ok(tokyo.operators.includes('jr-east'));
  assert.ok(tokyo.operators.includes('jr-central'));
  assert.ok(tokyo.operators.includes('tokyo-metro'));
  // JR East Tokyo merges Keiyo platforms into the same JR East station record without duplicating JR East.
  const jrEastTokyo = tokyo.stations
    .map((id) => stationsById.get(id)!)
    .filter((s) => s.operator === 'jr-east' && s.local === '東京駅');
  assert.equal(jrEastTokyo.length, 1);
  assert.ok(jrEastTokyo[0].lines.some((l) => l.line === 'jr-east:keiyo-line'));

  const asakusaTx = directory.stations.find((s) => s.operator === 'tsukuba-express' && s.local === '浅草駅')!;
  assert.notEqual(asakusaTx.hub, 'jp-hub-asakusa');
});

test('disambiguates same-name stations and preserves existing Atlas directory IDs and zhHant fixes', () => {
  const manual = JSON.parse(readFileSync(join(data, 'stations/jp.json'), 'utf8')) as Record<string, { zhHant: string }>;
  assert.equal(manual.omagari.zhHant, '大曲站');
  assert.equal(manual['shin-hanamaki'].zhHant, '新花卷站');

  const sendaiMiyagi = directory.stations.find((s) => s.directoryId === 'jp-sendai');
  const sendaiKagoshima = directory.stations.find((s) => s.directoryId === 'jp-sendai-kagoshima');
  assert.ok(sendaiMiyagi && sendaiKagoshima);
  assert.equal(sendaiMiyagi.prefecture, 'jp-04');
  assert.equal(sendaiKagoshima.prefecture, 'jp-46');

  const tokaido = directory.lines.find((l) => l.operator === 'jr-central' && l.local === '東海道新幹線')!;
  assert.equal(tokaido.stations.length, 17);
  assert.ok(tokaido.lengthKm > 500 && tokaido.lengthKm < 560);
  const endpoints = [stationsById.get(tokaido.stations[0])!.local, stationsById.get(tokaido.stations.at(-1)!)!.local];
  assert.deepEqual(endpoints.sort(), ['新大阪駅', '東京駅']);
});

test('published Japan rail index matches built artifacts', () => {
  const index = JSON.parse(readFileSync(join(published, 'catalog/jp-rail/index.json'), 'utf8')) as JpRailIndex;
  assert.equal(index.counts.operators, directory.operators.length);
  assert.equal(index.counts.stations, directory.stations.length);
  assert.equal(index.counts.hubs, directory.hubs.length);
  assert.ok(index.counts.matchedDirectory > 8500);
  assert.ok(index.counts.withRidership > 8000);
  assert.ok((index.counts.tracks ?? 0) > 100000);
  assert.ok((index.counts.services ?? 0) > 800);
  assert.ok((index.counts.stationCodes ?? 0) > 3000);
  assert.ok((index.counts.stationKana ?? 0) > 3000);
  assert.equal(index.counts.scheduledFeeds, 10);
  assert.ok((index.counts.scheduledStations ?? 0) > 350);
  assert.ok((index.counts.scheduledTrips ?? 0) > 9000);
  assert.equal(index.counts.fareFeeds, 9);
  assert.ok((index.counts.farePairs ?? 0) > 13000);
  assert.equal(index.counts.liveLines, 6);
  assert.ok((index.counts.exits ?? 0) > 8000);
  assert.ok((index.counts.exitStations ?? 0) > 2500);
  assert.ok((index.counts.walks ?? 0) > 700);
  assert.equal(index.counts.indoorHubs, 30);
  assert.equal(Object.keys(index.prefectures).length, 47);
});

test('Japan physical track network captures gauges, electrifications, services, tiers and through-running', () => {
  const readNet = <T>(name: string): T =>
    JSON.parse(
      gunzipSync(readFileSync(join(data, 'generated/jp-rail/network', name + '.json.gz')), {
        maxOutputLength: 14 * 1024 * 1024,
      }).toString(),
    );
  const net = readNet<JpRailNetwork>('network');
  const overview = readNet<JpRailOverview>('overview');
  const services = readNet<JpServiceLine[]>('services');
  const through = readNet<JpThroughCorridor[]>('through');
  const meta = readNet<Record<string, JpStationMeta>>('station-meta');

  assert.equal(
    net.tracks,
    net.cells.reduce((sum, cell) => sum + cell.total, 0),
  );
  assert.ok(net.tracks > 130000);
  assert.ok(
    net.gauges['1067'] > 90000 && net.gauges['1435'] > 20000 && net.gauges['1372'] > 500 && net.gauges['762'] > 200,
  );
  assert.ok(net.electrifications['1500V DC'] > 50000 && net.electrifications['25000V 60Hz'] > 8000);
  assert.ok(overview.length > 500);

  // Sample first and last KD-tree cells for frame containment and valid junction nodes.
  for (const cell of [net.cells[0], net.cells.at(-1)!]) {
    const tracks = readNet<JpRailTrack[]>(cell.file);
    assert.equal(tracks.length, cell.total);
    const [w, s, e, n] = cell.frame;
    for (const tr of tracks) {
      assert.ok(tr.path.length >= 2);
      assert.ok(tr.path.every(([x, y]) => x >= w && x <= e && y >= s && y <= n));
      assert.equal(tr.nodes[0][0], 0);
      assert.equal(tr.nodes.at(-1)?.[0], tr.path.length - 1);
    }
  }

  // Passenger operation systems distinct from statutory lines must be present.
  assert.ok(services.some((s) => s.local.includes('京浜東北') && (s.tiers?.length ?? 0) >= 2));
  assert.ok(services.some((s) => s.local.includes('湘南新宿ライン')));
  assert.ok(services.some((s) => s.local.includes('上野東京ライン')));
  assert.ok(services.some((s) => s.local.includes('JR神戸線') && (s.tiers?.length ?? 0) >= 3));
  assert.ok(services.some((s) => s.operator === 'tokyo-metro' && s.code === 'F'));
  assert.ok(services.some((s) => s.operator === 'osaka-metro' && s.code === 'M'));
  assert.ok(services.some((s) => s.operator === 'yui-rail' && s.mode === 'monorail'));
  assert.ok(services.some((s) => s.operator === 'takao-cable' && s.mode === 'funicular'));

  // Through-running corridors link multi-operator services cleanly.
  const fukutoshin = through.find((c) => c.id === 'fukutoshin-toyoko-minatomirai')!;
  assert.ok(fukutoshin.services.some((id) => id === 'jp-svc-tokyo-metro-m8026161'));
  const airport = through.find((c) => c.id === 'keikyu-asakusa-keisei')!;
  assert.ok(airport.services.length >= 5);

  // Station numbering and kana readings enriched via separate ODbL layer.
  assert.ok(Object.values(meta).some((m) => m.codes?.includes('JY01')));
  assert.ok(Object.values(meta).some((m) => m.kana === 'にっぽり'));
});

test('Japan open schedules and fares cover Toei ODPT and 9 open GTFS-JP rail/tram/DMV feeds', () => {
  const schedIndex = JSON.parse(
    readFileSync(join(published, 'catalog/jp-rail/schedules/index.json'), 'utf8'),
  ) as JpScheduleIndex;
  assert.equal(schedIndex.feeds.length, 10);
  assert.ok(Object.keys(schedIndex.byStation).length >= 370);
  assert.deepEqual(schedIndex.byOperator.toei, ['toei']);

  const toei = JSON.parse(
    readFileSync(join(published, 'catalog/jp-rail/schedules/toei.json'), 'utf8'),
  ) as JpScheduleFeed;
  assert.equal(toei.routes.length, 6);
  assert.equal(toei.runs.length, 5600);
  assert.equal(Object.keys(toei.stops).length, 149);
  assert.ok(toei.stops['Asakusa.Shimbashi']?.code === 'A-10');
  assert.ok(toei.externalDestinations?.['ext:Keikyu.Airport.HanedaAirportTerminal1and2']?.name.includes('Haneda'));
  assert.ok(toei.runs.some((r) => r[4] === 'AirportRapidLimitedExpress'));
  for (const profile of toei.profiles) {
    assert.ok(profile.length >= 2);
    for (let i = 1; i < profile.length; i++) {
      assert.ok(profile[i][1] >= profile[i - 1][1] && profile[i][2] >= profile[i][1]);
    }
  }

  const toeiFares = JSON.parse(readFileSync(join(published, 'catalog/jp-rail/fares/toei.json'), 'utf8')) as JpFareTable;
  assert.equal(toeiFares.currency, 'JPY');
  const fromIdx = toeiFares.keys.indexOf('Asakusa.Shimbashi');
  const toIdx = toeiFares.keys.indexOf('Asakusa.Asakusa');
  assert.ok(fromIdx >= 0 && toIdx >= 0);
  const fareRow = toeiFares.pairs[fromIdx]?.find(([t]) => t === toIdx);
  assert.ok(fareRow && fareRow[1] >= 180 && (fareRow[2] ?? 0) >= 170);

  // Flat-fare Kumamoto City Tram and rail+road Asa Coast DMV feeds
  const kumaFare = JSON.parse(
    readFileSync(join(published, 'catalog/jp-rail/fares/gtfs-kumamoto-tram.json'), 'utf8'),
  ) as JpFareTable;
  assert.equal(kumaFare.flat?.[0], 200);

  const asa = JSON.parse(
    readFileSync(join(published, 'catalog/jp-rail/schedules/gtfs-asa-dmv.json'), 'utf8'),
  ) as JpScheduleFeed;
  assert.ok(Object.values(asa.stops).some((s) => s.station && !s.road));
  assert.ok(Object.values(asa.stops).some((s) => s.road && !s.station));
});

test('Japan access layer provides nationwide exits, hub transfer walks and 30 mega-hub indoor plans', () => {
  const access = JSON.parse(
    readFileSync(join(published, 'catalog/jp-rail/access/index.json'), 'utf8'),
  ) as JpAccessIndex;
  const exits = JSON.parse(readFileSync(join(published, 'catalog/jp-rail/access/exits.json'), 'utf8')) as Record<
    string,
    JpExit[]
  >;
  const walks = JSON.parse(readFileSync(join(published, 'catalog/jp-rail/access/walks.json'), 'utf8')) as JpHubWalk[];

  assert.ok(access.exits > 8000);
  assert.ok(access.exitStations > 2500);
  assert.equal(access.walkHubs, directory.hubs.length);
  assert.ok(walks.filter((w) => w.source === 'osm').length > 600);
  assert.equal(access.indoorHubs.length, 30);
  assert.equal(access.walkGraphHubs.length, 30);

  // Check exits exist outside Tokyo as well (e.g. Osaka Metro & Sapporo)
  const osakaExitStations = Object.keys(exits).filter((id) => stationsById.get(id)?.operator === 'osaka-metro');
  const sapporoExitStations = Object.keys(exits).filter((id) => stationsById.get(id)?.operator === 'sapporo-municipal');
  assert.ok(osakaExitStations.length > 50);
  assert.ok(sapporoExitStations.length > 20);

  // Check cross-operator hub walks at Shinjuku and Osaka-Umeda
  const umedaWalks = walks.filter((w) => w.hub === 'jp-hub-osaka-umeda');
  assert.ok(umedaWalks.length >= 15);
  assert.ok(umedaWalks.every((w) => w.metres >= 15 && w.minutes >= 1));

  // Verify multi-level indoor plan and walk graph at Shinjuku, Tokyo and Osaka-Umeda
  for (const hubId of ['jp-hub-shinjuku', 'jp-hub-tokyo', 'jp-hub-osaka-umeda']) {
    const plan = JSON.parse(
      readFileSync(join(published, 'catalog/jp-rail/access/indoor', hubId + '.json'), 'utf8'),
    ) as StationPlan;
    const graph = JSON.parse(
      readFileSync(join(published, 'catalog/jp-rail/access/walk', hubId + '.json'), 'utf8'),
    ) as IndoorGraph;
    assert.equal(plan.station, hubId);
    assert.ok(plan.floors.length >= 2);
    assert.ok(plan.floors.every((f) => f.rings.length > 0 && f.facilities.length > 0));
    assert.ok(graph.nodes.length >= 50 && graph.links.length >= 50);
    assert.ok(Object.keys(graph.anchors).length >= 5);
  }
});
