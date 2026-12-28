import type { PageDirectory as Directory } from 'atlas-pipeline/formats';
import { BuildingIcon, NetworkIcon } from '@mokiea/react/icon';
import { useEffect, useState } from 'react';
import { readAddress } from '../lookup/address.ts';
import { type Holder, holderAt } from '../lookup/tables.ts';
import { readTable } from '../search/read.ts';
import { placeName } from './directory.ts';
import { useWords } from './language.ts';
import { Sign } from './mark.tsx';
import { Failed, Looking, None } from './none.tsx';
import { BrandRow, Fact, Head, PlaceRow, type Shared } from './panel.tsx';

/** What a file says about the open page, and a way to ask again. */
export interface Asked<T> {
  value?: T;
  failed: boolean;
  retry: () => void;
}

/** Reads the answer for a key, and forgets it when the key changes. */
export function useAsked<T>(key: string | undefined, read: (key: string) => Promise<T>): Asked<T> {
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<{ key: string; value?: T }>();
  useEffect(() => {
    if (!key) return;
    let left = false;
    setAnswer((before) => (before?.key === key && before.value !== undefined ? before : undefined));
    read(key).then(
      (value) => left || setAnswer({ key, value }),
      () => left || setAnswer({ key }),
    );
    return () => {
      left = true;
    };
  }, [key, attempt, read]);
  const own = answer?.key === key ? answer : undefined;
  return { value: own?.value, failed: Boolean(own) && own!.value === undefined, retry: () => setAttempt(attempt + 1) };
}

export async function readHolder(ip: string): Promise<Holder> {
  const address = readAddress(ip);
  const holder = address && (await holderAt(address, readTable));
  if (!holder) throw new Error(`${ip}: no answer`);
  return holder;
}

export function Waiting({ failed, retry }: Pick<Asked<unknown>, 'failed' | 'retry'>) {
  const words = useWords();
  return failed ? <Failed action={words.retry} onAction={retry} /> : <Looking />;
}

/** Where an address is and who runs it. */
export function Address({
  ip,
  asked,
  directory,
  go,
}: Pick<Shared, 'go'> & { ip: string; asked: Asked<Holder>; directory: Directory }) {
  const words = useWords();
  const { value: holder } = asked;
  const { country, asn, network } = holder ?? {};
  const brands = holder
    ? [...new Set([holder.service, holder.carrier])].flatMap((id) =>
        directory.brands.filter((brand) => brand.id === id),
      )
    : [];
  return (
    <>
      <Head
        title={ip}
        mark={
          <Sign>
            <NetworkIcon />
          </Sign>
        }
        note={country ? placeName(country, words) : undefined}
        go={go}
      />
      {!holder ? (
        <Waiting {...asked} />
      ) : !country && !asn ? (
        <None sign={<NetworkIcon />}>{words.unlisted}</None>
      ) : (
        <>
          <dl className="facts">
            <Fact sign={<BuildingIcon />} label={words.network} values={network ? [network] : []} />
            <Fact sign={<NetworkIcon />} label={words.asNumber} values={asn ? [`AS${asn}`] : []} />
          </dl>
          <ul className="rows">
            {brands.map((brand) => (
              <BrandRow
                key={brand.id}
                brand={brand}
                place={country && brand.regions.includes(country) ? country : undefined}
                directory={directory}
                go={go}
              />
            ))}
            {country && <PlaceRow place={country} go={go} />}
          </ul>
        </>
      )}
    </>
  );
}
