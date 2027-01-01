import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { BoardingPoint } from '../src/formats.ts';
import { data } from '../src/paths.ts';

function read<T>(name: string): T {
  return JSON.parse(gunzipSync(readFileSync(data + '/generated/transit/hk/' + name + '.json.gz')).toString());
}
const stops = read<Record<string, BoardingPoint>>('points');
test('MTR stops keep stable directory IDs independently of line specific fare numbers', () => {
  assert.equal(Object.keys(stops).length, 166);
  assert.deepEqual(stops['hk-hok'].fareIds, { TCL: '39', AEL: '44' });
  assert.deepEqual(stops['hk-exh'].codes, ['EXH', 'EXC']);
  assert.equal(stops['hk-001'].fareIds?.['507'], '1');
  assert.equal(stops['hk-cen'].fareIds?.TWL, '1');
  assert.equal(stops['hk-rac'].fareIds?.EAL, '70');
  assert.equal(stops['hk-suw'].name, 'Sung Wong Toi');
  assert.equal(stops['hk-tkw'].name, 'To Kwa Wan');
  assert.ok(!stops['hk-385'] && !stops['hk-wek'] && !stops['hk-ktu']);
});

test('Hong Kong publishes both east rail branches, asymmetric Light Rail calls and two complete loops', () => {
  const paths = read<import('../src/formats.ts').TransitPattern[]>('patterns');
  const calls = (id: string) => paths.find((p) => p.id === id)!.stops;
  assert.equal(paths.length, 44);
  assert.equal(calls('EAL.UT').at(-1), 'hk-low');
  assert.equal(calls('EAL.LMC-UT').at(-1), 'hk-lmc');
  assert.deepEqual(calls('TKL.TKS-UT'), ['hk-tik', 'hk-tko', 'hk-lhp']);
  assert.equal(calls('505.1').length, 16);
  assert.equal(calls('505.2').length, 14);
  for (const id of ['705.loop', '706.loop']) {
    assert.equal(calls(id).length, 16);
    assert.equal(calls(id)[0], calls(id).at(-1));
  }
  assert.ok(paths.every((p) => p.stops.every((s, i) => s !== p.stops[i - 1] && stops[s].fareIds?.[p.line])));
});

test('the public arrival allowlist matches every rail boarding point', () => {
  const entries = Object.values(stops).flatMap((p) =>
    !p.arrivalCode
      ? []
      : /^\d+$/.test(p.arrivalCode)
        ? ['LR-' + p.arrivalCode]
        : Object.keys(p.fareIds ?? {}).map((line) => line + '-' + p.arrivalCode),
  );
  assert.deepEqual(entries.sort(), JSON.parse(readFileSync(data + '/generated/transit/hk/boards.json', 'utf8')));
});
