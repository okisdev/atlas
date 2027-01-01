import assert from 'node:assert/strict';
import test from 'node:test';
import type { RailFeed, RailWindow, RailWindowData } from '../src/formats.ts';
import { railShard } from '../src/rail-calendar.ts';
import { trafficFiles } from '../src/publish/rail-traffic.ts';

test('spatial time windows carry an overnight train across midnight without drawing the missing section', () => {
  const version = '2027-01-01',
    dir = 'catalog/rail/' + version + '/';
  const feed: RailFeed = {
    version,
    days: { S1: [version] },
    stops: [],
    digest: '',
    coordinatesDigest: '',
    start: version,
    end: version,
    tag: '',
    rejected: [],
    trips: [
      {
        id: 'train',
        numbers: ['K1'],
        service: 'S1',
        stops: [
          ['AAA', 1430, 1430],
          ['BBB', 1450, 1450],
          ['CCC', 1500, 1500],
        ],
      },
    ],
  };
  const files = new Map([
    [
      dir + 'paths-' + railShard('train') + '.json',
      JSON.stringify({
        trips: { train: [0, null] },
        segments: [
          {
            from: 'AAA',
            to: 'BBB',
            lines: ['line'],
            path: [
              [112, 30],
              [112.1, 30.1],
            ],
          },
        ],
      }),
    ],
  ]);
  const second = { ...feed.trips[0], id: 'return', numbers: ['K2'] };
  feed.trips.push(second);
  const data = JSON.parse(files.get(dir + 'paths-' + railShard('train') + '.json')!);
  data.trips[second.id] = [0, null];
  files.set(dir + 'paths-' + railShard(second.id) + '.json', JSON.stringify(data));
  trafficFiles(feed, files);
  const windows: RailWindow[] = JSON.parse(files.get(dir + 'traffic.json')!);
  assert.deepEqual(
    windows.map((w) => w.hour).sort((a, b) => a - b),
    [0, 22],
  );
  for (const w of windows) {
    const { movements: rows, sections }: RailWindowData = JSON.parse(files.get(dir + w.file + '.json')!);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].section, rows[1].section);
    assert.equal(sections.length, 1);
    assert.deepEqual(sections[rows[0].section].path, [
      [112, 30],
      [112.1, 30.1],
    ]);
    assert.equal(rows[0].start, 1430);
    assert.equal(rows[0].end, 1450);
    assert.deepEqual(w.frame, [112, 30, 112.1, 30.1]);
  }
});
