import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import type { RailNetwork, RailTrack, RailFacility, RailOverview } from '../src/formats.ts';
import { data } from '../src/paths.ts';

function layer<T>(name: string): T {
  return JSON.parse(
    gunzipSync(readFileSync(join(data, 'generated/rail-network', name + '.json.gz')), {
      maxOutputLength: 14 * 1024 * 1024,
    }).toString(),
  );
}
const network = layer<RailNetwork>('network');
const lines = new Set(network.lines.map((line) => line.id));
test('the national network includes physical track and distinct parallel conventional and fast corridors', () => {
  assert.equal(lines.size, network.lines.length);
  assert.ok(network.lines.some((l) => l.zh.includes('京沪高速') && l.kind === 'high-speed'));
  assert.ok(network.lines.some((l) => l.zh === '京沪线' && l.kind === 'conventional'));
  const overview = layer<RailOverview>('overview');
  assert.ok(overview.length > 100);
  for (const [id, paths] of overview) {
    assert.ok(lines.has(id));
    assert.ok(paths.length && paths.every((p) => p.length >= 2));
  }
  assert.equal(layer<RailFacility[]>('locations').length, network.facilities);
});
test('every track belongs to one bounded cell and reuses junction coordinates across cells', () => {
  const seen = new Set<number>();
  const nodes = new Map<number, [number, number]>();
  const kinds = new Set<string>();
  for (const {
    file,
    total,
    frame: [west, south, east, north],
  } of network.cells) {
    const tracks = layer<RailTrack[]>(file);
    assert.equal(tracks.length, total);
    for (const { id, path, lines: ids, nodes: refs, service } of tracks) {
      assert.ok(!seen.has(id) && ids.every((l) => lines.has(l)));
      seen.add(id);
      if (service) kinds.add(service);
      assert.ok(path.length >= 2 && path.every(([x, y]) => x >= west && x <= east && y >= south && y <= north));
      assert.equal(refs[0][0], 0);
      assert.equal(refs.at(-1)?.[0], path.length - 1);
      for (const [i, ref] of refs) {
        if (nodes.has(ref)) assert.deepEqual(nodes.get(ref), path[i]);
        nodes.set(ref, path[i]);
      }
    }
  }
  assert.ok(kinds.has('yard') && kinds.has('siding'));
  assert.equal(seen.size, network.tracks);
});
