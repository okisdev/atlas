import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import test from 'node:test';
import { railFeeds } from '../src/publish/rail.ts';
import { railShard } from '../src/rail-calendar.ts';
import { kilometers } from '../src/distance.ts';
import { data } from '../src/paths.ts';
import type { RailPathBook, RailNetwork } from '../src/formats.ts';

function load<T>(key: string): T {
  return JSON.parse(
    gunzipSync(readFileSync(join(data, 'generated', key + '.json.gz')), {
      maxOutputLength: 14 * 1024 * 1024,
    }).toString(),
  );
}
const lines = new Set(load<RailNetwork>('rail-network/network').lines.map((l) => l.id));
for (const feed of railFeeds())
  test(`every published segment matches the ordered calls and source edition ${feed.version}`, () => {
    const folder = 'rail-paths/' + feed.version + '/';
    const expected = load<Record<string, number>>(folder + 'coverage');
    let complete = 0,
      gaps = 0,
      links = 0;
    for (const [key, trips] of Map.groupBy(feed.trips, (t) => railShard(t.id))) {
      const book = load<RailPathBook>(folder + 'paths-' + key);
      assert.equal(Object.keys(book.trips).length, trips.length);
      const lengths = book.segments.map(({ path, lines: ids, confidence }) => {
        assert.ok(path.length >= 2 && ids.every((id) => lines.has(id)));
        assert.ok(confidence === 'relation' || confidence === 'inferred');
        return path.slice(1).reduce((d, p, i) => d + kilometers(p, path[i]), 0);
      });
      for (const trip of trips) {
        const path = book.trips[trip.id];
        assert.equal(path.length, trip.stops.length - 1);
        if (path.every((id) => id !== null)) complete++;
        path.forEach((id, i) => {
          if (id === null) {
            gaps++;
            return;
          }
          links++;
          const s = book.segments[id];
          assert.equal(s.from, trip.stops[i][0]);
          assert.equal(s.to, trip.stops[i + 1][0]);
          assert.ok(lengths[id] > 0 && lengths[id] * 60 <= (trip.stops[i + 1][1] - trip.stops[i][2]) * 401);
        });
        if (feed.version === '2027-01-01' && trip.numbers.includes('G3')) {
          assert.equal(path.length, 1);
          assert.ok(path[0] !== null && lengths[path[0]] > 1250 && lengths[path[0]] < 1390);
        }
      }
    }
    assert.equal(complete, expected.complete);
    assert.equal(gaps, expected.missing);
    assert.equal(links, expected.inferred + (expected.relation ?? 0));
  });
