import { useState } from 'react';
import type { StationAccess, TransitNetwork, BoardingPoint } from 'atlas-pipeline/formats';
import type { TrainBoard } from '../hk-board.ts';
import { useWords } from './language.ts';
import { useFeed } from './transit-data.ts';
import { titles } from '../search/transit.ts';
import { catalog } from '../catalog.ts';
import { useAsked, Waiting } from './address.tsx';
import { serviceClock } from 'atlas-pipeline/service-day';

type Notice = { en: string; zh: string; published: number };
function officialTime(time: number) {
  const minutes = Math.floor(time / 60000) + 480;
  return serviceClock(minutes % 1440);
}
export function RailUpdates() {
  const { transit: l, field } = useWords();
  const info = useFeed<Notice[]>('/transit/hk/notices', 60000);
  return (
    <details className="transit-details">
      <summary>
        {l.status}
        {info.value?.length ? ' · ' + info.value.length : ''}
      </summary>
      {!info.value ? (
        <Waiting {...info} />
      ) : info.value.length ? (
        info.value.map((n, i) => (
          <p key={i}>
            {officialTime(n.published)} · {field === 'name' ? n.en : n.zh || n.en}
          </p>
        ))
      ) : (
        <p>{l.noNotice}</p>
      )}
      <a href="https://www.mtr.com.hk/en/customer/main/service_status.html" target="_blank" rel="noreferrer">
        MTR ↗
      </a>
    </details>
  );
}
export function HKTrains({ stop, net }: { stop: BoardingPoint; net: TransitNetwork }) {
  const { transit: l, field } = useWords();
  const [picked, pick] = useState('');
  const [target, select] = useState('');
  const lines = Object.keys(stop.fareIds ?? {});
  const light = /^\d/.test(stop.codes[0]);
  const line = lines.includes(picked) ? picked : lines[0];
  const code = (light ? 'LR' : line) + '-' + stop.arrivalCode;
  const board = useFeed<TrainBoard>(stop.arrivalCode ? '/transit/hk/arrivals/' + code : undefined, 10000);
  const value = board.value;
  const dest = (code: string, zh?: string) => {
    const station = Object.values(net.points).find((p) => p.codes.includes(code) || p.name === code);
    return station ? titles(station)[field] : field !== 'name' && zh ? zh : code;
  };
  const options = new Map(value?.rows.map((r) => [r.destination, dest(r.destination, r.zh)]));
  const filter = options.has(target) ? target : '';
  const times = value?.rows
    .filter((r) => !r.stopped && r.time && r.destination === filter)
    .map((r) => r.time!)
    .sort((a, b) => a - b);
  const gap = times && times.length > 1 ? Math.round((times[1] - times[0]) / 60000) : 0;
  if (!stop.arrivalCode) return null;
  return (
    <>
      <h2>
        {l.next} {value && ' · ' + officialTime(value.updated)}
      </h2>
      {!light && lines.length > 1 && (
        <nav className="rail-actions">
          {lines.map((k) => (
            <button
              key={k}
              aria-pressed={k === line}
              onClick={() => {
                pick(k);
                select('');
              }}
            >
              {k}
            </button>
          ))}
        </nav>
      )}
      {!value ? (
        <Waiting {...board} />
      ) : (
        <>
          {gap > 0 && (
            <p className="rail-note">
              {l.predictedGap} · {gap} {l.min}
            </p>
          )}
          {value.delayed && <p className="rail-note">{l.delay}</p>}
          {value.message ? (
            <p>{value.message}</p>
          ) : value.unknown || !value.rows.length ? (
            <p className="rail-note">{l.noBus}</p>
          ) : (
            <>
              {options.size > 1 && (
                <div className="rail-date">
                  <select aria-label={l.direction} value={filter} onChange={(e) => select(e.target.value)}>
                    <option value="">{l.allDest}</option>
                    {[...options].map(([key, title]) => (
                      <option key={key} value={key}>
                        {title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <ul className="rows connections">
                {value.rows
                  .filter((r) => !filter || r.destination === filter)
                  .map((r, i) => (
                    <li key={i}>
                      <div>
                        <strong>{r.line}</strong>
                        <b>
                          {dest(r.destination, r.zh)}
                          {r.via ? ' · ' + l.via + ' ' + dest(r.via) : ''}
                          <em>
                            {l.trainPlatform} {r.platform} · {r.departure ? l.leave : l.arrive}
                            {r.length ? ' · ' + r.length + ' ' + l.cars : ''}
                            {r.special ? ' · ' + (field === 'name' ? r.remark : r.remarkZh) : ''}
                          </em>
                        </b>
                        <small>
                          {r.stopped
                            ? l.suspended
                            : r.time
                              ? officialTime(r.time) +
                                (r.time - value.updated <= 3600000
                                  ? ' · ' + Math.max(0, Math.ceil((r.time - value.updated) / 60000)) + ' ' + l.min
                                  : '')
                              : field === 'name'
                                ? r.label
                                : r.labelZh || r.label}
                        </small>
                      </div>
                    </li>
                  ))}
              </ul>
            </>
          )}
        </>
      )}
    </>
  );
}

const readAccess = () => catalog<StationAccess>(location.origin, 'catalog/transit/hk/facilities.json');
export function AccessGuide({ point }: { point: BoardingPoint }) {
  const [active, open] = useState(false);
  const { field, transit: l } = useWords();
  const asked = useAsked(active ? 'hk' : undefined, readAccess);
  const details = asked.value;
  const records = new Set<string>();
  const i = field === 'name' ? 0 : 1;
  if (details)
    for (const id of Object.values(point.fareIds ?? {}))
      for (const [code, en, zh] of details.stations[id] ?? []) {
        const name = details.categories[code]?.[i],
          ref = i === 0 ? en : zh;
        if (name) records.add(name + (ref ? ' · ' + ref : ''));
      }
  return (
    <details className="transit-details hk-access" onToggle={(e) => open(e.currentTarget.open)}>
      <summary>{l.accessGuide}</summary>
      {active &&
        (!details ? (
          <Waiting {...asked} />
        ) : (
          <>
            <p className="rail-note">{l.staticWalk}</p>
            <ul>
              {[...records].map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            {!records.size && <p>{l.unknownAccess}</p>}
          </>
        ))}
    </details>
  );
}
