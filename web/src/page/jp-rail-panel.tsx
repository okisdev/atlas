import type { JpHub, JpOperator, JpRailMode, JpRailStation, JpServiceLine } from 'atlas-pipeline/formats';
import {
  ArrowLeftRightIcon,
  ChevronRightIcon,
  GlobeIcon,
  LocomotiveIcon,
  MapPinIcon,
  SubwayIcon,
} from '@mokiea/react/icon';
import { useMemo, useState } from 'react';
import {
  JP_PREFECTURES,
  formatJstMin,
  jpFareTable,
  jpHome,
  jpHubLink,
  jpLookupFare,
  jpOperatorLink,
  jpPlanLink,
  jpScheduleFeed,
  jpServiceLink,
  jpStationCalendars,
  jpStationDepartures,
  jpStationLink,
  jstMinutesNow,
  searchJpRail,
  toeiLiveLineOf,
  type JpCore,
} from '../search/jp-rail.ts';
import { Waiting, useAsked } from './address.tsx';
import { Indoors } from './indoor.tsx';
import type { JpRailView } from './jp-rail-map.ts';
import { useWords } from './language.ts';
import { Sign } from './mark.tsx';
import { None } from './none.tsx';
import { Fact, Go, Head, type Shared } from './panel.tsx';
import { useMore } from './stores.tsx';

type Props = Pick<Shared, 'route' | 'go'> & { view: JpRailView; core: JpCore };

function ColorBadge({ color, text }: { color: string; text: string }) {
  return (
    <span className="service-badge" style={{ backgroundColor: color }}>
      {text}
    </span>
  );
}

function EvidenceNote({ tier }: { tier: 'live' | 'schedule' | 'topology' }) {
  const { jpRail: w } = useWords();
  return (
    <p className="rail-note">
      <strong>{w.evidence[tier]}</strong> · {w.evidenceNote[tier]}
    </p>
  );
}

function StationDeparturesAndFares({
  station,
  feedId,
  fareFile,
}: {
  station: JpRailStation;
  feedId: string;
  fareFile?: string;
}) {
  const { jpRail: w, field } = useWords();
  const feed = useAsked(feedId, jpScheduleFeed);
  const fares = useAsked(fareFile ? feedId : undefined, jpFareTable);
  const [selectedCal, setSelectedCal] = useState<number>();
  const [showAll, setShowAll] = useState(false);
  const [destStop, setDestStop] = useState('');

  const data = feed.value;
  const activeCals = useMemo(() => (data ? jpStationCalendars(data, station.id) : []), [data, station.id]);
  const calIdx = selectedCal !== undefined && activeCals.includes(selectedCal) ? selectedCal : (activeCals[0] ?? 0);
  const nowMin = useMemo(() => jstMinutesNow(), []);
  const departures = useMemo(
    () => (data ? jpStationDepartures(data, station.id, calIdx) : []),
    [data, station.id, calIdx],
  );
  const upcoming = useMemo(() => departures.filter((d) => d.minutes >= nowMin - 1).slice(0, 14), [departures, nowMin]);
  const visible = showAll ? departures.slice(0, 120) : upcoming.length ? upcoming : departures.slice(0, 14);

  const originStopId = useMemo(
    () => (data ? Object.entries(data.stops).find(([, s]) => s.station === station.id)?.[0] : undefined),
    [data, station.id],
  );
  const fareDestOptions = useMemo(() => {
    if (!data) return [];
    return Object.entries(data.stops)
      .filter(([id]) => id !== originStopId)
      .sort((a, b) => (a[1].code ?? a[1].local).localeCompare(b[1].code ?? b[1].local));
  }, [data, originStopId]);
  const lookedUpFare = useMemo(() => {
    if (!fares.value || !originStopId) return undefined;
    if (fares.value.flat) return jpLookupFare(fares.value, originStopId, destStop || originStopId);
    if (!destStop) return undefined;
    return jpLookupFare(fares.value, originStopId, destStop);
  }, [fares.value, originStopId, destStop]);

  if (!data) return <Waiting {...feed} />;

  return (
    <>
      <details className="transit-details" open>
        <summary>
          {w.departures} · {departures.length}
        </summary>
        {activeCals.length > 1 && (
          <div className="rail-date">
            <select aria-label={w.departures} value={calIdx} onChange={(e) => setSelectedCal(Number(e.target.value))}>
              {activeCals.map((i) => {
                const c = data.calendars[i];
                return (
                  <option key={c.id} value={i}>
                    {field === 'name' ? c.label : c.local}
                  </option>
                );
              })}
            </select>
          </div>
        )}
        <div className="rail-actions">
          <button type="button" aria-pressed={!showAll} onClick={() => setShowAll(false)}>
            {w.upcoming}
          </button>
          <button type="button" aria-pressed={showAll} onClick={() => setShowAll(true)}>
            {w.allDepartures} ({departures.length})
          </button>
        </div>
        <ul className="rows rail-calls">
          {visible.map((row, idx) => {
            const route = data.routes[row.routeIdx];
            const tt = data.trainTypes[row.typeKey];
            const destText = field === 'name' ? row.destName : row.destLocal;
            return (
              <li key={idx}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '6px 4px',
                    width: '100%',
                    boxSizing: 'border-box',
                    overflow: 'hidden',
                  }}
                >
                  <span style={{ flexShrink: 0 }}>{formatJstMin(row.minutes)}</span>
                  {route && <ColorBadge color={route.color ?? '#556'} text={route.code ?? route.local.slice(0, 2)} />}
                  <b
                    style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  >
                    → {destText}
                  </b>
                  <small
                    style={{
                      flexShrink: 0,
                      maxWidth: '38%',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {field === 'name' ? (tt?.name ?? row.typeKey) : (tt?.local ?? row.typeKey)}
                    {row.trainNo ? ' · ' + row.trainNo : ''}
                  </small>
                </div>
              </li>
            );
          })}
        </ul>
      </details>

      {fareFile && fares.value && originStopId && (
        <details className="transit-details">
          <summary>{w.fares}</summary>
          {fares.value.flat ? (
            <p>
              <strong>{w.flatFare}:</strong> ¥{fares.value.flat[0]}
            </p>
          ) : (
            <>
              <div className="rail-date">
                <select aria-label={w.selectDest} value={destStop} onChange={(e) => setDestStop(e.target.value)}>
                  <option value="">{w.selectDest}</option>
                  {fareDestOptions.map(([id, s]) => (
                    <option key={id} value={id}>
                      {(s.code ? s.code + ' ' : '') + (field === 'name' ? s.name : s.local)}
                    </option>
                  ))}
                </select>
              </div>
              {lookedUpFare && (
                <p>
                  {lookedUpFare.ic !== undefined && (
                    <>
                      <strong>{w.adultIc}:</strong> ¥{lookedUpFare.ic} ·{' '}
                    </>
                  )}
                  <strong>{w.adultTicket}:</strong> ¥{lookedUpFare.ticket}
                  {lookedUpFare.childIc !== undefined && (
                    <>
                      {' '}
                      · {w.childIc}: ¥{lookedUpFare.childIc}
                    </>
                  )}
                  {lookedUpFare.childTicket !== undefined && (
                    <>
                      {' '}
                      · {w.childTicket}: ¥{lookedUpFare.childTicket}
                    </>
                  )}
                </p>
              )}
            </>
          )}
        </details>
      )}
    </>
  );
}

