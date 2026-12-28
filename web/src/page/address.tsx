import type { PageDirectory as Directory } from 'atlas-pipeline/formats';
import { Button } from '@mokiea/react/button';
import { useEffect, useState } from 'react';
import { placeName } from './directory.ts';
import { useWords } from './language.ts';
import { Mark } from './mark.tsx';
import { Fact, Go } from './panel.tsx';
import type { Route } from './route.ts';

interface Answer {
  ip: string;
  country: string | null;
  asn: number | null;
  network: string | null;
  carrier: string | null;
  service: string | null;
}

/** An address that is written out in full. Half of one could still become a name or a number. */
export const addressIn = (query: string) => {
  const text = query.trim().replace(/^\[(.*)\]$/, '$1');
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(text))
    return text.split('.').every((part) => Number(part) < 256) ? text.split('.').map(Number).join('.') : undefined;
  return text.includes(':') && /^[\da-f:.]+$/i.test(text) && URL.canParse(`http://[${text}]`)
    ? text.toLowerCase()
    : undefined;
};

/** Where an address is and who runs it. */
export function Address({
  ip,
  directory,
  onPick,
}: {
  ip: string;
  directory: Directory;
  onPick: (route: Route) => void;
}) {
  const words = useWords();
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<Answer | 'failed'>();
  useEffect(() => {
    const leaving = new AbortController();
    setAnswer(undefined);
    fetch(`/ip/${ip}`, { signal: AbortSignal.any([leaving.signal, AbortSignal.timeout(10_000)]) })
      .then((response) => (response.ok ? response.json() : Promise.reject(response)))
      .then(setAnswer, () => leaving.signal.aborted || setAnswer('failed'));
    return () => leaving.abort();
  }, [ip, attempt]);
  if (!answer)
    return (
      <p className="none" role="status">
        {words.looking}
      </p>
    );
  if (answer === 'failed')
    return (
      <p className="none">
        {words.failed}
        <Button onClick={() => setAttempt(attempt + 1)}>{words.retry}</Button>
      </p>
    );
  const { country, asn, network } = answer;
  const brands = [...new Set([answer.service, answer.carrier])].flatMap((id) =>
    directory.brands.filter((brand) => brand.id === id),
  );
  if (!country && !asn && !brands.length) return <p className="none">{words.unlisted}</p>;
  return (
    <>
      <ul className="rows">
        {brands.map((brand) => (
          <li key={brand.id}>
            <Go
              to={{ id: brand.id, place: country && brand.regions.includes(country) ? country : undefined }}
              go={onPick}
            >
              <Mark brand={brand} size={24} />
              <b>{brand[words.field]}</b>
            </Go>
          </li>
        ))}
        {country && (
          <li>
            <Go to={{ place: country }} go={onPick}>
              <b>{placeName(country, words)}</b>
              <small>{words.region}</small>
            </Go>
          </li>
        )}
      </ul>
      <dl className="facts">
        <Fact label={words.network} values={network ? [network] : []} />
        <Fact label={words.asNumber} values={asn ? [`AS${asn}`] : []} />
      </dl>
    </>
  );
}
