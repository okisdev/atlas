import { airportRoute } from '../search/names.ts';
import type { AirportGuide } from 'atlas-pipeline/formats';
import { readGuide } from '../search/read.ts';
import { useAsked, Waiting } from './address.tsx';
import { useWords } from './language.ts';
import { Go, type Shared } from './panel.tsx';

type Props = Pick<Shared, 'directory' | 'go'> & { airport?: string; station?: string; airline?: string };
type Terminal = AirportGuide['terminals'][number];
type Line = AirportGuide['connections'][number];

export function Reference({ record }: { record: { sources: string[]; checked: string; notice?: string } }) {
  const w = useWords();
  return (
    <small className="credit">
      {w.checked} {record.checked} · {w.guide.source}
      {record.sources.map((url, i) => (
        <a
          key={url}
          className="evidence"
          href={url}
          target="_blank"
          rel="noreferrer"
          aria-label={w.guide.source + ' ' + (i + 1) + ' · ' + new URL(url).hostname}
        >
          {' '}
          {new URL(url).hostname === 'sistemas.anac.gov.br' ? 'ANAC' : i + 1}
        </a>
      ))}
      {' · '}
      <a href="/latest/NOTICE.txt" target="_blank" rel="noreferrer">
        {w.data.license}
      </a>
      {record.notice && <span className="credit">{record.notice}</span>}
    </small>
  );
}

function destination(directory: Shared['directory'], iata: string) {
  const a = directory.airports.find((r) => r.iata === iata);
  return a ? airportRoute(a) : { airport: iata };
}

function CheckIn({ t, airline, directory, go }: Props & { t: Terminal }) {
  const { field, guide: w } = useWords();
  const entries = t.checkIn.filter((c) => !airline || c.brand === airline);
  if (!entries.length) return null;
  return (
    <>
      {!airline && <b>{w.typical}</b>}
      {entries.map(({ brand, counters, service, wing, floor }, i) => (
        <p key={i}>
          {airline ? (
            <Go go={go} to={destination(directory, t.airport)}>
              {t.airport} · {t.terminal}
            </Go>
          ) : (
            <Go go={go} to={{ id: brand }}>
              {directory.brands.find((b) => b.id === brand)?.[field] ?? brand}
            </Go>
          )}
          {' · '}
          {[service && w[service], wing, floor, counters].filter(Boolean).join(' · ')}
        </p>
      ))}
    </>
  );
}

