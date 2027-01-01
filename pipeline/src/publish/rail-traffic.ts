import type { RailFeed, RailMovement, RailPathBook, RailWindowData, RailWindow } from '../formats.ts';
import { railShard } from '../rail-calendar.ts';

function region(path: RailMovement['path']) {
  const [x, y] = path[Math.floor(path.length / 2)];
  return (x < 107 ? 0 : x < 114 ? 1 : 2) + (y >= 33 ? 3 : 0);
}
export function trafficFiles(feed: RailFeed, files: Map<string, string>) {
  const dir = 'catalog/rail/' + feed.version + '/';
  const windows = new Map<string, RailMovement[]>();
  function add(m: RailMovement) {
    const key = region(m.path);
    for (let i = Math.floor(m.start / 120); i <= Math.floor((m.end - 1) / 120); i++) {
      const id = 'traffic-' + (i % 12) * 2 + '-' + key;
      const rows = windows.get(id) ?? [];
      rows.push(m);
      windows.set(id, rows);
    }
  }
  for (const [part, trips] of Map.groupBy(feed.trips, (t) => railShard(t.id))) {
    const paths: RailPathBook = JSON.parse(files.get(dir + 'paths-' + part + '.json')!);
    for (const trip of trips) {
      const base = { id: trip.id, number: trip.numbers[0], service: trip.service };
      for (const [i, id] of paths.trips[trip.id].entries()) {
        if (id === null) continue;
        const { lines, path } = paths.segments[id];
        const [, arrival, start] = trip.stops[i],
          end = trip.stops[i + 1][1];
        if (i > 0 && arrival < start) add({ ...base, start: arrival, end: start, lines, path: [path[0]] });
        if (start < end) add({ ...base, start, end, lines, path });
      }
    }
  }
  const index: RailWindow[] = [];
  for (const [file, rows] of windows) {
    const frame: RailWindow['frame'] = [180, 90, -180, -90];
    for (const row of rows)
      for (const [x, y] of row.path) {
        frame[0] = Math.min(x, frame[0]);
        frame[1] = Math.min(y, frame[1]);
        frame[2] = Math.max(x, frame[2]);
        frame[3] = Math.max(y, frame[3]);
      }
    index.push({ file, frame, hour: Number(file.split('-')[1]), count: rows.length });
    const sections: RailWindowData['sections'] = [];
    const keys = new Map<string, number>();
    const movements = rows.map(({ lines, path, ...rest }) => {
      const key = JSON.stringify([lines, path]);
      let section = keys.get(key);
      if (section === undefined) {
        section = sections.length;
        keys.set(key, section);
        sections.push({ lines, path });
      }
      return { ...rest, section };
    });
    files.set(dir + file + '.json', JSON.stringify({ sections, movements } satisfies RailWindowData));
  }
  files.set(dir + 'traffic.json', JSON.stringify(index));
}
