import { RailPlayer, type Playback } from './rail-player.tsx';
import type { Viewport } from 'atlas-pipeline/formats';
import { useMemo, useState } from 'react';
import { ChevronLeftIcon, ChevronRightIcon, LocomotiveIcon, MapPinIcon } from '@mokiea/react/icon';
import { Kowloon } from './kowloon.tsx';
import { railClock, railDay } from 'atlas-pipeline/rail-calendar';
import type { RailPath, RailStation } from 'atlas-pipeline/formats';
import {
  boardLink,
  lineLink,
  lineMatches,
  national,
  railToday,
  stationMatches,
  trainLink,
  type RailView,
} from '../search/rail.ts';
import { kilometers } from 'atlas-pipeline/distance';
import { stationsAt } from '../search/read.ts';
import { type Asked, Waiting, useAsked } from './address.tsx';
import { useWords } from './language.ts';
import { Sign } from './mark.tsx';
import { None } from './none.tsx';
import { Go, Head, type Shared } from './panel.tsx';
import { useMore } from './stores.tsx';

type Props = Shared & { view: RailView };
function RailDates({ route, go, view }: Props) {
  const { rail: w } = useWords();
  const { day, index } = view;
  const first = index.editions.at(-1)!.from,
    last = index.editions[0].until;
  const valid = /^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(Date.parse(day));
  const chosen = valid ? day : last;
  const step = (n: number) => go({ ...route, day: railDay(chosen, n), run: undefined });
  const today = railToday();
  return (
    <div className="rail-date">
      <button type="button" aria-label={w.previous} disabled={chosen <= first} onClick={() => step(-1)}>
        <ChevronLeftIcon />
      </button>
      <input
        type="date"
        aria-label={w.date}
        min={first}
        max={last}
        value={chosen}
        onChange={(e) => {
          if (e.target.value) go({ ...route, day: e.target.value, run: undefined });
        }}
      />
      <button type="button" aria-label={w.next} disabled={chosen >= last} onClick={() => step(1)}>
        <ChevronRightIcon />
      </button>
      {day !== today && today >= first && today <= last && (
        <button type="button" onClick={() => go({ ...route, day: today, run: undefined })}>
          {w.local}
        </button>
      )}
    </div>
  );
}
function Stations({ stations, go, view, choose = false }: Props & { stations: RailStation[]; choose?: boolean }) {
  const { field } = useWords();
  const { shown, more } = useMore(stations.length);
  return (
    <ul className="rows">
      {stations.slice(0, shown).map((stop) => (
        <li key={stop.id}>
          <Go go={go} to={choose ? boardLink(view.station!.id, view.day, stop.id) : boardLink(stop.id, view.day)}>
            <i>
              <MapPinIcon />
            </i>
            <b>{stop[field]}</b>
            <small>{stop.codes.join(' · ')}</small>
            <ChevronRightIcon />
          </Go>
        </li>
      ))}
      {more && <li>{more}</li>}
    </ul>
  );
}

function Lines(props: Props) {
  const { view, route, go } = props;
  const { rail: w, field } = useWords();
  const [query, setQuery] = useState('');
  const missingText = useWords().missing;
  const options = useMemo(
    () => view.network.lines.filter((l) => !route.tier || l.kind === route.tier),
    [view.network, route.tier],
  );
  const lines = useMemo(() => lineMatches(options, query), [query, options]);
  const picks = new Set(route.lines?.split(',').filter(Boolean));
  const toggle = (id: string) => {
    if (picks.has(id)) picks.delete(id);
    else picks.add(id);
    go({ ...route, lines: [...picks].join(',') || undefined });
  };
  const { shown, more } = useMore(lines.length);
  return (
    <>
      <nav className="chips rail-filters" aria-label={w.filter}>
        {(['all', 'high-speed', 'conventional', 'intercity', 'suburban'] as const).map((kind) => (
          <span key={kind} data-active={(route.tier ?? 'all') === kind || undefined}>
            <Go
              to={{ ...national, lines: route.lines, day: view.day, tier: kind === 'all' ? undefined : kind }}
              go={go}
            >
              {w[kind]}
            </Go>
          </span>
        ))}
      </nav>
      {picks.size > 0 && (
        <div className="rail-actions rail-picked">
          <button type="button" onClick={() => go({ ...route, lines: undefined })}>
            {w.clear}
          </button>
          {view.lines.map((l) => (
            <button type="button" key={l.id} onClick={() => toggle(l.id)}>
              {l[field]} ×
            </button>
          ))}
        </div>
      )}
      <input
        className="rail-input"
        type="search"
        aria-label={w.search}
        placeholder={w.search}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <ul className="rows">
        {lines.slice(0, shown).map((l) => (
          <li className="rail-option" key={l.id}>
            <button
              type="button"
              aria-label={w.pick + ' ' + l[field]}
              aria-pressed={picks.has(l.id)}
              onClick={() => toggle(l.id)}
            >
              {picks.has(l.id) ? '✓' : '+'}
            </button>
            <Go to={lineLink(l.id, view.day)} go={go}>
              <i>
                <span className={'rail-key ' + l.kind} />
              </i>
              <b>{l[field]}</b>
              <small>{w[l.kind]}</small>
            </Go>
          </li>
        ))}
        {more && <li>{more}</li>}
      </ul>
      {!lines.length && <None>{missingText}</None>}
    </>
  );
}

