import assert from 'node:assert/strict';
import test from 'node:test';
import type { RailPath, RailStation, RailTrip } from 'atlas-pipeline/formats';
import { railMotion } from '../src/page/rail-motion.ts';
const train: RailTrip = {
  id: 'a',
  numbers: ['G1'],
  service: 'S1',
  stops: [
    ['AAA', 1430, 1430],
    ['BBB', 1450, 1455],
    ['CCC', 1500, 1500],
  ],
};
const path: RailPath = {
  id: 'a',
  segments: [
    {
      from: 'AAA',
      to: 'BBB',
      lines: ['r1'],
      path: [
        [110, 31],
        [110.1, 31.1],
        [110.2, 31],
      ],
      confidence: 'relation',
    },
    null,
  ],
};
const stations = new Map<string, RailStation>(
  ['AAA', 'BBB', 'CCC'].map((id, i) => [
    id,
    { id, position: [110 + i * 0.2, 31], codes: [id], links: [], name: id, zh: id, zhHant: id },
  ]),
);
test('a train follows the bend, stops through its scheduled dwell and skips an unknown link', () => {
  const at = railMotion(train, path, stations);
  assert.equal(at(1429).status, 'before');
  assert.equal(at(1430).status, 'stopped');
  assert.ok(at(1440).position![1] > 31.099);
  assert.ok(at(1440).speed! > at(1431).speed!);
  assert.equal(at(1452).speed, 0);
  assert.deepEqual(at(1452).position, stations.get('BBB')!.position);
  assert.equal(at(1455).status, 'stopped');
  assert.equal(at(1456).status, 'gap');
  assert.equal(at(1475).position, undefined);
  assert.equal(at(1500).status, 'arrived');
  assert.equal(at(1501).status, 'after');
});
test('neither a reused train number nor a changed stop order can inherit another path', () => {
  for (const wrong of [
    undefined,
    { ...path, id: 'wrong' },
    { ...path, segments: [{ ...path.segments[0]!, from: 'BBB' }] },
    {
      ...path,
      segments: [
        {
          ...path.segments[0]!,
          path: [
            [0, 0],
            [0, 0],
          ] as [number, number][],
        },
      ],
    },
  ])
    assert.equal(railMotion(train, wrong, stations)(1440).status, 'gap');
});
