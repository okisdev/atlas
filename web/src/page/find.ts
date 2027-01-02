import type { PageDirectory as Directory } from 'atlas-pipeline/formats';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import type { Hit } from '../search/hit.ts';
import { createSearch, ranked } from '../search/index.ts';
import { isAddress, type Live, liveReader } from '../search/live.ts';
import { institutionsAt, organizationNames, readNumberTable, readTable, stationNames } from '../search/read.ts';
import { transitHits, transitQuery } from '../search/transit.ts';
import { railHits, trainPattern } from '../search/rail.ts';
import { jpQuery, jpRailHits } from '../search/jp-rail.ts';
import { isQuery } from '../search/text.ts';

export interface Found {
  /** The text that the hits answer. */
  text: string;
  hits: Hit[];
  /** The hits still answer an earlier text, until a file arrives. */
  pending: boolean;
  /** Why there are no hits yet, or no more of them. */
  state?: 'looking' | 'wide' | 'failed';
  retry: () => void;
}

const NONE: Hit[] = [];

/** Answers the text as it is typed. What needs a file joins the rest when it arrives, and until then the last answer stays. */
export function useFound(
  directory: Directory | undefined,
  query: string,
  localTransit?: 'sg' | 'hk',
  localJpRail?: boolean,
): Found | undefined {
  const text = useDeferredValue(query);
  const search = useMemo(() => directory && createSearch(directory), [directory]);
  const read = useMemo(
    () =>
      directory &&
      liveReader(directory, {
        readTable,
        readNumberTable,
        institutionsAt,
        organizationNames,
        stationNames,
        railHits,
        localTransit: localTransit === 'hk',
        transitHits: (text) => transitHits(text, localTransit),
        localJpRail,
        jpRailHits,
      }),
    [directory, localTransit, localJpRail],
  );
  const known = useMemo(() => (search && isQuery(text) ? search(text) : NONE), [search, text]);
  const ask = useMemo(() => (isQuery(text) ? read?.(text) : undefined), [read, text]);
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<{ ask: typeof ask; live: Live | 'failed' }>();
  useEffect(() => {
    if (!ask) return setAnswer(undefined);
    let left = false;
    const settle = (live: Live | 'failed') => left || setAnswer({ ask, live });
    ask().then(settle, () => settle('failed'));
    return () => {
      left = true;
    };
  }, [ask, attempt]);

  const settled = !ask || answer?.ask === ask;
  /* An address reads as a name too, `99.9` as one with 99 in it, so nothing stands in for the answer of its file. */
  const address = Boolean(ask) && isAddress(text);
  const train = !settled && (trainPattern.test(text.trim()) || transitQuery(text) || jpQuery(text));
  const pending = !settled && (!known.length || address || train);
  /* Until then the answer to an earlier text fills in. */
  const live = ask && (settled || pending) ? answer?.live : undefined;
  const hits = useMemo(() => {
    if (train) return NONE;
    if (Array.isArray(live) && live.length) return ranked([...live, ...known]);
    return address && live !== 'wide' ? NONE : known;
  }, [live, known, address, train]);
  if (!directory || !isQuery(text)) return undefined;
  const state = hits.length ? undefined : pending ? 'looking' : typeof live === 'string' ? live : undefined;
  const retry = () => {
    setAnswer(undefined);
    setAttempt(attempt + 1);
  };
  return { text, hits, pending, state, retry };
}
