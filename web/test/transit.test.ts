import assert from 'node:assert/strict';
import test from 'node:test';
import type { AirportGuide } from 'atlas-pipeline/formats';
import { transitPath } from '../src/page/transit.ts';

const names = { name: 'Airport', zh: '机场', zhHant: '機場' };
const line: AirportGuide['connections'][number] = {
  ...names,
  id: 'express',
  airports: ['HKG'],
  operator: names,
  mode: 'rail',
  color: '#00888A',
  stops: [
    { ...names, station: 'hk-one', airport: 'HKG' },
    { ...names, name: 'Central', station: 'hk-two', interchange: ['another'] },
    { ...names, name: 'West', station: 'hk-three' },
  ],
  sources: ['https://example.com/'],
  checked: '2026-12-30',
};
const positions: AirportGuide['stopPositions'] = {
  'hk-one': [114, 22.2],
  'hk-two': [114.2, 22.3],
  'hk-three': [114.1, 22.4],
};

test('the diagram preserves stop order, language, line color and changes between lines', () => {
  const path = transitPath(line, positions)!;
  assert.deepEqual(path.bounds, [114, 22.2, 114.2, 22.4]);
  assert.deepEqual([...path.stationIds], Object.keys(positions));
  const points = path.data.features.filter((s) => s.geometry.type === 'Point');
  assert.deepEqual(
    points.map((s) => s.properties?.code),
    Object.keys(positions),
  );
  assert.equal(points[0].properties?.zhHant, names.zhHant);
  assert.equal(points[1].properties?.transfer, true);
  assert.ok(path.data.features.every((f) => f.properties?.color === line.color));
  assert.deepEqual(
    path.data.features.flatMap((f) => (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : [])),
    [
      [positions['hk-one'], positions['hk-two']],
      [positions['hk-two'], positions['hk-three']],
    ],
  );
});

test('unknown positions break the line and suspended services never draw', () => {
  assert.equal(transitPath(line, {}), undefined);
  assert.equal(transitPath({ ...line, status: 'suspended' }, positions), undefined);
  const gap = transitPath(line, { 'hk-one': positions['hk-one'], 'hk-three': positions['hk-three'] })!;
  assert.equal(gap.data.features.length, 2);
  assert.ok(gap.data.features.every((f) => f.geometry.type === 'Point'));
  assert.equal(transitPath({ ...line, stops: [line.stops[0], names] }, positions), undefined);
});
