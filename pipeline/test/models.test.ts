import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import type { AircraftCatalog, FlightSnapshot } from '../src/formats.ts';
import { data } from '../src/paths.ts';
import { checkModels, type Model } from '../src/subjects/models.ts';

const catalog: AircraftCatalog = JSON.parse(readFileSync(join(data, 'aircraft-types.json'), 'utf8'));
const knownTypes = new Set(catalog.aircraftTypes.map((entry) => entry.id));
const models: Model[] = JSON.parse(readFileSync(join(data, 'travel/models.json'), 'utf8'));

test('data/travel/models.json passes checkModels and covers every scheduled type in tw.json', () => {
  checkModels(models, knownTypes);

  const feed: FlightSnapshot = JSON.parse(readFileSync(join(data, 'generated/flights/tw.json'), 'utf8'));
  assert.equal(feed.source, 'tw');
  if (feed.source !== 'tw') return;
  const scheduled = new Set(
    feed.flights.map((flight) => flight.aircraftType).filter((id): id is string => typeof id === 'string'),
  );
  assert.ok(scheduled.size >= 12, 'expected scheduled aircraft types in tw.json');

  const byId = new Map(models.map((model) => [model.id, model]));
  for (const id of scheduled) {
    assert.ok(byId.has(id), `missing scheduled aircraft type ${id}`);
  }
  assert.ok(models.length > scheduled.size, 'expected popular aircraft families beyond tw.json');

  assert.equal(byId.get('airbus-a320neo')?.dimensions.lengthM, 37.57);
  assert.equal(byId.get('airbus-a320neo')?.dimensions.wingspanM, 35.8);
  assert.equal(byId.get('airbus-a380-800')?.decks, 'double');
  assert.equal(byId.get('airbus-a380-800')?.engines.count, 4);
  assert.equal(byId.get('boeing-747-8')?.decks, 'partial-double');
  assert.equal(byId.get('boeing-777-300er')?.dimensions.lengthM, 73.86);
  assert.equal(byId.get('boeing-787-9')?.cruiseSpeed.unit, 'mach');
  assert.equal(byId.get('atr-72-600')?.category, 'turboprop');
  assert.equal(byId.get('atr-72-600')?.wingPosition, 'high');
  assert.equal(byId.get('atr-72-600')?.tail, 't-tail');
  assert.equal(byId.get('atr-72-600')?.cruiseSpeed.unit, 'km/h');
  assert.equal(byId.get('bombardier-crj900')?.engines.mount, 'rear');
  assert.equal(byId.get('airbus-a330-300')?.dimensions.wingspanM, 60.3);
});

const sampleModel: Model = {
  id: 'airbus-a320neo',
  category: 'narrow-body',
  dimensions: { lengthM: 37.57, wingspanM: 35.8, heightM: 11.76, fuselageWidthM: 3.95 },
  range: { value: 6300, unit: 'km' },
  cruiseSpeed: { value: 0.78, unit: 'mach' },
  engines: { count: 2, type: 'turbofan', mount: 'underwing', models: ['CFM LEAP-1A'] },
  wingPosition: 'low',
  tail: 'conventional',
  dates: { firstFlight: '2014-09-25', entryIntoService: '2016-01-25' },
  sources: ['https://www.aircraft.airbus.com/en/aircraft/a320neo'],
  checked: '2026-12-30',
};

const types = new Set(['airbus-a320neo', 'atr-72-600']);

test('checkModels accepts valid single-model and multi-unit definitions', () => {
  checkModels([sampleModel], types);
  checkModels(
    [
      sampleModel,
      {
        ...sampleModel,
        id: 'atr-72-600',
        category: 'turboprop',
        dimensions: { lengthM: 27.17, wingspanM: 27.05, heightM: 7.65 },
        range: { value: 758, unit: 'nm' },
        cruiseSpeed: { value: 275, unit: 'kt' },
        engines: { count: 2, type: 'turboprop', mount: 'wing' },
        wingPosition: 'high',
        tail: 't-tail',
        dates: { firstFlight: '2009-07-24', entryIntoService: '2011-10' },
      },
    ],
    types,
  );
});

test('checkModels rejects empty lists, duplicates and unknown aircraft types', () => {
  assert.throws(() => checkModels([], types), /nonempty array/);
  assert.throws(() => checkModels([sampleModel, sampleModel], types), /duplicate id/);
  assert.throws(() => checkModels([{ ...sampleModel, id: 'boeing-737-800' }], types), /unknown aircraft type/);
});

