import { Kowloon } from './kowloon.tsx';
import { Indoors } from './indoor.tsx';
import { AccessGuide, HKTrains, RailUpdates } from './hk-trains.tsx';
import type { TransitNetwork, TransitPattern, TransitTimes, BoardingPoint } from 'atlas-pipeline/formats';
import { kilometers } from 'atlas-pipeline/distance';
import { serviceClock as clock } from 'atlas-pipeline/service-day';
import { serviceBands, departures, serviceDepartures, callsAt, serviceWindow } from 'atlas-pipeline/transit';
import { BusIcon, SubwayIcon, ArrowLeftRightIcon } from '@mokiea/react/icon';
import { useMemo, useState } from 'react';
import {
  arrivalPattern,
  cityFiles,
  findLines,
  findStops,
  hkPrices,
  patternRoute,
  networkRoute,
  stopRoute,
  titles,
} from '../search/transit.ts';
import { useAsked, Waiting } from './address.tsx';
import { Go, Head, type Shared } from './panel.tsx';
import { Sign } from './mark.tsx';
import { None } from './none.tsx';
import { useWords } from './language.ts';
import { useMore } from './stores.tsx';
import type { CityTransit } from './transit-data.ts';

type Props = Pick<Shared, 'route' | 'go'> & { view: CityTransit; net: TransitNetwork };
function title(p: BoardingPoint | undefined, field: 'name' | 'zh' | 'zhHant') {
  return p ? titles(p)[field] : '';
}
function Badge({ p }: { p: TransitPattern }) {
  return (
    <span className="service-badge" style={{ backgroundColor: p.color }}>
      {p.line}
    </span>
  );
}
function Timings({ p, i, times, day }: { p: TransitPattern; i: number; times: TransitTimes; day: string }) {
  if (p.baseFare) {
    const bands = serviceBands(times, p.id, day);
    return i === 0 && bands.length ? (
      <small>
        {clock(bands[0][1])} · {clock(bands.at(-1)![2])}
      </small>
    ) : null;
  }
  if (p.mode === 'bus') {
    const w = serviceWindow(times, p.id, i, day);
    return <small>{w ? clock(w.first) + ' · ' + clock(w.last) : '—'}</small>;
  }
  const minutes = serviceDepartures(times, p.id, i, day);
  return <small>{minutes.length ? clock(Math.min(...minutes)) + ' · ' + clock(Math.max(...minutes)) : '—'}</small>;
}
function Options({ net, go, route, view }: Props) {
  const w = useWords(),
    l = w.transit;
  const [q, set] = useState('');
  const stops = q.trim() && (net.region === 'hk' || !/^\d{1,3}[a-z]?$/i.test(q.trim())) ? findStops(net, q) : [];
  const lines = findLines(net, q).filter((p) =>
    net.region === 'hk' && !q.trim() && (route.layer ?? 'map') === 'map'
      ? p.mode === 'metro'
      : route.layer === 'tram'
        ? p.mode === 'tram' || p.mode === 'funicular'
        : route.layer === 'light'
          ? p.mode === 'light-rail'
          : route.layer === 'bus'
            ? p.mode === 'bus'
            : route.layer === 'metro'
              ? p.mode !== 'bus'
              : true,
  );
  const selected = route.lines?.split(',') ?? [];
  const toggle = (id: string) =>
    go({
      ...route,
      lines: (selected.includes(id) ? selected.filter((k) => k !== id) : [...selected, id]).join(',') || undefined,
    });
  const { shown, more } = useMore(lines.length);
  return (
    <>
      <nav className="chips rail-filters">
        {(net.region === 'hk' ? (['map', 'light', 'tram'] as const) : (['map', 'bus', 'metro', 'volume'] as const)).map(
          (k) => (
            <span key={k} data-active={(route.layer ?? 'map') === k || undefined}>
              <Go go={go} to={{ ...networkRoute(net.region), layer: k }}>
                {k === 'bus' ? w.guide.bus : l[k]}
              </Go>
            </span>
          ),
        )}
      </nav>
      {net.region === 'sg' && route.layer === 'volume' ? (
        <Volume view={view} net={net} go={go} route={route} />
      ) : (
        <>
          {selected.length > 0 && (
            <nav className="rail-actions rail-picked">
              <button onClick={() => go({ ...route, lines: undefined })}>{w.clear}</button>
              {view.patterns.map((p) => (
                <button key={p.id} onClick={() => toggle(p.id)}>
                  {p.line} ×
                </button>
              ))}
            </nav>
          )}
          <input
            className="rail-input"
            type="search"
            aria-label={l.search}
            placeholder={l.search}
            value={q}
            onChange={(e) => set(e.target.value)}
          />
          <ul className="rows">
            {stops.map(([id, p]) => (
              <li key={id}>
                <Go go={go} to={stopRoute(id, route)}>
                  <b>{title(p, w.field)}</b>
                  <small>{p.codes.join(' · ')}</small>
                </Go>
              </li>
            ))}
            {lines.slice(0, shown).map((p) => (
              <li key={p.id} className="rail-option">
                <button
                  type="button"
                  aria-label={l.pick + ' ' + p.line}
                  aria-pressed={selected.includes(p.id)}
                  disabled={selected.length >= 6 && !selected.includes(p.id)}
                  onClick={() => toggle(p.id)}
                >
                  {selected.includes(p.id) ? '✓' : '+'}
                </button>
                <Go go={go} to={patternRoute(p.id, route)}>
                  <Badge p={p} />
                  <b>{p.mode === 'bus' ? net.points[p.stops[0]].name + ' → ' + p.direction : (p[w.field] ?? p.name)}</b>
                </Go>
              </li>
            ))}
            {more && <li>{more}</li>}
          </ul>
          {!stops.length && !lines.length && <None>{w.missing}</None>}
        </>
      )}
    </>
  );
}
function Volume({ net, view, route, go }: Props) {
  const { transit: l, field, tag } = useWords();
  const data = view.volume.value;
  if (!data) return <Waiting {...view.volume} />;
  const total = (r: number[], i: number) => r[2 * i] + r[2 * i + 1];
  const hour = Math.floor(view.minute / 60);
  const entries = Object.entries(data.counts)
    .filter(([id]) => (route.stop ? id === route.stop : !!net.points[id]))
    .sort((a, b) => total(b[1], hour) - total(a[1], hour));
  const bins = Array.from({ length: 24 }, (_, i) => entries.reduce((sum, [, r]) => sum + total(r, i), 0));
  const max = Math.max(1, ...bins);
  const top = entries.filter(([, bins]) => total(bins, hour) > 0).slice(0, 12);
  return (
    <>
      <h2>
        {data.month} · {l.month}
      </h2>
      <div className="tap-bars">
        {bins.map((v, i) => (
          <button
            key={i}
            aria-label={clock(i * 60) + ' · ' + v.toLocaleString(tag)}
            aria-pressed={hour === i}
            title={clock(i * 60) + ' · ' + v.toLocaleString(tag)}
            onClick={() => go({ ...route, at: clock(i * 60) })}
          >
            <span style={{ height: Math.max(2, (100 * v) / max) + '%' }} />
          </button>
        ))}
      </div>
      <div className="rail-ticks">
        <span>00</span>
        <strong>
          {clock(hour * 60)} · {bins[hour].toLocaleString(tag)}
        </strong>
        <span>23</span>
      </div>
      <p className="rail-note">{l.traffic}</p>
      {top.length ? (
        <ul className="rows volume-rows">
          {top.map(([id, r]) => (
            <li key={id}>
              <Go go={go} to={stopRoute(id, route)}>
                <b>{title(net.points[id], field)}</b>
                <small>
                  {l.in} {r[hour * 2].toLocaleString(tag)} · {l.out} {r[hour * 2 + 1].toLocaleString(tag)}
                </small>
              </Go>
            </li>
          ))}
        </ul>
      ) : (
        <None>{l.earlier}</None>
      )}
    </>
  );
}

