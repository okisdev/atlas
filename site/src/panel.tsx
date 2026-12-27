import { IconButton } from '@mokiea/react/button';
import { CopyButton } from '@mokiea/react/copy-field';
import { ChevronLeftIcon, ChevronRightIcon, XIcon } from '@mokiea/react/icon';
import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { aboutOf, BASE, callingCode, isAt, NOWHERE, placeName, typeName, type Brand, type Directory, type Match } from './directory.ts';
import { ALL_KINDS, kindOf, type Kind } from './kinds.ts';
import { useWords } from './language.ts';
import { Mark } from './mark.tsx';
import { hrefOf, type Route } from './route.ts';
import { tellCopied } from './tell.ts';

export interface Shared {
  directory: Directory;
  route: Route;
  go: (route: Route) => void;
}

export function Go({ to, go, children, ...rest }: { to: Route; go: Shared['go']; children: ReactNode; style?: CSSProperties }) {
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

export function Head({ title, note, mark, back, go }: { title: string; note?: ReactNode; mark?: ReactNode; back?: Route; go: Shared['go'] }) {
  const words = useWords();
  return (
    <header>
      {back && <IconButton label={words.back} size="sm" icon={<ChevronLeftIcon />} onClick={() => go(back)} />}
      {mark}
      <div><h1>{title}</h1>{note && <p>{note}</p>}</div>
      <IconButton label={words.close} size="sm" icon={<XIcon />} onClick={() => go({})} />
    </header>
  );
}

/** Every kind with something here. */
export function Kinds({ directory, route, go }: Shared) {
  const { place } = route;
  const words = useWords();
  const networks = place ? directory.networks[place] : undefined;
  const calling = directory.callingCodes.find(({ region }) => region === place);
  const counts = useMemo(() => {
    const totals = new Map<Kind, number>();
    for (const brand of directory.brands) if (isAt(brand, place)) totals.set(kindOf(brand), (totals.get(kindOf(brand)) ?? 0) + 1);
    return totals;
  }, [directory, place]);
  return (
    <>
      {place && <Head title={placeName(place, words)} note={(calling || networks) && <>{calling && callingCode(calling)}{calling && networks && ' · '}{networks && <a href={`/latest/networks/countries/${place}.txt`}>{words.ranges(networks)}</a>}</>} go={go} />}
      <nav className="chips" aria-label={words.kinds}>
        {ALL_KINDS.filter((kind) => counts.has(kind)).map((kind, index) => <Go key={kind.id} style={turn(index)} to={{ place, kind: kind.id }} go={go}>{words.kind[kind.id]}{place && <span>{counts.get(kind)}</span>}</Go>)}
      </nav>
      {!counts.size && <p className="none">{words.empty}</p>}
    </>
  );
}

/** One kind. The map shows where it is, and the card who it is once a place is open. */
export function Listing({ directory, route, go, kind }: Shared & { kind: Kind }) {
  const { place, type } = route;
  const words = useWords();
  const members = useMemo(() => directory.brands.filter((brand) => kindOf(brand) === kind && isAt(brand, place)), [directory, kind, place]);
  const groups = useMemo(() => {
    const byType = new Map<string, Brand[]>();
    for (const brand of members) byType.set(brand.type ?? '', [...(byType.get(brand.type ?? '') ?? []), brand]);
    const rank = (type: string) => (kind.types.includes(type) ? kind.types.indexOf(type) : 99);
    return [...byType].sort(([a], [b]) => rank(a) - rank(b));
  }, [members, kind]);
  if (!place) {
    const shown = type ? members.filter((brand) => brand.type === type) : members;
    const loose = shown.filter(({ regions }) => !regions.length).length;
    return (
      <>
        <Head title={type ? typeName(type, directory, words) : words.kind[kind.id]} note={words.brands(shown.length)} back={type ? { kind: kind.id } : undefined} go={go} />
        <nav className="chips" aria-label={words.types}>
          {!type && groups.length > 1 && groups.map(([id], index) => <Go key={id} style={turn(index)} to={{ kind: kind.id, type: id }} go={go}>{typeName(id, directory, words)}</Go>)}
          {loose > 0 && <Go style={turn(type ? 0 : groups.length)} to={{ ...route, place: NOWHERE }} go={go}>{placeName(NOWHERE, words)}<span>{loose}</span></Go>}
        </nav>
      </>
    );
  }
  const shown = type ? groups.filter(([id]) => id === type) : groups;
  return (
    <>
      <Head title={`${placeName(place, words)} · ${type ? typeName(type, directory, words) : words.kind[kind.id]}`} back={type ? { place, kind: kind.id } : { place }} go={go} />
      {!shown.length && <p className="none">{words.empty}</p>}
      {shown.map(([id, brands]) => (
        <section key={id}>
          {shown.length > 1 && <h2>{typeName(id, directory, words)}</h2>}
          <ul className="rows">{brands.map((brand) => <li key={brand.id}><Go to={{ ...route, id: brand.id }} go={go}><Mark brand={brand} size={24} /><b>{brand[words.field]}</b><small>{brand.domains[0]}</small></Go></li>)}</ul>
        </section>
      ))}
    </>
  );
}

export function Fact({ label, values, href, show = (value) => value }: { label: string; values: string[]; href?: (value: string) => string; show?: (value: string) => string }) {
  const words = useWords();
  if (!values.length) return null;
  return (
    <div>
      <dt>{label}</dt>
      <dd>{values.map((value) => <span key={value}>{href ? <a href={href(value)}>{show(value)}</a> : show(value)}<CopyButton value={value} label={words.copy(value)} size="sm" feedback="none" onStateChange={(state) => (state === 'copied' || state === 'failed') && tellCopied(state === 'copied', value.includes('://') ? words.data.link : value, words)} /></span>)}</dd>
    </div>
  );
}

export function Profile({ directory, route, go, brand }: Shared & { brand: Brand }) {
  const { place, kind, type } = route;
  const words = useWords();
  const title = brand[words.field];
  const home = place ?? (brand.regions.length === 1 ? brand.regions[0] : undefined);
  const about = aboutOf(brand, directory, words);
  const runs = directory.carriers.filter(({ id, region }) => id === brand.id && (!place || (region ?? NOWHERE) === place));
  const flies = directory.airlines.filter(({ id, region }) => id === brand.id && (!place || region === place));
  const phones = (brand.phones ?? []).filter(({ region }) => !place || region === place);
  /** Numbers mean nothing without their country, so a brand in many places lists them by place. */
  const spread = !place && brand.regions.length > 1;
  const sample = (code: string) => (brand.phones ?? []).find(({ region }) => region === code)?.shown ?? runs.find(({ region }) => region === code)?.plmns[0] ?? flies.find(({ region }) => region === code)?.iata[0];
  const back = kind ? { place, kind, type } : place && brand.regions.length > 1 ? { id: brand.id } : undefined;
  return (
    <>
      <Head title={title} mark={<Mark brand={brand} size={36} />} note={[brand.name !== title && brand.name, about, home && !about.includes(placeName(home, words)) && placeName(home, words)].filter(Boolean).join(' · ')} back={back} go={go} />
      <dl className="facts">
        <Fact label={words.website} values={brand.domains} href={(domain) => `https://${domain}`} />
        {!spread && <>
          <Fact label={words.phone} values={[...new Set(phones.map(({ number, international }) => international ?? number))]} href={(number) => `tel:${number}`} show={(number) => phones.find(({ international }) => international === number)?.shown ?? number} />
          <Fact label={words.airlineCode} values={[...new Set(flies.flatMap(({ iata, icao }) => [...iata, ...icao]))]} />
          <Fact label={words.networkCode} values={[...new Set(runs.flatMap(({ plmns }) => plmns))]} />
          <Fact label={words.asNumber} values={[...new Set(runs.flatMap(({ asns }) => asns.map((asn) => `AS${asn}`)))]} />
        </>}
        <Fact label={words.addresses} values={(brand.networks ?? []).map(({ file }) => `${BASE}${file}`)} href={(address) => address.replace(BASE, '/latest/')} show={(address) => words.ranges(brand.networks!.find(({ file }) => address.endsWith(file))!.total)} />
      </dl>
      {spread && (
        <section>
          <h2>{words.regions(brand.regions.length)}</h2>
          <ul className="rows">{brand.regions.map((code) => <li key={code}><Go to={{ place: code, id: brand.id }} go={go}><b>{placeName(code, words)}</b><small>{sample(code)}</small><ChevronRightIcon /></Go></li>)}</ul>
        </section>
      )}
    </>
  );
}

export const routeOf = ({ brand, place }: Match): Route => (brand ? { place: place ?? (brand.regions.length === 1 ? brand.regions[0] : undefined), id: brand.id } : { place });

export function Results({ directory, matches, onPick }: { directory: Directory; matches: Match[]; onPick: (route: Route) => void }) {
  const words = useWords();
  if (!matches.length) return <p className="none">{words.missing}</p>;
  return (
    <ul className="rows">
      {matches.map((match) => (
        <li key={`${match.brand?.id} ${match.place} ${match.note}`}>
          <Go to={routeOf(match)} go={onPick}>
            {match.brand
              ? <><Mark brand={match.brand} size={24} /><b>{match.brand[words.field]}</b><small>{match.place ? placeName(match.place, words) : aboutOf(match.brand, directory, words)}</small></>
              : <><b>{placeName(match.place!, words)}</b><small>{match.note ?? words.region}</small></>}
          </Go>
        </li>
      ))}
    </ul>
  );
}