for (const [label, patch, pattern] of [
  ['uppercase id', { id: 'A320N' }, /invalid id/],
  ['unknown top-level key', { extra: true }, /unknown key extra/],
  ['invalid category', { category: 'glider' }, /invalid category/],
  ['non-positive length', { dimensions: { ...sampleModel.dimensions, lengthM: 0 } }, /positive lengthM/],
  ['height exceeding span', { dimensions: { ...sampleModel.dimensions, heightM: 40 } }, /heightM must be smaller/],
  ['fuselage wider than span', { dimensions: { ...sampleModel.dimensions, fuselageWidthM: 36 } }, /fuselageWidthM/],
  ['unknown dimension key', { dimensions: { ...sampleModel.dimensions, spanM: 35 } }, /unknown key spanM/],
  ['zero range', { range: { value: 0, unit: 'km' } }, /invalid range value/],
  ['invalid range unit', { range: { value: 6300, unit: 'mi' } }, /invalid range unit/],
  ['out-of-range Mach speed', { cruiseSpeed: { value: 5, unit: 'mach' } }, /invalid cruiseSpeed value/],
  ['out-of-range km/h speed', { cruiseSpeed: { value: 50, unit: 'km/h' } }, /invalid cruiseSpeed value/],
  ['invalid speed unit', { cruiseSpeed: { value: 500, unit: 'mph' } }, /invalid cruiseSpeed unit/],
  ['zero engines', { engines: { ...sampleModel.engines, count: 0 } }, /invalid engine count/],
  ['fractional engines', { engines: { ...sampleModel.engines, count: 2.5 } }, /invalid engine count/],
  [
    'turboprop engine on jet',
    { engines: { ...sampleModel.engines, type: 'turboprop' } },
    /must match aircraft category/,
  ],
  ['invalid engine mount', { engines: { ...sampleModel.engines, mount: 'nose' } }, /invalid engine mount/],
  ['duplicate engine models', { engines: { ...sampleModel.engines, models: ['LEAP', 'LEAP'] } }, /engine models/],
  ['invalid wingPosition', { wingPosition: 'mid' }, /invalid wingPosition/],
  ['invalid tail', { tail: 'v-tail' }, /invalid tail/],
  ['invalid decks', { decks: 'triple' }, /invalid decks/],
  ['empty dates object', { dates: {} }, /dates needs firstFlight or entryIntoService/],
  ['invalid firstFlight date', { dates: { firstFlight: '2026-02-29' } }, /invalid firstFlight/],
  [
    'entryIntoService before firstFlight',
    { dates: { firstFlight: '2016-05-01', entryIntoService: '2016-04' } },
    /precedes firstFlight/,
  ],
  ['empty sources', { sources: [] }, /https sources/],
  ['http source', { sources: ['http://example.org/'] }, /https sources/],
  ['iata.org source', { sources: ['https://www.iata.org/en/publications/'] }, /iata\.org/],
  ['bare iata.org source', { sources: ['https://iata.org/'] }, /iata\.org/],
  ['source with credentials', { sources: ['https://user:pass@example.org/spec'] }, /credentials/],
  ['invalid checked date', { checked: '2026-02-29' }, /date it was checked/],
  ['partial checked date', { checked: '2026-12' }, /date it was checked/],
] as [string, Record<string, unknown>, RegExp][]) {
  test(`checkModels rejects ${label}`, () => {
    assert.throws(() => checkModels([{ ...sampleModel, ...patch } as unknown as Model], types), pattern);
  });
}

test('the published model views render without external resources', async () => {
  const { Resvg } = await import('@resvg/resvg-js');
  const { viewsOf } = await import('../src/publish/aircraft.ts');
  for (const model of models) {
    const xml = viewsOf(model);
    assert.doesNotMatch(xml, /NaN|undefined|Infinity|href=|<script|<image/);
    const image = new Resvg(xml, { font: { loadSystemFonts: false }, fitTo: { mode: 'width', value: 360 } }).render();
    assert.ok(image.height > 65);
    const pixels = image.pixels;
    assert.ok(pixels.some((n, i) => i % 4 === 3 && n === 255));
  }
});
