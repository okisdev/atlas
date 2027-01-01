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
