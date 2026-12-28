import type { Airport, PageBrand as Brand, PageDirectory as Directory } from 'atlas-pipeline/formats';
import { IconButton } from '@mokiea/react/button';
import { CopyButton } from '@mokiea/react/copy-field';
import { ChevronLeftIcon, ChevronRightIcon, XIcon } from '@mokiea/react/icon';
import { Fragment, useMemo, type CSSProperties, type ReactNode } from 'react';
import {
  aboutOf,
  airportsAt,
  BASE,
  callingCode,
  isAt,
  NOWHERE,
  operators,
  placeName,
  sizeOf,
  typeName,
  type Match,
} from './directory.ts';
import { AIRPORT, ALL_KINDS, kindOf, TRAVEL, type Kind } from './kinds.ts';
import { useWords } from './language.ts';
import { Mark } from './mark.tsx';
import { hrefOf, type Route } from './route.ts';
import { tellCopied } from './tell.ts';

export interface Shared {
  directory: Directory;
  route: Route;
  go: (route: Route) => void;
}

export function Go({
  to,
  go,
  children,
  ...rest
}: {
  to: Route;
  go: Shared['go'];
  children: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <a
      {...rest}
      href={hrefOf(to)}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        go(to);
      }}
    >
      {children}
    </a>
  );
}

/** The place of a chip in the order that chips appear in. */
const turn = (index: number) => ({ '--turn': index }) as CSSProperties;

export function Head({
  title,
  note,
  mark,
  back,
  go,
}: {
  title: string;
  note?: ReactNode;
  mark?: ReactNode;
  back?: Route;
  go: Shared['go'];
}) {
  const words = useWords();
  return (
    <header>
      {back && <IconButton label={words.back} size="sm" icon={<ChevronLeftIcon />} onClick={() => go(back)} />}
      {mark}
      <div>
        <h1>{title}</h1>
        {note && <p>{note}</p>}
      </div>
      <IconButton label={words.close} size="sm" icon={<XIcon />} onClick={() => go({})} />
    </header>
  );
}

const joined = (parts: ReactNode[]) => {
  const shown = parts.filter(Boolean);
  return (
    shown.length > 0 &&
    shown.map((part, index) => (
      <Fragment key={index}>
        {index > 0 && ' · '}
        {part}
      </Fragment>
    ))
  );
};

/** Every kind with something here. */
export function Kinds({ directory, route, go }: Shared) {
  const { place } = route;
  const words = useWords();
  const networks = place ? directory.networks[place] : undefined;
  const codes = place ? directory.bics[place] : undefined;
  const calling = directory.callingCodes.find(({ region }) => region === place);
  const counts = useMemo(() => {
    const totals = new Map<Kind, number>();
    const count = (kind: Kind, more: number) => more && totals.set(kind, (totals.get(kind) ?? 0) + more);
    const runs = operators(directory);
    for (const brand of directory.brands) if (isAt(brand, place) && !runs.has(brand.id)) count(kindOf(brand), 1);
    count(TRAVEL, airportsAt(directory, place).length);
    return totals;
  }, [directory, place]);
  return (
    <>
      {place && (
        <Head
          title={placeName(place, words)}
          note={joined([
            calling && callingCode(calling),
            networks && <a href={`/latest/networks/countries/${place}.txt`}>{words.ranges(networks)}</a>,
            codes && <a href={`/latest/catalog/bics/${place}.json`}>{words.swiftCodes(codes)}</a>,
          ])}
          go={go}
        />
      )}
      <nav className="chips" aria-label={words.kinds}>
        {ALL_KINDS.filter((kind) => counts.has(kind)).map((kind, index) => (
          <Go key={kind.id} style={turn(index)} to={{ place, kind: kind.id }} go={go}>
            {words.kind[kind.id]}
            {place && <span>{counts.get(kind)}</span>}
          </Go>
        ))}
      </nav>
      {!counts.size && <p className="none">{words.empty}</p>}
    </>
  );
}

const airportRoute = ({ region, iata }: Airport): Route => ({ place: region, kind: TRAVEL.id, airport: iata });
function AirportRow({ airport, go }: { airport: Airport; go: Shared['go'] }) {
  const words = useWords();
  return (
    <li>
      <Go to={airportRoute(airport)} go={go}>
        <b>{airport[words.field]}</b>
        <small>{airport.iata}</small>
      </Go>
    </li>
  );
}
/** How many airports a card with other things on it lists. */
const FEW = 8;