function OperatorCard({ core, operator, go }: { core: JpCore; operator: JpOperator; go: Shared['go'] }) {
  const { jpRail: w, field } = useWords();
  const svcs = useMemo(
    () =>
      core.services
        .filter((s) => s.operator === operator.id || s.operators?.includes(operator.id))
        .sort((a, b) => b.stops.length - a.stops.length),
    [core, operator.id],
  );
  const statLines = useMemo(
    () => core.lines.filter((l) => l.operator === operator.id).sort((a, b) => b.lengthKm - a.lengthKm),
    [core, operator.id],
  );
  const { shown, more } = useMore(svcs.length);

  return (
    <>
      <Head
        title={operator[field]}
        note={[
          operator.local !== operator[field] && operator.local,
          w.evidence[operator.evidence],
          w.stops(operator.stations),
        ]
          .filter(Boolean)
          .join(' · ')}
        mark={
          <Sign>
            <LocomotiveIcon />
          </Sign>
        }
        back={{ ...jpHome, layer: 'operators' }}
        go={go}
      />
      <EvidenceNote tier={operator.evidence} />
      <dl className="facts">
        {operator.url && <Fact sign={<GlobeIcon />} label={w.officialSite} values={[operator.url]} href={(u) => u} />}
        {operator.statusUrl && operator.statusUrl !== operator.url && (
          <Fact sign={<GlobeIcon />} label={w.liveStatus} values={[operator.statusUrl]} href={(u) => u} />
        )}
        <Fact
          sign={<MapPinIcon />}
          label={w.allPrefectures}
          values={operator.prefectures.map((p) => JP_PREFECTURES[p]?.[field] ?? p)}
        />
      </dl>
      {svcs.length > 0 && (
        <section>
          <h2>
            <SubwayIcon />
            {w.tabs.services} · {svcs.length}
          </h2>
          <ul className="rows">
            {svcs.slice(0, shown).map((s) => (
              <li key={s.id}>
                <Go to={jpServiceLink(s.id)} go={go}>
                  <ColorBadge color={s.color} text={s.code ?? w.modes[s.mode].slice(0, 2)} />
                  <b>{s[field]}</b>
                  <small>{w.stops(s.stops.length)}</small>
                  <ChevronRightIcon />
                </Go>
              </li>
            ))}
            {more && <li>{more}</li>}
          </ul>
        </section>
      )}
      {statLines.length > 0 && (
        <details className="transit-details" open={svcs.length === 0}>
          <summary>
            {w.statutoryLines} · {statLines.length}
          </summary>
          <ul className="rows">
            {statLines.map((ln) => (
              <li key={ln.id}>
                <Go to={ln.stations[0] ? jpStationLink(ln.stations[0]) : jpOperatorLink(operator.id)} go={go}>
                  <ColorBadge color={ln.color} text={ln.lengthKm + 'km'} />
                  <b>{ln[field]}</b>
                  <small>{w.stops(ln.stations.length)}</small>
                </Go>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function ServiceCard({
  core,
  service,
  view,
  route,
  go,
}: {
  core: JpCore;
  service: JpServiceLine;
  view: JpRailView;
  route: Shared['route'];
  go: Shared['go'];
}) {
  const { jpRail: w, field } = useWords();
  const operator = core.operatorById.get(service.operator);
  const activeTier = route.tier ? service.tiers?.find((t) => t.id === route.tier) : undefined;
  const stopIds = activeTier?.stops.length ? activeTier.stops : service.stops;
  const corridors = core.throughByService.get(service.id) ?? [];
  const liveLine = toeiLiveLineOf(service);
  const lineStatus = liveLine ? view.liveStatus?.lines.find((l) => l.line === liveLine) : undefined;
  const liveTrains = view.liveTrains;

  return (
    <>
      <Head
        title={service[field]}
        note={[
          service.local !== service[field] && service.local,
          operator?.[field],
          w.modes[service.mode],
          service.distanceKm ? service.distanceKm + ' km' : undefined,
        ]
          .filter(Boolean)
          .join(' · ')}
        mark={<ColorBadge color={service.color} text={service.code ?? w.modes[service.mode].slice(0, 2)} />}
        back={operator ? jpOperatorLink(operator.id) : { ...jpHome, layer: 'services' }}
        go={go}
      />
      {operator && <EvidenceNote tier={operator.evidence} />}
      {service.mode === 'shinkansen' && <p className="rail-note">{w.surchargeNote}</p>}

      {operator && (
        <ul className="rows">
          <li>
            <Go to={jpOperatorLink(operator.id)} go={go}>
              <i aria-hidden>
                <LocomotiveIcon />
              </i>
              <b>{operator[field]}</b>
              <small>{w.operator}</small>
              <ChevronRightIcon />
            </Go>
          </li>
        </ul>
      )}

      {liveLine && (
        <details className="transit-details" open>
          <summary>
            {w.liveStatus} · {lineStatus ? (lineStatus.normal ? w.normalService : w.delayedService) : 'Toei ODPT'}
            {liveTrains ? ` · ${w.liveTrains} (${liveTrains.trains.length})` : ''}
          </summary>
          {lineStatus && <p>{field === 'name' && lineStatus.textEn ? lineStatus.textEn : lineStatus.textJa}</p>}
          {liveTrains && liveTrains.trains.length > 0 ? (
            <ul className="rows">
              {liveTrains.trains.slice(0, 25).map((tr) => (
                <li key={tr.number + tr.from}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 4px', width: '100%' }}>
                    <ColorBadge color={service.color} text={tr.number} />
                    <b
                      style={{
                        flex: 1,
                        minWidth: 0,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {tr.from.split('.').at(-1)}
                      {tr.to ? ' → ' + tr.to.split('.').at(-1) : ''}
                    </b>
                    <small>
                      {tr.type}
                      {tr.owner ? ' · ' + tr.owner : ''}
                      {tr.delay >= 60 ? ' · ' + w.delayMin(Math.round(tr.delay / 60)) : ''}
                    </small>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rail-note">{w.noLiveTrains}</p>
          )}
        </details>
      )}

      {service.tiers && service.tiers.length > 0 && (
        <section>
          <h2>{w.stoppingTiers}</h2>
          <nav className="chips rail-filters">
            <span data-active={!activeTier || undefined}>
              <Go to={jpServiceLink(service.id)} go={go}>
                {w.allStops} ({service.stops.length})
              </Go>
            </span>
            {service.tiers.map((tier) => (
              <span key={tier.id} data-active={activeTier?.id === tier.id || undefined}>
                <Go to={jpServiceLink(service.id, tier.id)} go={go}>
                  {tier[field]} ({tier.stops.length})
                </Go>
              </span>
            ))}
          </nav>
        </section>
      )}

      {corridors.length > 0 && (
        <details className="transit-details">
          <summary>
            {w.throughCorridors} · {corridors.length}
          </summary>
          {corridors.map((c) => (
            <div key={c.id} style={{ marginBottom: 8 }}>
              <strong>{c[field]}</strong>
              <p className="rail-note">{c.note}</p>
            </div>
          ))}
        </details>
      )}

      {service.statutoryLines.length > 0 && (
        <details className="transit-details">
          <summary>
            {w.statutoryLines} · {service.statutoryLines.length}
          </summary>
          <ul className="rows">
            {service.statutoryLines.map((lid) => {
              const ln = core.lineById.get(lid);
              if (!ln) return null;
              return (
                <li key={lid}>
                  <Go to={jpOperatorLink(ln.operator)} go={go}>
                    <ColorBadge color={ln.color} text={ln.lengthKm + 'km'} />
                    <b>{ln[field]}</b>
                    <small>{ln.local}</small>
                  </Go>
                </li>
              );
            })}
          </ul>
        </details>
      )}

      <section>
        <h2>
          <MapPinIcon />
          {w.stops(stopIds.length)}
        </h2>
        <ul className="rows">
          {stopIds.map((sid) => {
            const st = core.stationById.get(sid);
            if (!st) return null;
            const m = core.meta[sid];
            const h = st.hub ? core.hubById.get(st.hub) : undefined;
            return (
              <li key={sid}>
                <Go to={jpStationLink(sid)} go={go}>
                  {m?.codes?.[0] ? (
                    <ColorBadge color={activeTier?.color ?? service.color} text={m.codes[0]} />
                  ) : (
                    <i aria-hidden>
                      <MapPinIcon />
                    </i>
                  )}
                  <b>{st[field]}</b>
                  <small>{[m?.kana, h ? w.hub : undefined].filter(Boolean).join(' · ')}</small>
                  <ChevronRightIcon />
                </Go>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}

function HubCard({ core, hub, view, go }: { core: JpCore; hub: JpHub; view: JpRailView; go: Shared['go'] }) {
  const { jpRail: w, field } = useWords();
  const hubStations = hub.stations
    .map((id) => core.stationById.get(id))
    .filter((s): s is JpRailStation => Boolean(s))
    .sort((a, b) => (b.ridership ?? 0) - (a.ridership ?? 0));
  const totalRidership = hubStations.reduce((sum, s) => sum + (s.ridership ?? 0), 0);
  const hubWalks = useMemo(
    () => (view.walks.value ?? []).filter((wk) => wk.hub === hub.id).sort((a, b) => a.metres - b.metres),
    [view.walks.value, hub.id],
  );
  const hubExits = useMemo(() => {
    if (!view.exits.value) return [];
    return hub.stations.flatMap((sid) => view.exits.value?.[sid] ?? []);
  }, [view.exits.value, hub.stations]);

  return (
    <>
      <Head
        title={hub[field]}
        note={[
          hub.local !== hub[field] && hub.local,
          `${hub.operators.length} ${w.tabs.operators} · ${w.stations(hubStations.length)}`,
          totalRidership > 0 ? totalRidership.toLocaleString() + w.perDay : undefined,
        ]
          .filter(Boolean)
          .join(' · ')}
        mark={
          <Sign>
            <SubwayIcon />
          </Sign>
        }
        back={{ ...jpHome, layer: 'hubs' }}
        go={go}
      />

      {core.indoorHubSet.has(hub.id) && <Indoors station={hub.id} base="jp" />}

      <section>
        <h2>{w.stationsInHub}</h2>
        <ul className="rows">
          {hubStations.map((st) => {
            const op = core.operatorById.get(st.operator);
            const m = core.meta[st.id];
            return (
              <li key={st.id}>
                <Go to={jpStationLink(st.id)} go={go}>
                  <ColorBadge color={op?.color ?? '#556'} text={m?.codes?.[0] ?? op?.local.slice(0, 2) ?? 'JP'} />
                  <b>
                    {st[field]} · {op?.[field] ?? st.operator}
                  </b>
                  <small>{st.ridership ? st.ridership.toLocaleString() : st.local}</small>
                  <ChevronRightIcon />
                </Go>
              </li>
            );
          })}
        </ul>
      </section>

      {hubWalks.length > 0 && (
        <details className="transit-details" open>
          <summary>
            {w.hubWalks} · {hubWalks.length}
          </summary>
          <ul className="rows">
            {hubWalks.slice(0, 24).map((wk, idx) => {
              const a = core.stationById.get(wk.from);
              const b = core.stationById.get(wk.to);
              const opA = a ? core.operatorById.get(a.operator)?.[field] : '';
              const opB = b ? core.operatorById.get(b.operator)?.[field] : '';
              return (
                <li key={idx}>
                  <div style={{ padding: '6px 4px', width: '100%' }}>
                    <div>
                      <b>{opA}</b> ↔ <b>{opB}</b>
                    </div>
                    <small>
                      {w.walkMin(wk.minutes, wk.metres)}
                      {wk.indoor ? ' · ' + w.underground : ''}
                      {wk.stepFree ? ' · ' + w.stepFree : ''}
                      {wk.separateGates ? ' · ' + w.separateGates : ''}
                    </small>
                  </div>
                </li>
              );
            })}
          </ul>
        </details>
      )}

      {hubExits.length > 0 && (
        <details className="transit-details">
          <summary>
            {w.exits} · {hubExits.length}
          </summary>
          <ul className="rows">
            {hubExits.slice(0, 50).map((ex) => (
              <li key={ex.id}>
                <div style={{ display: 'flex', gap: 8, padding: '4px', width: '100%', boxSizing: 'border-box' }}>
                  <b>{ex.ref || ex.local || ex.name || 'Exit'}</b>
                  <small>
                    {[
                      ex.ref && ex.local && ex.local !== ex.ref ? ex.local : undefined,
                      ex.wheelchair ? w.stepFree : undefined,
                      ex.level ? 'L' + ex.level : undefined,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function StationCard({
  core,
  station,
  view,
  go,
}: {
  core: JpCore;
  station: JpRailStation;
  view: JpRailView;
  go: Shared['go'];
}) {
  const { jpRail: w, field } = useWords();
  const op = core.operatorById.get(station.operator);
  const hub = station.hub ? core.hubById.get(station.hub) : undefined;
  const meta = core.meta[station.id];
  const svcs = core.servicesByStation.get(station.id) ?? [];
  const feedIds = core.schedules.byStation[station.id] ?? [];
  const feedMeta = feedIds[0] ? core.schedules.feeds.find((f) => f.id === feedIds[0]) : undefined;
  const stExits = view.exits.value?.[station.id] ?? [];
  const pref = JP_PREFECTURES[station.prefecture];

  return (
    <>
      <Head
        title={station[field]}
        note={[station.local, meta?.kana, meta?.codes?.join(' · '), op?.[field], pref?.[field]]
          .filter(Boolean)
          .join(' · ')}
        mark={<ColorBadge color={op?.color ?? '#556'} text={meta?.codes?.[0] ?? op?.local.slice(0, 2) ?? 'JP'} />}
        back={hub ? jpHubLink(hub.id) : op ? jpOperatorLink(op.id) : jpHome}
        go={go}
      />

      {op && <EvidenceNote tier={op.evidence} />}

      <div className="rail-actions">
        <Go to={jpPlanLink(station.id)} go={go}>
          {w.planFrom}
        </Go>
        {hub && (
          <Go to={jpHubLink(hub.id)} go={go}>
            {w.hub} · {hub[field]}
          </Go>
        )}
        {op?.url && (
          <a href={op.url} target="_blank" rel="noreferrer">
            {w.officialSite}
          </a>
        )}
      </div>

      <dl className="facts">
        {station.ridership !== undefined && (
          <Fact
            sign={<MapPinIcon />}
            label={w.ridership}
            values={[`${station.ridership.toLocaleString()}${w.perDay} (${station.ridershipYear ?? 2024})`]}
          />
        )}
        <Fact sign={<MapPinIcon />} label={w.allPrefectures} values={[pref ? pref[field] : station.prefecture]} />
      </dl>

      {feedMeta && <StationDeparturesAndFares station={station} feedId={feedMeta.id} fareFile={feedMeta.fareFile} />}

      {svcs.length > 0 && (
        <section>
          <h2>
            <SubwayIcon />
            {w.tabs.services} · {svcs.length}
          </h2>
          <ul className="rows">
            {svcs.map((s) => (
              <li key={s.id}>
                <Go to={jpServiceLink(s.id)} go={go}>
                  <ColorBadge color={s.color} text={s.code ?? w.modes[s.mode].slice(0, 2)} />
                  <b>{s[field]}</b>
                  <small>{w.stops(s.stops.length)}</small>
                  <ChevronRightIcon />
                </Go>
              </li>
            ))}
          </ul>
        </section>
      )}

      {hub && core.indoorHubSet.has(hub.id) && <Indoors station={hub.id} base="jp" />}

      {stExits.length > 0 && (
        <details className="transit-details">
          <summary>
            {w.exits} · {stExits.length}
          </summary>
          <ul className="rows">
            {stExits.slice(0, 40).map((ex) => (
              <li key={ex.id}>
                <div style={{ display: 'flex', gap: 8, padding: '4px', width: '100%', boxSizing: 'border-box' }}>
                  <b>{ex.ref || ex.local || ex.name || 'Exit'}</b>
                  <small>
                    {[
                      ex.ref && ex.local && ex.local !== ex.ref ? ex.local : undefined,
                      ex.wheelchair ? w.stepFree : undefined,
                      ex.level ? 'L' + ex.level : undefined,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function RoutePlanner({ core, view, route, go }: Props) {
  const { jpRail: w, field } = useWords();
  const [fromQ, setFromQ] = useState('');
  const [toQ, setToQ] = useState('');
  const fromSt = route.from ? core.stationById.get(route.from) : undefined;
  const toSt = route.to ? core.stationById.get(route.to) : undefined;

  const fromHits = useMemo(() => (fromQ.trim() ? searchJpRail(core, fromQ, 6).stations : []), [core, fromQ]);
  const toHits = useMemo(() => (toQ.trim() ? searchJpRail(core, toQ, 6).stations : []), [core, toQ]);

  const plan = view.plan;

  return (
    <>
      <p className="rail-note">{w.routeNote}</p>
      <div style={{ display: 'grid', gap: 6 }}>
        <input
          className="rail-input"
          type="search"
          aria-label={w.from}
          placeholder={fromSt ? `${fromSt[field]} (${core.operatorById.get(fromSt.operator)?.[field] ?? ''})` : w.from}
          value={fromQ}
          onChange={(e) => setFromQ(e.target.value)}
        />
        {fromHits.length > 0 && (
          <ul className="rows">
            {fromHits.map((st) => (
              <li key={st.id}>
                <button
                  type="button"
                  style={{ width: '100%', textAlign: 'start', padding: '6px 8px' }}
                  onClick={() => {
                    setFromQ('');
                    go(jpPlanLink(st.id, route.to));
                  }}
                >
                  <b>{st[field]}</b> ·{' '}
                  <small>
                    {core.operatorById.get(st.operator)?.[field]} · {JP_PREFECTURES[st.prefecture]?.[field]}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        )}

        <input
          className="rail-input"
          type="search"
          aria-label={w.to}
          placeholder={toSt ? `${toSt[field]} (${core.operatorById.get(toSt.operator)?.[field] ?? ''})` : w.to}
          value={toQ}
          onChange={(e) => setToQ(e.target.value)}
        />
        {toHits.length > 0 && (
          <ul className="rows">
            {toHits.map((st) => (
              <li key={st.id}>
                <button
                  type="button"
                  style={{ width: '100%', textAlign: 'start', padding: '6px 8px' }}
                  onClick={() => {
                    setToQ('');
                    go(jpPlanLink(route.from, st.id));
                  }}
                >
                  <b>{st[field]}</b> ·{' '}
                  <small>
                    {core.operatorById.get(st.operator)?.[field]} · {JP_PREFECTURES[st.prefecture]?.[field]}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="rail-actions">
          <button
            type="button"
            disabled={!route.from && !route.to}
            onClick={() => go(jpPlanLink(route.to, route.from))}
          >
            <ArrowLeftRightIcon /> {w.swap}
          </button>
          <button
            type="button"
            onClick={() => {
              const tokyo = core.stations.find((s) => s.operator === 'jr-east' && s.local === '東京駅');
              const shinosaka = core.stations.find((s) => s.operator === 'jr-central' && s.local === '新大阪駅');
              if (tokyo && shinosaka) go(jpPlanLink(tokyo.id, shinosaka.id));
            }}
          >
            東京 → 新大阪
          </button>
          <button
            type="button"
            onClick={() => {
              const shinjuku = core.stations.find((s) => s.operator === 'jr-east' && s.local === '新宿駅');
              const yokohama = core.stations.find((s) => s.operator === 'jr-east' && s.local === '横浜駅');
              if (shinjuku && yokohama) go(jpPlanLink(shinjuku.id, yokohama.id));
            }}
          >
            新宿 → 横浜
          </button>
        </div>
      </div>

      {route.from && route.to && !view.walks.value && <Waiting {...view.walks} />}
      {route.from && route.to && view.walks.value && !plan && <None>{w.noRoute}</None>}
      {plan && (
        <section>
          <p className="rail-note">
            <strong>{w.estMin(plan.totalMinutes)}</strong>
            {plan.transfers > 0 ? ` · ${plan.transfers} ${w.hub}` : ''}
            {plan.separateGateCount > 0 ? ` · ${w.separateGates}` : ''}
          </p>
          {plan.hasSurcharge && <p className="rail-note">{w.surchargeNote}</p>}
          <ul className="rows">
            {plan.legs.map((leg, i) => {
              const a = core.stationById.get(leg.from);
              const b = core.stationById.get(leg.to);
              if (leg.kind === 'walk') {
                return (
                  <li key={i}>
                    <div style={{ padding: '6px 4px', width: '100%' }}>
                      <small>
                        {w.walkMin(leg.minutes, leg.metres ?? 0)}
                        {leg.indoor ? ' · ' + w.underground : ''}
                        {leg.stepFree ? ' · ' + w.stepFree : ''}
                        {leg.separateGates ? ' · ' + w.separateGates : ''}
                      </small>
                    </div>
                  </li>
                );
              }
              const svc = leg.serviceId ? core.serviceById.get(leg.serviceId) : undefined;
              const stat = !svc && leg.serviceId ? core.lineById.get(leg.serviceId) : undefined;
              const lineObj = svc ?? stat;
              return (
                <li key={i}>
                  <Go
                    to={svc ? jpServiceLink(svc.id) : stat ? jpOperatorLink(stat.operator) : jpStationLink(leg.to)}
                    go={go}
                  >
                    <ColorBadge
                      color={leg.color ?? '#556'}
                      text={svc?.code ?? (leg.mode ? w.modes[leg.mode].slice(0, 2) : 'JP')}
                    />
                    <div>
                      <b>
                        {lineObj?.[field] ?? leg.serviceId} · {w.estMin(leg.minutes)}
                      </b>
                      <div>
                        <small>
                          {a?.[field]} → {b?.[field]} ({w.stops(Math.max(1, (leg.stops?.length ?? 2) - 1))}
                          {leg.distanceKm ? ` · ${leg.distanceKm} km` : ''})
                        </small>
                      </div>
                      {leg.throughCorridor && (
                        <div>
                          <small>{w.throughNote}</small>
                        </div>
                      )}
                    </div>
                  </Go>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}

function Overview({ core, view, route, go }: Props) {
  const { jpRail: w, field, missing } = useWords();
  const layer = route.layer ?? 'map';
  const [query, setQuery] = useState('');
  const [pref, setPref] = useState('');
  const modeFilter = (route.tier as JpRailMode | 'all' | undefined) ?? 'all';

  const searched = useMemo(() => (query.trim() ? searchJpRail(core, query, 12) : undefined), [core, query]);

  const filteredOperators = useMemo(
    () =>
      core.operators.filter(
        (o) => (!pref || o.prefectures.includes(pref)) && (modeFilter === 'all' || o.modes.includes(modeFilter)),
      ),
    [core.operators, pref, modeFilter],
  );
  const filteredServices = useMemo(
    () =>
      core.services
        .filter((s) => modeFilter === 'all' || s.mode === modeFilter)
        .filter((s) => !pref || core.operatorById.get(s.operator)?.prefectures.includes(pref))
        .sort((a, b) => b.stops.length - a.stops.length),
    [core.services, core.operatorById, pref, modeFilter],
  );
  const filteredHubs = useMemo(
    () =>
      core.hubs
        .filter((h) => !pref || h.stations.some((id) => core.stationById.get(id)?.prefecture === pref))
        .sort((a, b) => {
          const ra = a.stations.reduce((sum, id) => sum + (core.stationById.get(id)?.ridership ?? 0), 0);
          const rb = b.stations.reduce((sum, id) => sum + (core.stationById.get(id)?.ridership ?? 0), 0);
          return rb - ra;
        }),
    [core.hubs, core.stationById, pref],
  );
  const topRidership = useMemo(
    () =>
      core.stations
        .filter((s) => s.ridership && (!pref || s.prefecture === pref))
        .sort((a, b) => (b.ridership ?? 0) - (a.ridership ?? 0)),
    [core.stations, pref],
  );

  const listCount =
    layer === 'operators'
      ? filteredOperators.length
      : layer === 'services'
        ? filteredServices.length
        : layer === 'hubs'
          ? filteredHubs.length
          : layer === 'ridership'
            ? topRidership.length
            : layer === 'through'
              ? core.through.length
              : filteredHubs.length;
  const { shown, more } = useMore(listCount);

  return (
    <>
      <Head
        title={w.title}
        note={`${core.index.counts.operators} ${w.tabs.operators} · ${core.index.counts.services ?? 0} ${w.tabs.services} · ${w.stations(core.index.counts.stations)}`}
        mark={
          <Sign>
            <LocomotiveIcon />
          </Sign>
        }
        back={{ place: 'jp' }}
        go={go}
      />

      <nav className="chips rail-filters" aria-label={w.title}>
        {(['map', 'operators', 'services', 'hubs', 'through', 'ridership', 'route'] as const).map((tab) => (
          <span key={tab} data-active={layer === tab || undefined}>
            <Go to={{ ...jpHome, layer: tab === 'map' ? undefined : tab, tier: route.tier }} go={go}>
              {w.tabs[tab]}
            </Go>
          </span>
        ))}
      </nav>

      {layer === 'route' ? (
        <RoutePlanner core={core} view={view} route={route} go={go} />
      ) : (
        <>
          {view.liveStatus && (
            <details className="transit-details">
              <summary>
                {w.liveStatus} · Toei ODPT ({view.liveStatus.lines.filter((l) => l.normal).length}/
                {view.liveStatus.lines.length} {w.normalService})
              </summary>
              <ul className="rows">
                {view.liveStatus.lines.map((ln) => {
                  const svc = core.services.find((s) => toeiLiveLineOf(s) === ln.line);
                  return (
                    <li key={ln.line}>
                      <Go to={svc ? jpServiceLink(svc.id) : jpOperatorLink('toei')} go={go}>
                        <ColorBadge color={svc?.color ?? '#e85298'} text={svc?.code ?? ln.line.slice(0, 2)} />
                        <b>{svc?.[field] ?? ln.line}</b>
                        <small>{ln.normal ? w.normalService : (ln.statusJa ?? w.delayedService)}</small>
                      </Go>
                    </li>
                  );
                })}
              </ul>
            </details>
          )}

          <input
            className="rail-input"
            type="search"
            aria-label={w.search}
            placeholder={w.search}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />

          {searched ? (
            <>
              {searched.operators.length === 0 &&
                searched.services.length === 0 &&
                searched.hubs.length === 0 &&
                searched.stations.length === 0 && <None>{missing}</None>}
              <ul className="rows">
                {searched.hubs.map((h) => (
                  <li key={h.id}>
                    <Go to={jpHubLink(h.id)} go={go}>
                      <i aria-hidden>
                        <SubwayIcon />
                      </i>
                      <b>{h[field]}</b>
                      <small>
                        {w.hub} · {h.operators.length}
                      </small>
                      <ChevronRightIcon />
                    </Go>
                  </li>
                ))}
                {searched.services.map((s) => (
                  <li key={s.id}>
                    <Go to={jpServiceLink(s.id)} go={go}>
                      <ColorBadge color={s.color} text={s.code ?? w.modes[s.mode].slice(0, 2)} />
                      <b>{s[field]}</b>
                      <small>{core.operatorById.get(s.operator)?.[field]}</small>
                      <ChevronRightIcon />
                    </Go>
                  </li>
                ))}
                {searched.operators.map((o) => (
                  <li key={o.id}>
                    <Go to={jpOperatorLink(o.id)} go={go}>
                      <ColorBadge color={o.color} text={o.local.slice(0, 2)} />
                      <b>{o[field]}</b>
                      <small>{w.evidence[o.evidence]}</small>
                      <ChevronRightIcon />
                    </Go>
                  </li>
                ))}
                {searched.stations.map((st) => {
                  const m = core.meta[st.id];
                  const op = core.operatorById.get(st.operator);
                  return (
                    <li key={st.id}>
                      <Go to={jpStationLink(st.id)} go={go}>
                        <ColorBadge color={op?.color ?? '#556'} text={m?.codes?.[0] ?? 'ST'} />
                        <b>{st[field]}</b>
                        <small>
                          {[op?.[field], JP_PREFECTURES[st.prefecture]?.[field], m?.kana].filter(Boolean).join(' · ')}
                        </small>
                        <ChevronRightIcon />
                      </Go>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <>
              <div className="rail-date">
                <select aria-label={w.allPrefectures} value={pref} onChange={(e) => setPref(e.target.value)}>
                  <option value="">{w.allPrefectures}</option>
                  {Object.entries(JP_PREFECTURES).map(([code, names]) => (
                    <option key={code} value={code}>
                      {names[field]} ({core.index.prefectures[code]?.stations ?? 0})
                    </option>
                  ))}
                </select>
              </div>

              {(layer === 'map' || layer === 'operators' || layer === 'services') && (
                <nav className="chips rail-filters">
                  {(['all', 'shinkansen', 'rail', 'subway', 'tram', 'monorail', 'agt', 'funicular'] as const).map(
                    (m) => (
                      <span key={m} data-active={modeFilter === m || undefined}>
                        <Go to={{ ...jpHome, layer: route.layer, tier: m === 'all' ? undefined : m }} go={go}>
                          {w.modes[m]}
                        </Go>
                      </span>
                    ),
                  )}
                </nav>
              )}

              {layer === 'ridership' && <p className="rail-note">{w.ridershipNote}</p>}

              <ul className="rows">
                {layer === 'operators' &&
                  filteredOperators.slice(0, shown).map((o) => (
                    <li key={o.id}>
                      <Go to={jpOperatorLink(o.id)} go={go}>
                        <ColorBadge color={o.color} text={o.local.slice(0, 2)} />
                        <b>{o[field]}</b>
                        <small>
                          {w.evidence[o.evidence]} · {o.stations}
                        </small>
                        <ChevronRightIcon />
                      </Go>
                    </li>
                  ))}
                {layer === 'services' &&
                  filteredServices.slice(0, shown).map((s) => (
                    <li key={s.id}>
                      <Go to={jpServiceLink(s.id)} go={go}>
                        <ColorBadge color={s.color} text={s.code ?? w.modes[s.mode].slice(0, 2)} />
                        <b>{s[field]}</b>
                        <small>
                          {core.operatorById.get(s.operator)?.[field]} · {w.stops(s.stops.length)}
                        </small>
                        <ChevronRightIcon />
                      </Go>
                    </li>
                  ))}
                {(layer === 'hubs' || layer === 'map') &&
                  filteredHubs.slice(0, shown).map((h) => (
                    <li key={h.id}>
                      <Go to={jpHubLink(h.id)} go={go}>
                        <i aria-hidden>
                          <SubwayIcon />
                        </i>
                        <b>{h[field]}</b>
                        <small>
                          {h.operators.length} {w.tabs.operators}
                          {core.indoorHubSet.has(h.id) ? ' · 3D' : ''}
                        </small>
                        <ChevronRightIcon />
                      </Go>
                    </li>
                  ))}
                {layer === 'through' &&
                  core.through.slice(0, shown).map((c) => (
                    <li key={c.id}>
                      <Go to={c.services[0] ? jpServiceLink(c.services[0]) : jpHome} go={go}>
                        <i aria-hidden>
                          <LocomotiveIcon />
                        </i>
                        <div>
                          <b>{c[field]}</b>
                          <div>
                            <small>{c.junctions.join(' · ')}</small>
                          </div>
                        </div>
                        <ChevronRightIcon />
                      </Go>
                    </li>
                  ))}
                {layer === 'ridership' &&
                  topRidership.slice(0, shown).map((st) => {
                    const op = core.operatorById.get(st.operator);
                    return (
                      <li key={st.id}>
                        <Go to={jpStationLink(st.id)} go={go}>
                          <ColorBadge color={op?.color ?? '#556'} text={op?.local.slice(0, 2) ?? 'JP'} />
                          <b>
                            {st[field]} · {op?.[field]}
                          </b>
                          <small>{st.ridership?.toLocaleString()}</small>
                          <ChevronRightIcon />
                        </Go>
                      </li>
                    );
                  })}
                {more && <li>{more}</li>}
              </ul>
            </>
          )}
        </>
      )}
    </>
  );
}

export function JpRailPanel({ route, go, view }: Pick<Shared, 'route' | 'go'> & { view: JpRailView }) {
  const core = view.core.value;
  if (!core) return <Waiting {...view.core} />;
  if (view.station) return <StationCard core={core} station={view.station} view={view} go={go} />;
  if (view.hub) return <HubCard core={core} hub={view.hub} view={view} go={go} />;
  if (view.service) return <ServiceCard core={core} service={view.service} view={view} route={route} go={go} />;
  if (view.operator) return <OperatorCard core={core} operator={view.operator} go={go} />;
  return <Overview core={core} view={view} route={route} go={go} />;
}