function Alerts({ view }: { view: CityTransit }) {
  const { transit: l } = useWords();
  const keys = view.stop?.codes ?? [];
  const status = view.operations;
  return (
    <details className="transit-details">
      <summary>{l.status}</summary>
      {!status ? (
        <p>{l.ops}</p>
      ) : (
        <>
          {status.alerts.map((a, i) => (
            <p key={i}>
              {a.lines.join(' · ')} {a.text}
            </p>
          ))}
          {status.lifts
            .filter((v) => !keys.length || keys.includes(v.station))
            .map((v, i) => (
              <p key={i}>
                {l.lift} · {v.station} {v.text}
              </p>
            ))}
          {status.crowds
            .filter((v) => keys.includes(v.station) && v.until > view.now)
            .map((v, i) => (
              <p key={i}>
                {v.station} · {l[v.level]}
              </p>
            ))}
        </>
      )}
      <a href="https://www.mytransport.sg/trainstatus" target="_blank" rel="noreferrer">
        LTA ↗
      </a>
    </details>
  );
}
function StationSearch({ net, route, go }: Pick<Props, 'net' | 'route' | 'go'>) {
  const { field, transit: l, missing } = useWords();
  const [text, set] = useState('');
  const results = findStops(net, text).filter(([id]) => id !== route.stop);
  return (
    <>
      <input
        className="rail-input"
        type="search"
        aria-label={l.to}
        placeholder={l.to}
        value={text}
        onChange={(e) => set(e.target.value)}
      />
      {text.trim() &&
        (results.length ? (
          <ul className="rows">
            {results.map(([id, p]) => (
              <li key={id}>
                <Go go={go} to={{ ...stopRoute(route.stop!, route), to: id }}>
                  <b>{title(p, field)}</b>
                  <small>{p.codes.join(' · ')}</small>
                </Go>
              </li>
            ))}
          </ul>
        ) : (
          <None>{missing}</None>
        ))}
    </>
  );
}