/** One kind. The map shows where it is, and the card who it is once a place is open. */
export function Listing({ directory, route, go, kind }: Shared & { kind: Kind }) {
  const { place, type } = route;
  const words = useWords();
  const members = useMemo(() => {
    const runs = operators(directory);
    return directory.brands.filter((brand) => kindOf(brand) === kind && isAt(brand, place) && !runs.has(brand.id));
  }, [directory, kind, place]);
  const airports = useMemo(
    () =>
      kind === TRAVEL && (!type || type === AIRPORT)
        ? airportsAt(directory, place).toSorted(
            (a, b) => sizeOf(a) - sizeOf(b) || a[words.field].localeCompare(b[words.field], words.tag),
          )
        : [],
    [directory, kind, place, type, words],
  );
  const groups = useMemo(() => {
    const byType = new Map<string, Brand[]>();
    if (airports.length) byType.set(AIRPORT, []);
    for (const brand of members) byType.set(brand.type ?? '', [...(byType.get(brand.type ?? '') ?? []), brand]);
    const rank = (type: string) => (kind.types.includes(type) ? kind.types.indexOf(type) : 99);
    return [...byType].sort(([a], [b]) => rank(a) - rank(b));
  }, [members, kind, airports]);
  if (!place) {
    const shown = type ? members.filter((brand) => brand.type === type) : members;
    const loose = shown.filter(({ regions }) => !regions.length).length;
    return (
      <>
        <Head
          title={type ? typeName(type, directory, words) : words.kind[kind.id]}
          note={[shown.length > 0 && words.brands(shown.length), airports.length > 0 && words.airports(airports.length)]
            .filter(Boolean)
            .join(' · ')}
          back={type ? { kind: kind.id } : undefined}
          go={go}
        />
        <nav className="chips" aria-label={words.types}>
          {!type &&
            groups.length > 1 &&
            groups.map(([id], index) => (
              <Go key={id} style={turn(index)} to={{ kind: kind.id, type: id }} go={go}>
                {typeName(id, directory, words)}
              </Go>
            ))}
          {loose > 0 && (
            <Go style={turn(type ? 0 : groups.length)} to={{ ...route, place: NOWHERE }} go={go}>
              {placeName(NOWHERE, words)}
              <span>{loose}</span>
            </Go>
          )}
        </nav>
      </>
    );
  }
  const shown = type ? groups.filter(([id]) => id === type) : groups;
  return (
    <>
      <Head
        title={`${placeName(place, words)} · ${type ? typeName(type, directory, words) : words.kind[kind.id]}`}
        back={type ? { place, kind: kind.id } : { place }}
        go={go}
      />
      {!shown.length && <p className="none">{words.empty}</p>}
      {shown.map(([id, brands]) => (
        <section key={id}>
          {shown.length > 1 && <h2>{typeName(id, directory, words)}</h2>}
          <ul className="rows">
            {id === AIRPORT &&
              airports
                .slice(0, type || airports.length <= FEW + 1 ? undefined : FEW)
                .map((airport) => <AirportRow key={airport.iata} airport={airport} go={go} />)}
            {id === AIRPORT && !type && airports.length > FEW + 1 && (
              <li>
                <Go to={{ place, kind: kind.id, type: AIRPORT }} go={go}>
                  <b>{words.airports(airports.length)}</b>
                  <ChevronRightIcon />
                </Go>
              </li>
            )}
            {brands.map((brand) => (
              <li key={brand.id}>
                <Go to={{ ...route, id: brand.id }} go={go}>
                  <Mark brand={brand} size={24} />
                  <b>{brand[words.field]}</b>
                  <small>{brand.domains[0]}</small>
                </Go>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

export function Fact({
  label,
  values,
  href,
  show = (value) => value,
}: {
  label: string;
  values: string[];
  href?: (value: string) => string;
  show?: (value: string) => string;
}) {
  const words = useWords();
  if (!values.length) return null;
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {values.map((value) => (
          <span key={value}>
            {href ? <a href={href(value)}>{show(value)}</a> : show(value)}
            <CopyButton
              value={value}
              label={words.copy(value)}
              size="sm"
              feedback="none"
              onStateChange={(state) =>
                (state === 'copied' || state === 'failed') &&
                tellCopied(state === 'copied', value.includes('://') ? words.data.link : value, words)
              }
            />
          </span>
        ))}
      </dd>
    </div>
  );
}

export function Profile({ directory, route, go, brand }: Shared & { brand: Brand }) {
  const { place, kind, type } = route;
  const words = useWords();
  const title = brand[words.field];
  const home = place ?? (brand.regions.length === 1 ? brand.regions[0] : undefined);
  const about = aboutOf(brand, directory, words);
  const runs = directory.carriers.filter(
    ({ id, region }) => id === brand.id && (!place || (region ?? NOWHERE) === place),
  );
  const flies = directory.airlines.filter(({ id, region }) => id === brand.id && (!place || region === place));
  const banks = directory.banks.filter(({ id, region }) => id === brand.id && (!place || region === place));
  const phones = (brand.phones ?? []).filter(({ region }) => !place || region === place);
  /** Numbers mean nothing without their country, so a brand in many places lists them by place. */
  const spread = !place && brand.regions.length > 1;
  const sample = (code: string) =>
    (brand.phones ?? []).find(({ region }) => region === code)?.shown ??
    runs.find(({ region }) => region === code)?.plmns[0] ??
    flies.find(({ region }) => region === code)?.iata[0] ??
    banks.find(({ region }) => region === code)?.bics[0];
  const airports = directory.airports.filter((airport) => airport.brand === brand.id);
  const back = kind ? { place, kind, type } : place && brand.regions.length > 1 ? { id: brand.id } : undefined;
  return (
    <>
      <Head
        title={title}
        mark={<Mark brand={brand} size={36} />}
        note={[
          brand.name !== title && brand.name,
          about,
          home && !about.includes(placeName(home, words)) && placeName(home, words),
        ]
          .filter(Boolean)
          .join(' · ')}
        back={back}
        go={go}
      />
      <dl className="facts">
        <Fact label={words.website} values={brand.domains} href={(domain) => `https://${domain}`} />
        {!spread && (
          <>
            <Fact
              label={words.phone}
              values={[...new Set(phones.map(({ number, international }) => international ?? number))]}
              href={(number) => `tel:${number}`}
              show={(number) => phones.find(({ international }) => international === number)?.shown ?? number}
            />
            <Fact label={words.swiftCode} values={banks.flatMap(({ bics }) => bics)} />
            <Fact
              label={words.airlineCode}
              values={[...new Set(flies.flatMap(({ iata, icao }) => [...iata, ...icao]))]}
            />
            <Fact label={words.networkCode} values={[...new Set(runs.flatMap(({ plmns }) => plmns))]} />
            <Fact
              label={words.asNumber}
              values={[...new Set(runs.flatMap(({ asns }) => asns.map((asn) => `AS${asn}`)))]}
            />
          </>
        )}
        <Fact
          label={words.addresses}
          values={(brand.networks ?? []).map(({ file }) => `${BASE}${file}`)}
          href={(address) => address.replace(BASE, '/latest/')}
          show={(address) => words.ranges(brand.networks!.find(({ file }) => address.endsWith(file))!.total)}
        />
      </dl>
      {airports.length > 0 && (
        <ul className="rows">
          {airports.map((airport) => (
            <AirportRow key={airport.iata} airport={airport} go={go} />
          ))}
        </ul>
      )}
      {spread && (
        <section>
          <h2>{words.regions(brand.regions.length)}</h2>
          <ul className="rows">
            {brand.regions.map((code) => (
              <li key={code}>
                <Go to={{ place: code, id: brand.id }} go={go}>
                  <b>{placeName(code, words)}</b>
                  <small>{sample(code)}</small>
                  <ChevronRightIcon />
                </Go>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export function AirportCard({ directory, go, airport }: Pick<Shared, 'directory' | 'go'> & { airport: Airport }) {
  const words = useWords();
  const { region, iata, icao, city, position } = airport;
  const brand = directory.brands.find(({ id }) => id === airport.brand);
  const title = airport[words.field];
  const place = placeName(region, words);
  return (
    <>
      <Head
        title={title}
        mark={brand && <Mark brand={brand} size={36} />}
        note={[airport.name !== title && airport.name, city[words.field], place]
          .filter((part, index, all) => part && all.indexOf(part) === index)
          .join(' · ')}
        back={{ place: region, kind: TRAVEL.id, type: AIRPORT }}
        go={go}
      />
      <dl className="facts">
        <Fact label={words.airportCode} values={[iata, ...(icao ? [icao] : [])]} />
        <Fact label={words.website} values={brand?.domains ?? []} href={(domain) => `https://${domain}`} />
        <Fact label={words.position} values={[position.toReversed().join(', ')]} />
      </dl>
    </>
  );
}

export const routeOf = ({ airport, brand, place }: Match): Route =>
  airport
    ? airportRoute(airport)
    : brand
      ? { place: place ?? (brand.regions.length === 1 ? brand.regions[0] : undefined), id: brand.id }
      : { place };

export function Results({
  directory,
  matches,
  onPick,
}: {
  directory: Directory;
  matches: Match[];
  onPick: (route: Route) => void;
}) {
  const words = useWords();
  if (!matches.length) return <p className="none">{words.missing}</p>;
  return (
    <ul className="rows">
      {matches.map((match) => (
        <li key={`${match.brand?.id} ${match.airport?.iata} ${match.place} ${match.note}`}>
          <Go to={routeOf(match)} go={onPick}>
            {match.brand ? (
              <>
                <Mark brand={match.brand} size={24} />
                <b>{match.brand[words.field]}</b>
                <small>{match.place ? placeName(match.place, words) : aboutOf(match.brand, directory, words)}</small>
              </>
            ) : match.airport ? (
              <>
                <b>{match.airport[words.field]}</b>
                <small>
                  {match.airport.iata} · {match.airport.city[words.field]}
                </small>
              </>
            ) : (
              <>
                <b>{placeName(match.place!, words)}</b>
                <small>{match.note ?? words.region}</small>
              </>
            )}
          </Go>
        </li>
      ))}
    </ul>
  );
}
