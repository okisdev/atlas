import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildJpCore,
  formatJstMin,
  jpLookupFare,
  jpQuery,
  jpStationCalendars,
  jpStationDepartures,
  normalizeJp,
  planJpJourney,
  resolveJpStation,
  searchJpRail,
} from '../src/search/jp-rail.ts';

const pub = fileURLToPath(new URL('../../dist/latest/catalog/jp-rail/', import.meta.url));
const read = (path) => JSON.parse(readFileSync(join(pub, path), 'utf8'));

const core = buildJpCore({
  index: read('index.json'),
  operators: read('operators.json'),
  lines: read('lines.json'),
  stations: read('stations.json'),
  hubs: read('hubs.json'),
  services: read('network/services.json'),
  through: read('network/through.json'),
  meta: read('network/station-meta.json'),
  schedules: read('schedules/index.json'),
  access: read('access/index.json'),
});
const walks = read('access/walks.json');
const toeiSched = read('schedules/toei.json');
const toeiFares = read('fares/toei.json');
const kumaFares = read('fares/gtfs-kumamoto-tram.json');

test('Japan rail search matches station codes, hiragana/katakana, bilingual names and disambiguates Sendai', () => {
  assert.equal(normalizeJp('ニッポリ'), 'にっぽり');
  assert.ok(jpQuery('JY01'));
  assert.ok(jpQuery('にっぽり'));
  assert.ok(jpQuery('Shinkansen'));
  assert.ok(!jpQuery('London'));

  const jy01 = searchJpRail(core, 'JY01');
  assert.ok(jy01.stations.some((s) => s.local === '東京駅' && s.operator === 'jr-east'));

  const nippori = searchJpRail(core, 'ニッポリ');
  assert.ok(nippori.stations.some((s) => s.local === '日暮里駅'));

  const sendai = searchJpRail(core, '川内');
  assert.ok(sendai.stations.some((s) => s.prefecture === 'jp-46'));

  const umeda = searchJpRail(core, '梅田');
  assert.ok(umeda.hubs.some((h) => h.id === 'jp-hub-osaka-umeda'));

  const okinawa = searchJpRail(core, 'Yui Rail');
  assert.ok(okinawa.operators.some((o) => o.id === 'yui-rail'));
});

test('Open Toei schedule departures and IC/ticket/flat fares compute cleanly', () => {
  const shimbashiId = toeiSched.stops['Asakusa.Shimbashi'].station;
  assert.ok(shimbashiId);
  const activeCals = jpStationCalendars(toeiSched, shimbashiId);
  assert.ok(activeCals.length >= 2);
  const deps = jpStationDepartures(toeiSched, shimbashiId, activeCals[0]);
  assert.ok(deps.length > 400);
  assert.match(formatJstMin(deps[0].minutes), /^\d\d:\d\d$/);
  assert.ok(deps.some((d) => d.destName.includes('Haneda') || d.destName.includes('Narita')));

  const fare = jpLookupFare(toeiFares, 'Asakusa.Shimbashi', 'Asakusa.Asakusa');
  assert.ok(fare && fare.ticket >= 180 && (fare.ic ?? 0) >= 170);

  const flat = jpLookupFare(kumaFares, 'any', 'other');
  assert.equal(flat?.ticket, 200);
});

test('Evidence-aware multi-operator journey planner routes across Japan with surcharge and gate flags', () => {
  const tokyoJr = core.stations.find((s) => s.operator === 'jr-east' && s.local === '東京駅');
  const shinOsaka = core.stations.find((s) => s.operator === 'jr-central' && s.local === '新大阪駅');
  assert.ok(tokyoJr && shinOsaka);

  const shinkansen = planJpJourney(core, walks, tokyoJr.id, shinOsaka.id);
  assert.ok(shinkansen);
  assert.ok(shinkansen.hasSurcharge);
  assert.equal(shinkansen.transfers, 0);
  assert.ok(shinkansen.legs.some((l) => l.mode === 'shinkansen'));
  assert.ok(shinkansen.totalMinutes > 120 && shinkansen.totalMinutes < 200);

  const shinjukuJr = core.stations.find((s) => s.operator === 'jr-east' && s.local === '新宿駅');
  const asakusaToei = core.stations.find((s) => s.operator === 'toei' && s.local === '浅草駅');
  assert.ok(shinjukuJr && asakusaToei);
  const urban = planJpJourney(core, walks, shinjukuJr.id, asakusaToei.id);
  assert.ok(urban && urban.legs.length >= 2);
  assert.ok(urban.separateGateCount >= 1);
});

test('Legacy Atlas jp-* station and airport connection directory IDs resolve to Japan rail stations', () => {
  for (const legacyId of ['jp-tokyo', 'jp-kyoto', 'jp-q843397', 'jp-q906745', 'jp-q844023']) {
    const resolved = resolveJpStation(core, legacyId);
    assert.ok(resolved, 'Expected legacy station ID to resolve: ' + legacyId);
    assert.ok(resolved.id.startsWith('jp-s-'));
  }
});