function HKTrips(props: Props) {
  const { view, net, go, route } = props,
    w = useWords(),
    l = w.transit;
  const rows = view.journeys.value;
  const trip = view.journey;
  return (
    <>
      <nav className="rail-actions">
        {(['fast', 'changes', 'walk', 'direct'] as const).map((t) => (
          <button
            key={t}
            aria-pressed={(route.sort ?? 'fast') === t}
            onClick={() => go({ ...route, sort: t, run: undefined })}
          >
            {t === 'fast' ? l.balanced : t === 'walk' ? l.less : l[t]}
          </button>
        ))}
      </nav>
      {!rows ? (
        <Waiting {...view.journeys} />
      ) : !rows.length ? (
        <None>{w.missing}</None>
      ) : (
        <>
          <nav className="rail-actions trip-options network-options">
            {rows.map((r, i) => (
              <button key={i} aria-pressed={r === trip} onClick={() => go({ ...route, run: String(i) })}>
                <b>{r.legs.flatMap((leg) => ('pattern' in leg ? [leg.pattern.line] : [])).join(' → ') || l.walkStep}</b>
                <small>
                  {r.stops ? r.stops + ' ' + l.stops : ''}
                  {r.walking ? (r.stops ? ' · ' : '') + r.walking + ' m' : ''}
                </small>
              </button>
            ))}
          </nav>
          <ol className="trip-steps">
            {trip?.legs.map((leg, i) => (
              <li key={i}>
                {'pattern' in leg ? (
                  <Go go={go} to={patternRoute(leg.pattern.id, route)}>
                    <Badge p={leg.pattern} />
                    <span>
                      {title(net.points[leg.pattern.stops[leg.from]], w.field)} →{' '}
                      {title(net.points[leg.pattern.stops[leg.to]], w.field)}
                      <small>
                        {title(net.points[leg.pattern.stops.at(-1)!], w.field)} · {leg.to - leg.from} {l.stops}
                      </small>
                    </span>
                  </Go>
                ) : (
                  <Go go={go} to={stopRoute(leg.to, route)}>
                    {l.walkStep} · {title(net.points[leg.from], w.field)} {leg.exit} · {leg.metres} m →{' '}
                    {title(net.points[leg.to], w.field)} {leg.entry}
                  </Go>
                )}
              </li>
            ))}
          </ol>
          <p className="rail-note">{l.untimed}</p>
        </>
      )}
      {view.stop && <ServiceHours point={view.stop} />}
      <Fares {...props} />
    </>
  );
}
function ServiceHours({ point }: { point: BoardingPoint }) {
  const { transit: l, field } = useWords();
  if (!point.arrivalCode) return null;
  const base = 'https://www.mtr.com.hk/' + (field === 'name' ? 'en' : 'ch') + '/customer/services/';
  const id = Object.values(point.fareIds ?? {})[0];
  return (
    <p className="credit">
      <a
        target="_blank"
        rel="noreferrer"
        href={
          base +
          (/^\d/.test(point.arrivalCode)
            ? 'schedule_index.html'
            : 'service_hours_search.php?query_type=search&station=' + id)
        }
      >
        {l.serviceHours} ↗
      </a>{' '}
      ·{' '}
      <a target="_blank" rel="noreferrer" href={base + 'train_service_index.html'}>
        {l.headway} ↗
      </a>
    </p>
  );
}

