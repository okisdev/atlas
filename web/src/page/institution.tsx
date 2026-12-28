import { Button } from '@mokiea/react/button';
import { useEffect, useState } from 'react';
import { placeName } from './directory.ts';
import { useWords } from './language.ts';
import { Fact, Go } from './panel.tsx';
import type { Route } from './route.ts';

interface Entry {
  bic: string;
  name: string;
  local?: string;
  lei: string;
}

/** Who holds a SWIFT code that no brand of the directory has. The codes of a place are read when one of them is asked for. */
export function Institution({ bic, onPick }: { bic: string; onPick: (route: Route) => void }) {
  const words = useWords();
  const place = bic.slice(4, 6).toLowerCase();
  const [attempt, setAttempt] = useState(0);
  const [entries, setEntries] = useState<Entry[] | 'failed'>();
  useEffect(() => {
    const leaving = new AbortController();
    setEntries(undefined);
    fetch(`/latest/catalog/bics/${place}.json`, {
      signal: AbortSignal.any([leaving.signal, AbortSignal.timeout(10_000)]),
    })
      .then((response) => (response.ok ? response.json() : Promise.reject(response)))
      .then(
        ({ bics }) => setEntries(bics),
        () => leaving.signal.aborted || setEntries('failed'),
      );
    return () => leaving.abort();
  }, [place, attempt]);
  if (!entries)
    return (
      <p className="none" role="status">
        {words.looking}
      </p>
    );
  if (entries === 'failed')
    return (
      <p className="none">
        {words.failed}
        <Button onClick={() => setAttempt(attempt + 1)}>{words.retry}</Button>
      </p>
    );
  const entry = entries.find((candidate) => candidate.bic === bic);
  return (
    <>
      {!entry && <p className="none">{words.unknownCode}</p>}
      <dl className="facts">
        <Fact label={words.legalName} values={entry ? [entry.name, ...(entry.local ? [entry.local] : [])] : []} />
        <Fact label={words.swiftCode} values={entry ? [entry.bic] : []} />
        <Fact label="LEI" values={entry ? [entry.lei] : []} />
      </dl>
      <ul className="rows">
        <li>
          <Go to={{ place }} go={onPick}>
            <b>{placeName(place, words)}</b>
            <small>{words.region}</small>
          </Go>
        </li>
      </ul>
    </>
  );
}