function LocalLinks({ view, directory, go }: Props) {
  const { field, empty, rail: w } = useWords();
  const [open, setOpen] = useState(false);
  const station = view.station!;
  const stations = useAsked(open ? (station.id === 'cn-xja' ? 'hk' : 'cn') : undefined, stationsAt);
  const position = station.position;
  if (!position) return null;
  const nearby =
    stations.value?.flatMap((stop) => {
      if (stop.type === 'railway' || station.links.includes(stop.id)) return [];
      const km = kilometers(position, stop.position);
      return km <= 1 ? [{ to: { place: stop.region, station: stop.id }, name: stop[field], km, id: stop.id }] : [];
    }) ?? [];
  const air = directory.airports.flatMap((a) => {
    const km = kilometers(position, a.position);
    return km <= 4 ? [{ to: { place: a.region, airport: a.iata }, name: a[field], km, id: a.iata }] : [];
  });
  const matches = [...nearby, ...air].sort((a, b) => a.km - b.km);
  return (
    <details className="rail-related" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{w.connections}</summary>
      {open &&
        (!stations.value ? (
          <Waiting {...stations} />
        ) : matches.length ? (
          <ul className="rows">
            {matches.map((m) => (
              <li key={m.id}>
                <Go to={m.to} go={go}>
                  <i>
                    <MapPinIcon />
                  </i>
                  <b>{m.name}</b>
                  <small>{Math.round(m.km * 1000)} m</small>
                </Go>
              </li>
            ))}
          </ul>
        ) : (
          <None>{empty}</None>
        ))}
    </details>
  );
}

