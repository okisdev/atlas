import type { PageDirectory as Directory } from 'atlas-pipeline/formats';
import { Button, IconButton } from '@mokiea/react/button';
import { SearchIcon, XIcon } from '@mokiea/react/icon';
import { Kbd, useShortcut } from '@mokiea/react/kbd';
import * as Menu from '@mokiea/react/menu';
import { lazy, Suspense, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Address, addressIn } from './address.tsx';
import { Contacts, Files } from './files.tsx';
import { bicIn, operators, search } from './directory.ts';
import { Fold } from './fold.tsx';
import { AIRPORT, ALL_KINDS, kindOf, TRAVEL } from './kinds.ts';
import { choose, LANGUAGES, useWords } from './language.ts';
import { Institution } from './institution.tsx';
import { AirportCard, Kinds, Listing, Profile, Results, routeOf } from './panel.tsx';
import { useRoute, type Route } from './route.ts';

const WorldMap = lazy(() => import('./map.tsx'));
function Language() {
  const words = useWords();
  return (
    <Menu.Root
      label={words.language}
      trigger={({ open, toggle }) => (
        <button
          type="button"
          aria-label={`${words.language}: ${words.self}`}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={toggle}
        >
          {words.self}
        </button>
      )}
    >
      <Menu.Content>
        <Menu.RadioGroup value={words.tag} onValueChange={choose}>
          {LANGUAGES.map(({ tag, self }) => (
            <Menu.RadioItem key={tag} value={tag} lang={tag}>
              {self}
            </Menu.RadioItem>
          ))}
        </Menu.RadioGroup>
      </Menu.Content>
    </Menu.Root>
  );
}

export function Page() {
  const words = useWords();
  const [route, go] = useRoute();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(false);
  const [directory, setDirectory] = useState<Directory>();
  const [failed, setFailed] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const settled = useDeferredValue(query);
  const ip = addressIn(settled);
  const matches = useMemo(() => (directory && !ip ? search(directory, settled) : []), [directory, ip, settled]);
  const bic = directory && !matches.length ? bicIn(settled, directory) : undefined;
  const brand = useMemo(
    () => (route.id ? directory?.brands.find(({ id }) => id === route.id) : undefined),
    [directory, route.id],
  );
  const airport = useMemo(
    () => (route.airport ? directory?.airports.find(({ iata }) => iata === route.airport) : undefined),
    [directory, route.airport],
  );
  const kind = ALL_KINDS.find(({ id }) => id === route.kind);

  useEffect(() => {
    import('virtual:directory').then(
      ({ default: loaded }) => setDirectory(loaded),
      () => setFailed(true),
    );
  }, []);
  useShortcut('/', (event) => {
    event.preventDefault();
    field.current?.select();
  });
  const totals = useMemo(() => {
    const counts = new Map<string, number>();
    if (!directory) return counts;
    const count = (code: string) => counts.set(code, (counts.get(code) ?? 0) + 1);
    const runs = operators(directory);
    for (const member of directory.brands) {
      if (runs.has(member.id)) continue;
      if (kind && (kindOf(member) !== kind || (route.type && member.type !== route.type))) continue;
      member.regions.forEach(count);
    }
    if (kind === TRAVEL && (!route.type || route.type === AIRPORT))
      for (const { region } of directory.airports) count(region);
    return counts;
  }, [directory, kind, route.type]);
  const visit = (next: Route) => {
    setQuery('');
    field.current?.blur();
    go(next);
  };
  const shared = { directory: directory!, route, go: visit };
  const content = failed ? (
    <p className="none">
      {words.failed}
      <Button onClick={() => location.reload()}>{words.reload}</Button>
    </p>
  ) : !directory ? undefined : settled.trim() ? (
    ip ? (
      <Address ip={ip} directory={directory} onPick={visit} />
    ) : bic ? (
      <Institution bic={bic} onPick={visit} />
    ) : (
      <Results directory={directory} matches={matches} onPick={visit} />
    )
  ) : route.data ? (
    route.data === 'contacts' ? (
      <Contacts {...shared} />
    ) : (
      <Files {...shared} />
    )
  ) : airport ? (
    <AirportCard {...shared} airport={airport} />
  ) : brand ? (
    <Profile {...shared} brand={brand} />
  ) : kind ? (
    <Listing {...shared} kind={kind} />
  ) : (
    (route.place || active) && <Kinds {...shared} />
  );
  const steps = [
    route.place,
    route.kind,
    route.type,
    route.id,
    route.airport,
    route.data,
    route.airport || route.data === 'contacts' ? 'deeper' : undefined,
  ];
  const view = !content ? undefined : settled.trim() ? 'search' : `at ${steps.join(' ')}`;
  return (
    <main>
      {directory && (
        <Suspense>
          <WorldMap
            totals={totals}
            counted={Boolean(kind) && !brand && !route.place}
            airports={directory.airports}
            airport={airport}
            onAirport={({ region, iata }) => visit({ place: region, kind: TRAVEL.id, airport: iata })}
            chosen={route.place ? [route.place] : airport ? [airport.region] : (brand?.regions ?? [])}
            layers={kind?.layers}
            onPlace={(code) => visit(code || route.place ? { place: code, kind: route.kind, type: route.type } : {})}
          />
        </Suspense>
      )}
      <header className="top">
        <strong>atlas</strong>
        {directory && (
          <button type="button" onClick={() => visit({ data: 'files' })}>
            {words.data.title}
          </button>
        )}
        <a href="https://github.com/okisdev/atlas">GitHub</a>
        <Language />
      </header>
      <div className="bar">
        {/* Pressing inside the card keeps the field focused, or the card would close under the pointer. */}
        <Fold
          view={view}
          depth={settled.trim() ? 9 : steps.filter(Boolean).length}
          onMouseDown={(event) => active && event.preventDefault()}
        >
          {content}
        </Fold>
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            if (matches.length) visit(routeOf(matches[0]));
          }}
        >
          <SearchIcon />
          <input
            ref={field}
            type="text"
            value={query}
            aria-label={words.search}
            placeholder={words.hint}
            onChange={(event) => setQuery(event.target.value)}
            onFocus={() => setActive(true)}
            onBlur={() => setActive(false)}
            onKeyDown={(event) =>
              event.key === 'Escape' && !event.nativeEvent.isComposing && (query ? setQuery('') : visit({}))
            }
            data-1p-ignore
            data-lpignore="true"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
          />
          {query ? (
            <IconButton
              label={words.clear}
              size="sm"
              icon={<XIcon />}
              onClick={() => {
                setQuery('');
                field.current?.focus();
              }}
            />
          ) : (
            <Kbd keys="/" size="sm" />
          )}
        </form>
      </div>
    </main>
  );
}
