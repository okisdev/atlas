import { serviceTime } from 'atlas-pipeline/service-day';
import { useEffect, useMemo, useState } from 'react';
import type {
  RailWindowData,
  RailMovement,
  RailWindow,
  RailSchedule,
  RailPoint,
  RailPath,
  Viewport,
} from 'atlas-pipeline/formats';
import { railClock, railDay } from 'atlas-pipeline/rail-calendar';
import { type RailView, railFile, railToday } from '../search/rail.ts';
import { measure, railMotion } from './rail-motion.ts';
import { Waiting, useAsked } from './address.tsx';
import { useWords } from './language.ts';

export interface Playback {
  data: GeoJSON.FeatureCollection;
  focus?: RailPoint;
}

async function windows(key: string) {
  const entries = await Promise.all(
    key.split(',').map(async (version) => {
      const [schedule, windows] = await Promise.all([
        railFile<RailSchedule>(version + '/schedule'),
        railFile<RailWindow[]>(version + '/traffic'),
      ]);
      return { version, schedule, windows };
    }),
  );
  return entries;
}

async function movements(key: string) {
  const files = key.split(',');
  const rows: { version: string; motion: RailMovement }[] = [];
  let next = 0;
  async function load() {
    while (next < files.length) {
      const path = files[next++];
      const { movements, sections } = await railFile<RailWindowData>(path);
      const version = path.split('/')[0];
      for (const { section, ...row } of movements) {
        if (!sections[section]?.path.length) throw new Error('Missing railway segment');
        rows.push({ version, motion: { ...row, ...sections[section] } });
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, files.length) }, load));
  return rows;
}
function marker(
  position: RailPoint,
  id: string,
  number: string,
  day: string,
  bearing?: number,
  solo = false,
): GeoJSON.Feature<GeoJSON.Point> {
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: position },
    properties: { id, number, day, solo, bearing: bearing ?? 0, stopped: bearing === undefined },
  };
}

function useTraffic(
  view: RailView,
  minute: number,
  viewport: Viewport | undefined,
  category: string,
  enabled: boolean,
) {
  const { index, day, line } = view;
  const editions = index.editions.filter((e) => e.from <= day && e.until >= railDay(day, -4)).map((e) => e.version);
  const tables = useAsked(enabled ? editions.join(',') : undefined, windows);
  const hour = 2 * Math.floor(minute / 120);
  const files = tables.value?.flatMap(({ version, windows }) =>
    windows
      .filter((w) => {
        const [west, south, east, north] = w.frame;
        return (
          w.hour === hour &&
          (!viewport ||
            (west <= viewport.east && east >= viewport.west && south <= viewport.north && north >= viewport.south))
        );
      })
      .map((w) => version + '/' + w.file),
  );
  const asks = useAsked(files?.length ? files.join(',') : undefined, movements);
  const samples = useMemo(() => {
    const data = tables.value;
    if (!asks.value || !data) return [];
    const origins = Array.from({ length: 5 }, (_, offset) => railDay(day, -offset));
    const types = new Set(view.lines.map((l) => l.id));
    const limit = types.size !== view.network.lines.length;
    return asks.value.flatMap(({ version, motion }) => {
      const { start, end, number, lines, path, service } = motion;
      if (category && !number.startsWith(category)) return [];
      if (line ? !lines.includes(line.id) : limit && !lines.some((l) => types.has(l))) return [];
      const dates = data.find((t) => t.version === version)?.schedule.days[service];
      if (!dates) return [];
      const sample = measure(path);
      const runs = [];
      for (let i = Math.floor(start / 1440); i <= Math.floor((end - 1) / 1440); i++)
        if (dates.includes(origins[i])) runs.push({ motion, sample, day: origins[i], offset: i * 1440 });
      return runs;
    });
  }, [tables.value, asks.value, day, line, category, view]);
  const features = useMemo(() => {
    const active: GeoJSON.Feature<GeoJSON.Point>[] = [];
    for (const { motion, sample, day, offset } of samples) {
      const clock = minute + offset;
      const { start, end, number, id } = motion;
      if (clock < start || clock >= end) continue;
      const point = sample?.((clock - start) / (end - start), end - start);
      const position = point?.position ?? motion.path[0];
      if (
        viewport &&
        (position[0] < viewport.west ||
          position[0] > viewport.east ||
          position[1] < viewport.south ||
          position[1] > viewport.north)
      )
        continue;
      active.push(marker(position, id, number, day, point?.bearing));
    }
    return active;
  }, [samples, minute, viewport]);
  const waiting = tables.failed || !tables.value ? tables : files?.length && !asks.value ? asks : undefined;
  return { features, waiting };
}