function Board(props: Props) {
  const { view, go } = props;
  const { rail: w, field, empty } = useWords();
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<'arrivals' | 'departures' | 'all'>('all');
  const { station, board, to } = view;
  const matches = useMemo(
    () =>
      query
        ? stationMatches(view.stations, query)
            .filter((s) => s.id !== station?.id)
            .slice(0, 8)
        : [],
    [query, view.stations, station],
  );
  const atStation = (row: NonNullable<RailView['board']>[number]) => {
    const offset = (Date.parse(view.day) - Date.parse(row.day)) / 60000;
    const arrivalOnly =
      !to && (row.index === row.trip.stops.length - 1 || mode === 'arrivals' || row.departure - offset >= 1440);
    return { ...row, arrivalOnly, offset, time: (arrivalOnly ? row.arrival : row.departure) - offset };
  };
  const rows = (board ?? [])
    .filter(
      (row) =>
        mode === 'all' ||
        to ||
        (mode === 'departures'
          ? row.index < row.trip.stops.length - 1 && railDay(row.day, Math.floor(row.departure / 1440)) === view.day
          : row.index > 0 && railDay(row.day, Math.floor(row.arrival / 1440)) === view.day),
    )
    .map(atStation)
    .sort((a, b) => a.time - b.time);
  const { shown, more } = useMore(rows.length);
  if (!station) return null;
  return (
    <>
      {station.links.includes('hk-wek') && <Kowloon station="hk-wek" go={go} />}
      {station.position || station.links.length || view.lines.length ? (
        <details className="rail-related rail-interchange">
          <summary>
            {w.nearby} · {w.routes}
          </summary>
          <div className="rail-actions">
            {station.links.map((link) => (
              <Go key={link} go={go} to={{ station: link, place: link.split('-')[0] }}>
                {w.nearby} · {link.split('-')[1].toUpperCase()}
              </Go>
            ))}
            {!station.position && <span>{w.noPoint}</span>}
          </div>
          <LocalLinks {...props} />
          {view.lines.length > 0 && (
            <details className="rail-related">
              <summary>
                {w.routes} · {view.lines.length}
              </summary>
              <nav className="chips">
                {view.lines.map((l) => (
                  <Go key={l.id} to={lineLink(l.id, view.day)} go={go}>
                    {l[field]}
                  </Go>
                ))}
              </nav>
            </details>
          )}
        </details>
      ) : (
        <p className="rail-note">{w.noPoint}</p>
      )}
      {to ? (
        <nav className="chips">
          <Go to={boardLink(station.id, view.day)} go={go}>
            {w.direct} · {to[field]} ×
          </Go>
        </nav>
      ) : (
        <>
          <input
            type="search"
            className="rail-input"
            aria-label={w.choose}
            placeholder={w.choose}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (matches.length ? <Stations {...props} stations={matches} choose /> : <None>{empty}</None>)}
        </>
      )}
      {!query && (
        <>
          <div className="rail-actions">
            {!to &&
              (['all', 'departures', 'arrivals'] as const).map((k) => (
                <button type="button" key={k} aria-pressed={k === mode} onClick={() => setMode(k)}>
                  {k === 'all' ? w.board : w[k]}
                </button>
              ))}
            <span>{rows.length}</span>
          </div>
          <ul className="rows">
            {rows.slice(0, shown).map(({ trip, index, day, departure, arrival, arrivalOnly, offset }) => {
              const other = to ?? view.codes.get((arrivalOnly ? trip.stops[0] : trip.stops.at(-1)!)[0]);
              const time = to
                ? railClock(departure - offset) + ' → ' + railClock(arrival - offset)
                : railClock((arrivalOnly ? arrival : departure) - offset);
              return (
                <li key={day + trip.id + ':' + index}>
                  <Go to={trainLink(trip, day)} go={go}>
                    <b>
                      {trip.numbers.join('/')} · {arrivalOnly ? '←' : '→'} {other?.[field]}
                    </b>
                    <small>{time}</small>
                  </Go>
                </li>
              );
            })}
            {more && <li>{more}</li>}
          </ul>
          {!rows.length && <None>{empty}</None>}
        </>
      )}
    </>
  );
}