function Fares({ view, route, go }: Props) {
  const { transit: l } = useWords();
  const [ticket, choose] = useState(0);
  const fares = useAsked('hk', cityFiles.hk.fares);
  const options = fares.value ? hkPrices(fares.value, view.stop!, view.to!) : [];
  const pair = [route.stop!, route.to!].sort((a, b) => a.localeCompare(b)).join(':');
  return (
    <>
      <nav className="rail-actions">
        <button onClick={() => go({ ...route, stop: route.to, to: route.stop, run: undefined })} aria-label={l.swap}>
          <ArrowLeftRightIcon size={17} />
        </button>
      </nav>
      <h2>{l.fare}</h2>
      {!fares.value ? (
        <Waiting {...fares} />
      ) : (
        <>
          <div className="rail-date">
            <select value={ticket} onChange={(e) => choose(Number(e.target.value))} aria-label={l.fare}>
              {l.tickets.map((t, i) => (
                <option key={t} value={i}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          {!options.length ? (
            <p className="rail-note">{l.noFare}</p>
          ) : (
            <ul className="rows">
              {options.map(({ group, prices }) => {
                const cents = prices[ticket];
                return (
                  <li key={group}>
                    <div>
                      <b>{group === 'rail' ? 'MTR' : group === 'light' ? l.light : 'AEL'}</b>
                      <small>{cents == null ? l.noFare : 'HK$' + (cents / 100).toFixed(2)}</small>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="rail-note">{pair === 'hk-ets:hk-tst' ? l.separate : l.baseFare}</p>
        </>
      )}
    </>
  );
}

function Trips({ route, view, go, net }: Props) {
  const w = useWords(),
    l = w.transit;
  const rows = view.plans.value;
  return (
    <>
      <nav className="rail-actions">
        <button
          title={l.swap}
          aria-label={l.swap}
          onClick={() => go({ ...route, stop: route.to, to: route.stop, run: undefined })}
        >
          <ArrowLeftRightIcon size={17} />
        </button>
        {(['fast', 'changes', 'walk', 'direct'] as const).map((s) => (
          <button
            key={s}
            aria-pressed={(route.sort ?? 'fast') === s}
            onClick={() => go({ ...route, sort: s, run: undefined })}
          >
            {s === 'walk' ? l.less : l[s]}
          </button>
        ))}
      </nav>
      {!rows ? (
        <Waiting {...view.plans} />
      ) : !rows.length ? (
        <None>{l.empty}</None>
      ) : (
        <>
          <nav className="rail-actions trip-options">
            {rows.map((r, i) => (
              <button key={i} aria-pressed={r === view.trip} onClick={() => go({ ...route, run: String(i) })}>
                <b>{clock(Math.ceil(r.end))}</b>
                <small>
                  {r.legs.flatMap((leg) => ('pattern' in leg ? [leg.pattern.line] : [])).join(' → ') || l.walkStep}
                </small>
              </button>
            ))}
          </nav>
          {view.trip && (
            <>
              <h2>
                {Math.ceil(view.trip.end - view.minute)} {l.min}
                {view.trip.walking > 0 && ' · ' + l.walkStep + ' ' + view.trip.walking + ' m'}
                {view.trip.fare !== undefined && ' · ≈ S$' + (view.trip.fare / 100).toFixed(2)}
              </h2>
              <ol className="trip-steps">
                {view.trip.legs.map((leg, i) => (
                  <li key={i}>
                    {'pattern' in leg ? (
                      <Go go={go} to={patternRoute(leg.pattern.id, route)}>
                        <Badge p={leg.pattern} />
                        <div>
                          {clock(leg.board)} {title(net.points[leg.pattern.stops[leg.from]], w.field)}
                          <br />
                          {clock(Math.ceil(leg.alight))} {title(net.points[leg.pattern.stops[leg.to]], w.field)}
                          <small>
                            {leg.pattern.direction} · {leg.to - leg.from} {l.stops}
                          </small>
                        </div>
                      </Go>
                    ) : (
                      <Go go={go} to={stopRoute(leg.to, route)}>
                        {l.walkStep} {leg.metres} m → {title(net.points[leg.to], w.field)}
                      </Go>
                    )}
                  </li>
                ))}
              </ol>
              <p className="rail-note">
                {l.estimate} {l.stopOrder}
              </p>
            </>
          )}
        </>
      )}
    </>
  );
}
function Bands({ times, pattern, day }: { times: TransitTimes; pattern: string; day: string }) {
  const { transit: l } = useWords();
  const rows = serviceBands(times, pattern, day);
  if (!rows.length) return <p className="rail-note">{l.noBand}</p>;
  const mins = rows.map((r) => r[3] / 60);
  return (
    <details className="transit-details bands">
      <summary>
        {l.originBands} · {Math.min(...mins)}
        {Math.max(...mins) !== Math.min(...mins) ? '–' + Math.max(...mins) : ''} {l.min}
      </summary>
      <ol className="floor-items">
        {rows.map(([, a, b, n], i) => (
          <li key={i}>
            {clock(a)} – {clock(b)} · {n / 60} {l.min}
          </li>
        ))}
      </ol>
    </details>
  );
}
function Line({ route, view, net, go }: Props) {
  const p = view.pattern!,
    w = useWords(),
    l = w.transit;
  const others = net.patterns.filter((a) => a.line === p.line);
  const times = view.times.value;
  return (
    <>
      {others.length > 1 && (
        <div className="rail-date">
          <select aria-label={l.direction} value={p.id} onChange={(e) => go(patternRoute(e.target.value, route))}>
            {others.map((a) => (
              <option key={a.id} value={a.id}>
                {title(net.points[a.stops[0]], w.field)} →{' '}
                {net.region === 'hk' ? title(net.points[a.stops.at(-1)!], w.field) : a.direction} ({a.stops.length})
              </option>
            ))}
          </select>
        </div>
      )}
      <p className="rail-note">
        {p.stops.length} {l.stops} · {p.operator}
        {p.distance ? ' · ' + p.distance.at(-1) + ' km' : ''}
        {(
          p.mode === 'bus'
            ? !view.shapes.value?.[p.id]
            : p.stops.some((a, i) => i > 0 && !view.rail.value?.[[p.line, p.stops[i - 1], a].join('/')])
        )
          ? ' · ' + l.stopOrder
          : ''}
      </p>
      {p.baseFare && (
        <p className="rail-note">
          {l.posted} · HK${(p.baseFare / 100).toFixed(2)}
        </p>
      )}
      {p.baseFare && times && <Bands times={times} pattern={p.id} day={view.day} />}
      {p.frequency && (
        <details className="transit-details">
          <summary>
            {l.minutes} · {p.frequency.join(' / ')}
          </summary>
          {l.frequency}
        </details>
      )}
      {view.shapes.failed && <Waiting {...view.shapes} />}
      <h2>{net.region === 'hk' ? (view.surface ? l.tram : l.services) : l.times}</h2>
      {(net.region === 'sg' || view.surface) && !times && <Waiting {...view.times} />}
      <ol className="rows rail-calls">
        {p.stops.map((k, i) => (
          <li key={i}>
            <Go go={go} to={stopRoute(k, route)}>
              <i>{i + 1}</i>
              <b>{title(net.points[k], w.field)}</b>
              {times && <Timings p={p} i={i} times={times} day={view.day} />}
            </Go>
          </li>
        ))}
      </ol>
    </>
  );
}
function Board(props: Props) {
  const { net, view, route, go } = props;
  const w = useWords(),
    l = w.transit,
    id = route.stop!,
    stop = view.stop!;
  const calls = useMemo(
    () => callsAt(net, id).filter(({ pattern, index }) => index + 1 < pattern.stops.length),
    [net, id],
  );
  const times = view.times.value;
  const grouped = useMemo(
    () =>
      [
        ...Map.groupBy(calls, ({ pattern: p, index }) =>
          p.mode === 'bus' ? p.id + ':' + index : [p.line, p.direction, p.stops[index + 1]].join('/'),
        ).values(),
      ]
        .map((group) => {
          const first = group[0];
          const minutes =
            times && first.pattern.mode !== 'bus'
              ? group.flatMap(({ pattern, index }) => serviceDepartures(times, pattern.id, index, view.day))
              : [];
          return { ...first, minutes };
        })
        .sort((a, b) => a.pattern.line.localeCompare(b.pattern.line, 'en', { numeric: true })),
    [calls, times, view.day],
  );
  const useLive = !!view.liveStop;
  const exits = view.exits.value
    ?.filter(([k]) => k === id)
    .sort((a, b) => a[1].localeCompare(b[1], w.tag, { numeric: true }));
  const walks = view.walks.value?.links
    .filter(([k]) => k === id)
    .sort((a, b) => a[2] - b[2])
    .slice(0, 10);
  const trains =
    times && !stop.road
      ? calls
          .flatMap(({ pattern, index }) =>
            departures(times, pattern.id, index, view.day)
              .filter((d) => d.minute >= view.minute)
              .slice(0, 2)
              .map((d) => ({ p: pattern, time: d.minute })),
          )
          .sort((a, b) => a.time - b.time)
          .slice(0, 6)
      : [];
  return (
    <>
      <nav className="chips">
        {stop.station && (
          <Go go={go} to={{ place: net.region, station: stop.station }}>
            {w.rail.nearby}
          </Go>
        )}
        {net.region === 'sg' && (
          <Go go={go} to={{ ...stopRoute(id, route), layer: route.layer === 'volume' ? undefined : 'volume' }}>
            {route.layer === 'volume' ? l.times : l.volume}
          </Go>
        )}
      </nav>
      {net.region === 'sg' && route.layer === 'volume' ? (
        <Volume {...props} />
      ) : (
        <>
          {net.region === 'hk' && stop.arrivalCode && /^[A-Z]/.test(stop.arrivalCode) && (
            <Indoors key={id + route.exit} station={id} exit={route.exit} />
          )}
          {net.region === 'hk' && stop.arrivalCode && <HKTrains key={id} stop={stop} net={net} />}
          {net.region === 'hk' && <ServiceHours point={stop} />}
          {net.region === 'hk' && <Kowloon station={id} go={go} />}
          {id === 'hk-air' && (
            <nav className="chips">
              <Go go={go} to={{ place: 'hk', airport: 'HKG' }}>
                HKG · {l.airport}
              </Go>
            </nav>
          )}
          {net.region === 'hk' && stop.arrivalCode && /^[A-Z]/.test(stop.arrivalCode) && (
            <AccessGuide key={id} point={stop} />
          )}
          {stop.special && <p className="rail-note">{l.special}</p>}{' '}
          {!stop.special && <StationSearch net={net} route={route} go={go} />}
          {useLive && (
            <>
              <h2>
                {l.arrival}
                {view.live.value
                  ? ' · ' +
                    new Date(view.live.value.updated).toLocaleTimeString(w.tag, {
                      timeZone: net.timezone,
                      hour12: false,
                    })
                  : ''}
              </h2>
              {view.live.failed ? (
                <div className="rail-actions">
                  <span>{l.stale}</span>
                  <button onClick={view.live.retry}>{w.retry}</button>
                </div>
              ) : !view.live.value ? (
                <Waiting {...view.live} />
              ) : !view.live.value.rows.length ? (
                <p className="rail-note">{l.noBus}</p>
              ) : (
                <ul className="rows connections">
                  {view.live.value.rows.map((v, i) => {
                    const call = arrivalPattern(net, id, v);
                    const p = call?.pattern;
                    const min = Math.ceil((v.time - view.now) / 60000);
                    const row = (
                      <>
                        <b>
                          {v.line} → {net.points[v.destination]?.name ?? p?.direction ?? v.destination}
                          <em>
                            {[
                              v.monitored ? l.live : l.schedule,
                              call && l.point + ' ' + title(net.points[call.pattern.stops[call.index + 1]], w.field),
                              v.load && { SEA: l.seat, SDA: l.stand, LSD: l.crowded }[v.load],
                              v.type,
                              v.accessible && '♿',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </em>
                        </b>
                        <span>{min > 0 ? min + ' ' + l.min : l.due}</span>
                      </>
                    );
                    return (
                      <li key={i}>
                        {p ? (
                          <Go go={go} to={patternRoute(p.id, route)}>
                            {row}
                          </Go>
                        ) : (
                          <div>{row}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
          {trains.length > 0 && (
            <>
              <h2>
                {l.next} · {l.schedule}
              </h2>
              <ul className="rows">
                {trains.map(({ p, time }, i) => (
                  <li key={i}>
                    <Go go={go} to={patternRoute(p.id, route)}>
                      <Badge p={p} />
                      <b>{p.direction}</b>
                      <span>{clock(time)}</span>
                    </Go>
                  </li>
                ))}
              </ul>
            </>
          )}
          {exits && exits.length > 0 && (
            <>
              <h2>{l.exits}</h2>
              <nav className="chips">
                {exits.map(([, ref], i) => (
                  <Go key={i} go={go} to={{ ...route, exit: route.exit === ref ? undefined : ref }}>
                    {ref}
                  </Go>
                ))}
              </nav>
            </>
          )}
          <h2>{net.region === 'hk' ? (view.surface ? l.tram : l.services) : l.times}</h2>
          {(net.region === 'sg' || view.surface) && !times ? (
            <Waiting {...view.times} />
          ) : (
            <ul className="rows connections">
              {grouped.map(({ pattern: p, index: i, minutes }) => (
                <li key={p.id + ' ' + i}>
                  <Go to={patternRoute(p.id, route)} go={go}>
                    <Badge p={p} />
                    <b>
                      {net.region === 'hk' ? title(net.points[p.stops.at(-1)!], w.field) : p.direction}
                      <em>
                        {i + 1} · {l.point} {title(net.points[p.stops[i + 1]], w.field)}
                      </em>
                    </b>
                    {minutes.length ? (
                      <small>{clock(Math.min(...minutes)) + ' · ' + clock(Math.max(...minutes))}</small>
                    ) : (
                      times && <Timings p={p} i={i} times={times} day={view.day} />
                    )}
                  </Go>
                </li>
              ))}
            </ul>
          )}
          {view.exits.failed && <Waiting {...view.exits} />}
          {view.walks.failed && <Waiting {...view.walks} />}
          {walks && walks.length > 0 && (
            <>
              <h2>{l.walk}</h2>
              <ul className="rows">
                {walks.map(([, key, m, exit, entry]) => (
                  <li key={key}>
                    <Go go={go} to={stopRoute(key, route)}>
                      <b>{title(net.points[key], w.field)}</b>
                      <small>
                        {exit && entry ? exit + ' → ' + entry : net.points[key].codes[0]} · {m} m
                      </small>
                    </Go>
                  </li>
                ))}
              </ul>
              <p className="rail-note">{net.region === 'hk' ? l.footHK : l.foot}</p>
            </>
          )}
        </>
      )}
    </>
  );
}

export function TransitPanel({ view, ...shared }: Shared & { view: CityTransit }) {
  const { go, route: r } = shared,
    w = useWords(),
    l = w.transit;
  const { stop, pattern, to, network } = view;
  const net = network.value;
  const head = stop
    ? title(stop, w.field) + (to ? ' → ' + title(to, w.field) : '')
    : pattern
      ? pattern.line +
        ' → ' +
        (net?.region === 'hk' ? title(net.points[pattern.stops.at(-1)!], w.field) : pattern.direction)
      : r.transit === 'hk'
        ? l.hk
        : l.title;
  const sub = stop
    ? [stop.codes.join(' · '), stop.road, r.exit].filter(Boolean).join(' · ')
    : pattern
      ? title(net?.points[pattern.stops[0]], w.field)
      : net
        ? net.region === 'hk'
          ? 'MTR · ' + l.light + ' · ' + l.tram
          : 'MRT · LRT · ' + w.guide.bus
        : undefined;
  const home = !r.stop && !r.pattern;
  const date = (day?: string, at?: string) => go({ ...r, day, at, run: undefined });
  const props = net && { ...shared, view, net };
  return (
    <>
      <Head
        go={go}
        title={head}
        back={
          r.to && r.stop && stop
            ? stopRoute(r.stop, r)
            : home
              ? { place: r.transit, kind: 'travel' }
              : networkRoute(net?.region ?? 'sg')
        }
        note={sub}
        mark={<Sign>{r.transit === 'hk' || (stop && !stop.road) ? <SubwayIcon /> : <BusIcon />}</Sign>}
      />
      {!props ? (
        <Waiting {...network} />
      ) : (
        <>
          {(net?.region === 'sg' || view.surface) && !home && (
            <div className="rail-date transit-date">
              <input
                aria-label={w.rail.date}
                type="date"
                min={net?.start}
                max={net?.end}
                value={view.day}
                onChange={(e) => date(e.target.value, r.at)}
              />
              {!view.surface && (
                <input
                  aria-label={l.depart}
                  type="time"
                  value={clock(view.minute)}
                  onChange={(e) => date(view.day, e.target.value)}
                />
              )}
              {(r.at || r.day) && <button onClick={() => date()}>{l.now}</button>}
            </div>
          )}
          {view.outside ? (
            <None>{l.earlier}</None>
          ) : (r.stop && !stop) || (r.pattern && !pattern) || (r.to && !to) ? (
            <None>{w.missing}</None>
          ) : to ? (
            net?.region === 'hk' ? (
              <HKTrips {...props} />
            ) : (
              <Trips {...props} />
            )
          ) : pattern ? (
            <Line {...props} />
          ) : stop ? (
            <Board {...props} />
          ) : (
            <Options {...props} />
          )}
          {view.rail.failed && <Waiting {...view.rail} />}
          {net?.region === 'hk' ? <RailUpdates /> : <Alerts view={view} />}
          <small className="credit">
            {net?.region === 'hk' ? 'HKT' : 'SGT'} ·{' '}
            <a href="/latest/NOTICE.txt" target="_blank" rel="noreferrer">
              {net?.region === 'hk' ? (view.surface ? 'TD · DATA.GOV.HK' : 'MTR · DATA.GOV.HK') : 'LTA DataMall'}
            </a>{' '}
            · {net?.version}
            {stop?.road && ' · ArriveLah'}
          </small>
        </>
      )}
    </>
  );
}

export function TransitLinks({
  network,
  airport,
  position,
  go,
  station,
}: Pick<Shared, 'go'> & { network: 'sg' | 'hk'; airport?: string; position?: [number, number]; station?: string }) {
  const { transit: l, field } = useWords();
  const requested = useAsked(position || station ? network : undefined, cityFiles[network].network);
  if (!requested.value) return requested.failed ? <Waiting {...requested} /> : null;
  const { points, region } = requested.value;
  const route = networkRoute(region);
  if (network === 'hk' && station === 'hk-wek') return <Kowloon go={go} station={station} />;
  if (airport === 'HKG')
    return (
      <nav className="chips">
        <Go go={go} to={stopRoute('hk-air', route)}>
          {l.hk} · AIR
        </Go>
        <Go go={go} to={patternRoute('AEL.DT', route)}>
          AEL · {l.hk}
        </Go>
      </nav>
    );
  if (station && Object.hasOwn(points, station))
    return (
      <nav className="chips rail-link">
        <Go go={go} to={stopRoute(station, route)}>
          <SubwayIcon size={16} />
          {region === 'hk' ? l.hk : l.title} · {points[station].codes.join(' · ')}
        </Go>
      </nav>
    );
  if (!position) return null;
  const near = Object.entries(points)
    .map(([id, p]) => ({ id, p, m: Math.round(1000 * kilometers(position, p.position)) }))
    .filter((r) => r.m <= 1200)
    .sort((a, b) => a.m - b.m);
  const show = near.slice(0, 5);
  const rail = near.find((r) => !r.p.road && (region !== 'hk' || r.p.arrivalCode));
  if (rail && !show.includes(rail)) show.push(rail);
  return !show.length ? null : (
    <details className="transit-details">
      <summary>
        {l.near} · {l.straight}
      </summary>
      <ul className="rows">
        {show.map(({ id, p, m }) => (
          <li key={id}>
            <Go go={go} to={stopRoute(id, route)}>
              <b>{title(p, field)}</b>
              <small>
                {p.codes[0]} · {m} m
              </small>
            </Go>
          </li>
        ))}
      </ul>
    </details>
  );
}
