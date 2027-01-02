import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import type { JpRailDirectory, JpRailIndex } from '../src/formats.ts';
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
  assert.equal(Object.keys(index.prefectures).length, 47);
});