function Calls({ view, go, path }: Props & { path: Asked<RailPath> }) {
  const loading = useWords().looking;
  const { rail: w, field } = useWords();
  const { train, variants, day, codes, runs } = view;
  if (!train) return null;

  const status = !path.value
    ? loading
    : !path.value.segments.some(Boolean)
      ? w.unknown
      : path.value.segments.some((s) => !s)
        ? w.gap
        : path.value.segments.some((s) => s?.confidence === 'inferred')
          ? w.via
          : w.osm;
  const lines = new Set(path.value?.segments.flatMap((s) => s?.lines ?? []));
  const connected = view.network.lines.filter((l) => lines.has(l.id));
  return (
    <>
      {variants.length > 1 && (
        <nav className="chips">
          {variants.map((t) => (
            <Go key={t.id} to={trainLink(t, day)} go={go}>
              {codes.get(t.stops.at(-1)![0])?.[field]}
            </Go>
          ))}
        </nav>
      )}
      {!runs && <None>{w.noService}</None>}
      {runs &&
        (path.failed ? (
          <Waiting {...path} />
        ) : connected.length ? (
          <details className="rail-related">
            <summary className="rail-note">
              {status} · {connected.length}
            </summary>
            <nav className="chips">
              {connected.map((l) => (
                <Go key={l.id} go={go} to={lineLink(l.id, day)}>
                  {l[field]}
                </Go>
              ))}
            </nav>
          </details>
        ) : (
          <p className="rail-note">{status}</p>
        ))}
      <ul className="rows rail-calls">
        {train.stops.map(([code, arrival, departure], index) => {
          const station = codes.get(code);
          if (!station) return null;
          return (
            <li key={index}>
              {index > 0 && runs && path.value && !path.value.segments[index - 1] && (
                <div className="rail-gap">{w.unknown}</div>
              )}
              <Go go={go} to={boardLink(station.id, railDay(day, Math.floor(departure / 1440)))}>
                <i>{index + 1}</i>
                <b>{station[field]}</b>
                <small>{!index ? w.origin : index === train.stops.length - 1 ? w.dest : w.calling}</small>
                <span>
                  {!index
                    ? railClock(departure)
                    : index === train.stops.length - 1 || arrival === departure
                      ? railClock(arrival)
                      : railClock(arrival) + ' · ' + railClock(departure)}
                </span>
              </Go>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function RailPanel({
  directory,
  viewport,
  display,
  asked,
  path,
  route,
  go,
}: Shared & {
  asked: Asked<RailView>;
  path: Asked<RailPath>;
  viewport?: Viewport;
  display: (v?: Playback) => void;
}) {
  const words = useWords(),
    { rail: w, field } = words;
  const { value: view } = asked;
  const fallback = <Head title={w.network} back={national} go={go} />;
  if (!view)
    return (
      <>
        {fallback}
        <Waiting {...asked} />
      </>
    );
  const { station, to, train, day, line, facility, edition, codes } = view;
  const props = { view, route, go, directory };
  const title =
    train?.numbers.join('/') ?? station?.[field] ?? line?.[field] ?? facility?.[field] ?? route.train ?? w.network;
  const note = train
    ? [codes.get(train.stops[0][0])?.[field], codes.get(train.stops.at(-1)![0])?.[field]].join(' → ')
    : station
      ? station.codes.join(' · ')
      : line
        ? w[line.kind]
        : facility
          ? facility.type === 'junction'
            ? w.junction
            : facility.type === 'halt'
              ? w.halt
              : /动车所|动车运用所|车辆段|机务段|动车段/.test(facility.zh)
                ? w.depot
                : facility.type === 'yard'
                  ? w.yard
                  : w.loc
          : w.times;
  const home = !route.train && !route.from && !route.line && !route.facility;
  return (
    <>
      <Head
        title={title}
        note={note}
        mark={
          <Sign>
            <LocomotiveIcon />
          </Sign>
        }
        go={go}
        back={home ? { place: 'cn', kind: 'travel', type: 'railway' } : { ...national, day }}
      />
      <RailDates {...props} />
      {edition && (home || line || (train && view.runs)) && (
        <RailPlayer
          key={day + (line?.id ?? train?.id ?? route.tier ?? 'network')}
          view={view}
          path={path.value}
          viewport={viewport}
          display={display}
        />
      )}
      {!edition ? (
        <>
          <None>{w.dateMissing}</None>
          <nav className="chips">
            <Go go={go} to={{ ...route, day: view.index.editions[0].version, run: undefined }}>
              {w.historical}
            </Go>
          </nav>
        </>
      ) : (route.from && !station) ||
        (route.to && !to) ||
        (route.train && !train) ||
        (route.line && !line) ||
        (route.facility && !facility) ? (
        <None>{words.missing}</None>
      ) : train ? (
        <Calls {...props} path={path} />
      ) : station ? (
        <Board {...props} key={station.id + (to?.id ?? '')} />
      ) : line ? (
        <>
          <p className="rail-note">
            {[line.ref, w.tracks + ' · ' + Math.round(line.distance) + ' km'].filter(Boolean).join(' · ')}
          </p>
          <h2>
            {w.near} · {line.stops.length}
          </h2>
          <Stations {...props} stations={view.stations.filter((s) => line.stops.includes(s.id))} />
        </>
      ) : facility ? (
        <p className="rail-note">
          {facility.code} · {facility.position.toReversed().join(', ')}
        </p>
      ) : (
        <Lines {...props} />
      )}
      <small className="credit">
        {w.times} · {edition && w.data + ' ' + edition.version + ' · '}
        <a href="/latest/NOTICE.txt" target="_blank" rel="noreferrer">
          {words.data.license}
        </a>
      </small>
    </>
  );
}