function LineDetails({
  line,
  guide,
  go,
  directory,
}: Pick<Props, 'go' | 'directory'> & { line: Line; guide: AirportGuide }) {
  const { field, guide: w, tag, comma } = useWords();
  if (line.mode === 'ferry')
    return (
      <div className="access">
        <b>{line.stops.map((stop) => stop[field]).join(' · ')}</b>
        <p>
          {[line.operator[field], line.status && w.suspended, line.transitOnly && w.transit]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {line.stops.map((s, i) => (
          <div key={i}>
            {s.airport && (
              <Go go={go} to={destination(directory, s.airport)}>
                {s.airport} {s.terminals?.join(' / ')}
              </Go>
            )}
            {s.interchange?.map((id) => (
              <p key={id}>
                {s[field]} · {w.transfer} {guide.connections.find((l) => l.id === id)?.[field]}
              </p>
            ))}
          </div>
        ))}
        <Reference record={line} />
      </div>
    );
  const weekday = new Intl.DateTimeFormat(tag, { weekday: 'short', timeZone: 'UTC' });
  return (
    <details>
      <summary>
        {line.color && <i style={{ backgroundColor: line.color }} />}
        {line[field]}
        {line.status && ' · ' + w.suspended}
        {line.transitOnly && ' · ' + w.transit}
      </summary>
      <p>
        {w[line.mode]} · {line.operator[field]}
        {line.partial && ' · ' + w.partial}
      </p>
      <ol>
        {line.stops.map((s, i) => (
          <li key={i}>
            {s.station ? (
              <Go go={go} to={{ station: s.station, place: s.station.split('-')[0] }}>
                {s[field]}
              </Go>
            ) : (
              s[field]
            )}
            {s.airport && (
              <>
                {' '}
                ·{' '}
                <Go go={go} to={destination(directory, s.airport)}>
                  {s.airport} {s.terminals?.join(' / ')}
                </Go>
              </>
            )}
            {s.conditional && ' · ' + w.some}
            {s.interchange?.map((id) => (
              <small key={id}>
                {' '}
                · {w.transfer} {guide.connections.find((l) => l.id === id)?.[field]}
              </small>
            ))}
          </li>
        ))}
      </ol>
      {line.trains && (
        <details>
          <summary>
            {w.trains} · {line.effective}
          </summary>
          {(['forward', 'back'] as const).map((direction) => {
            const trains = line.trains?.[direction];
            if (!trains) return null;
            return (
              <div key={direction}>
                <b>{w.toward(line.stops[direction === 'forward' ? line.stops.length - 1 : 0][field])}</b>
                {Array.from(
                  Map.groupBy(trains, (t) => t.days?.join('') ?? '1234567'),
                  ([days, rows]) => (
                    <p key={days}>
                      {Array.from(days, (n) => weekday.format(Date.UTC(2024, 0, Number(n)))).join(comma)} ·{' '}
                      {rows.map((r) => r.number).join(comma)}
                    </p>
                  ),
                )}
              </div>
            );
          })}
        </details>
      )}
      <Reference record={line} />
    </details>
  );
}

export function Guide(props: Props) {
  const { directory, airport, station, airline, go } = props;
  const { field, guide: w } = useWords();
  const known = directory.guide;
  const active = airport
    ? known.airports.includes(airport)
    : station
      ? known.stations.includes(station)
      : airline && known.airlines.includes(airline);
  const asked = useAsked(active ? 'guide' : undefined, readGuide);
  if (!active) return null;
  const guide = asked.value;
  if (!guide) return <Waiting {...asked} />;
  const terminals = guide.terminals.filter((t) =>
    airport
      ? t.airport === airport
      : station
        ? t.stations.includes(station)
        : t.checkIn.some((c) => c.brand === airline),
  );
  const lines = guide.connections.filter((l) =>
    airport ? l.airports.includes(airport) : station && l.stops.some((s) => s.station === station),
  );
  const facilities = guide.facilities.filter((f) => f.airport === airport);
  const service = guide.services.find((s) => s.id === airline);
  const targets = new Map(guide.terminals.map((t) => [t.id, t]));
  const apps = service?.apps;
  const loyalty = service?.loyalty;
  const links = service?.links;
  return (
    <section className="guide">
      {service && (
        <>
          {links && (
            <div className="chips">
              {(['manageBooking', 'checkIn', 'flightStatus', 'contact'] as const).map(
                (k) =>
                  links[k] && (
                    <a key={k} href={links[k]} rel="noreferrer" target="_blank">
                      {w[k]}
                    </a>
                  ),
              )}
              {apps?.ios && (
                <a target="_blank" rel="noreferrer" href={'https://apps.apple.com/app/id' + apps.ios}>
                  App Store
                </a>
              )}
              {apps?.android && (
                <a
                  target="_blank"
                  rel="noreferrer"
                  href={'https://play.google.com/store/apps/details?id=' + apps.android}
                >
                  Google Play
                </a>
              )}
            </div>
          )}
          {loyalty && (
            <p>
              {w.loyalty} ·{' '}
              <a target="_blank" rel="noreferrer" href={loyalty.url}>
                {loyalty[field] ?? loyalty.name}
              </a>{' '}
              · {loyalty.currency}
            </p>
          )}
          <Reference record={service} />
        </>
      )}
      {terminals.length > 0 && (
        <details>
          <summary>
            {airline ? w.typical : w.access} · {terminals.length}
          </summary>
          {terminals.map((t) => (
            <div key={t.id} className="access">
              {!airline && (
                <>
                  <b>
                    <Go go={go} to={destination(directory, t.airport)}>
                      {t.airport} · {t.terminal}
                    </Go>
                  </b>
                  {t.stations.map((id) => {
                    const stop = guide.stations.find((s) => s.id === id);
                    return (
                      stop && (
                        <p key={id}>
                          <Go go={go} to={{ station: id, place: stop.region }}>
                            {stop[field]}
                          </Go>
                          {t.walkMinutes && ' · ' + w.walkTime(t.walkMinutes)}
                          {t.stationVia && ' · ' + w.via(targets.get(t.stationVia)!.terminal)}
                        </p>
                      )
                    );
                  })}
                  {t.transfers.map((x, i) => {
                    const target = targets.get(x.to)!;
                    return (
                      <p key={i}>
                        →{' '}
                        {target.airport === t.airport ? (
                          target.terminal
                        ) : (
                          <Go go={go} to={destination(directory, target.airport)}>
                            {target.airport} · {target.terminal}
                          </Go>
                        )}{' '}
                        ·{' '}
                        {[w[x.mode], w[x.area], x.via, x.minutes && w.minutes(x.minutes, x.maxMinutes)]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    );
                  })}
                </>
              )}
              <CheckIn {...props} t={t} />
              <p>
                <a target="_blank" rel="noreferrer" href={t.map}>
                  {w.map}
                </a>
              </p>
              <Reference record={t} />
            </div>
          ))}
        </details>
      )}
      {lines.length > 0 && (
        <details>
          <summary>
            {w.connections} · {lines.length}
          </summary>
          {lines.map((line) => (
            <LineDetails directory={directory} key={line.id} line={line} guide={guide} go={go} />
          ))}
        </details>
      )}
      {facilities.length > 0 && (
        <details>
          <summary>
            {w.facilities} · {facilities.length}
          </summary>
          {facilities.map((f) => (
            <div key={f.id} className="access">
              <b>{f[field]}</b>
              <p>
                {[w[f.kind], f.terminal, w[f.side], f.level, f.nearGate && w.gate(f.nearGate)]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {f.eligibility && (
                <a href={f.eligibility} target="_blank" rel="noreferrer">
                  {f.hours === f.eligibility ? w.entryHours : w.entry}
                </a>
              )}
              {f.hours && f.hours !== f.eligibility && (
                <a href={f.hours} target="_blank" rel="noreferrer">
                  {w.hours}
                </a>
              )}
              <Reference record={f} />
            </div>
          ))}
        </details>
      )}
    </section>
  );
}