export function RailPlayer({
  view,
  path,
  viewport,
  display,
}: {
  view: RailView;
  path?: RailPath;
  viewport?: Viewport;
  display: (v?: Playback) => void;
}) {
  const { field, rail: w } = useWords();
  const { day, train } = view;
  const first = train?.stops[0][2] ?? 0;
  const last = train?.stops.at(-1)?.[1] ?? 1439;
  const [enabled, setEnabled] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [follow, setFollow] = useState(false);
  const [rate, setRate] = useState(300);
  const [category, setCategory] = useState('');
  const [minute, setMinute] = useState(() =>
    train ? first : day === railToday() ? serviceTime(view.index.timezone).minute : 720,
  );
  const traffic = useTraffic(view, minute, viewport, category, enabled && !train);
  const sampler = useMemo(() => train && railMotion(train, path, view.codes), [train, path, view.codes]);
  const sample = useMemo(() => sampler?.(minute), [sampler, minute]);
  const pending = !train && traffic.waiting;
  useEffect(() => {
    if (!enabled || !playing || pending) return;
    let lastTick = performance.now();
    const tick = setInterval(() => {
      const now = performance.now();
      const delta = (Math.min(now - lastTick, 500) * rate) / 60000;
      lastTick = now;
      if (!document.hidden) setMinute((before) => Math.min(before + delta, last));
    }, 100);
    return () => clearInterval(tick);
  }, [enabled, playing, rate, last, pending]);
  useEffect(() => {
    if (minute >= last) setPlaying(false);
  }, [minute, last]);
  useEffect(() => {
    if (!enabled) return;
    const features = train
      ? sample?.position
        ? [marker(sample.position, train.id, train.numbers[0], day, sample.bearing, true)]
        : []
      : traffic.features;
    display({ data: { type: 'FeatureCollection', features }, focus: follow ? sample?.position : undefined });
  }, [enabled, train, sample, day, traffic.features, follow, display]);
  useEffect(() => () => display(undefined), [display]);
  const next = train?.stops[(sample?.index ?? 0) + 1];
  if (!enabled)
    return (
      <nav className="chips rail-replay">
        <button type="button" disabled={!!train && !path} onClick={() => setEnabled(true)}>
          {train ? w.replay : w.traffic}
        </button>
      </nav>
    );
  return (
    <div className="rail-player">
      <div className="rail-actions">
        <button
          type="button"
          onClick={() => {
            if (minute >= last) setMinute(first);
            setPlaying(!playing);
          }}
        >
          {playing ? w.pause : w.play}
        </button>
        <time>{railClock(Math.floor(minute))}</time>
        <select aria-label={w.speed} value={rate} onChange={(e) => setRate(Number(e.target.value))}>
          {[1, 60, 300, 900, 1800].map((n) => (
            <option key={n} value={n}>
              {n}×
            </option>
          ))}
        </select>
        {train ? (
          <button type="button" aria-pressed={follow} onClick={() => setFollow(!follow)}>
            {w.follow}
          </button>
        ) : (
          <select aria-label={w.category} value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">{w.category}</option>
            {Array.from('GTKCDSVZNY', (k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        )}
        <button
          type="button"
          onClick={() => {
            setPlaying(false);
            setEnabled(false);
            display(undefined);
          }}
          aria-label={w.stop}
        >
          ×
        </button>
      </div>
      <input
        aria-label={w.timeline}
        aria-valuetext={railClock(Math.floor(minute))}
        type="range"
        min={first}
        max={last}
        value={minute}
        step={0.1}
        onChange={(e) => {
          setPlaying(false);
          setMinute(Number(e.target.value));
        }}
      />
      <div className="rail-ticks">
        <span>{railClock(first)}</span>
        <span>{railClock(last)}</span>
      </div>
      <div className="rail-caption">
        <strong>{w.estimate}</strong>
        {train && sample ? (
          <span>
            {sample.status === 'gap'
              ? w.unknown
              : sample.status === 'arrived'
                ? w.arrived
                : sample.status === 'stopped'
                  ? w.dwelling
                  : Math.round(sample.speed ?? 0) + ' km/h'}
            {next && ' · ' + w.nextStop + ' ' + view.codes.get(next[0])?.[field] + ' ' + railClock(next[1])}
          </span>
        ) : pending ? (
          <Waiting {...pending} />
        ) : (
          <span>
            {w.inView} {traffic.features.length}
          </span>
        )}
      </div>
    </div>
  );
}
