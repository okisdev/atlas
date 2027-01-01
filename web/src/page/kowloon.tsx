import type { Interchange } from 'atlas-pipeline/formats';
import { boardLink } from '../search/rail.ts';
import { networkRoute, stopRoute } from '../search/transit.ts';
import { catalog } from '../catalog.ts';
import { useWords } from './language.ts';
import { useAsked, Waiting } from './address.tsx';
import { Go, type Shared } from './panel.tsx';

const links = () => catalog<Interchange[]>(location.origin, 'catalog/transit/hk/west-kowloon.json');
export function Kowloon({ go, station }: { go: Shared['go']; station: string }) {
  const { transit: l } = useWords();
  const rows = useAsked(['hk-wek', 'hk-aus', 'hk-kow'].includes(station) ? 'west' : undefined, links);
  if (!rows.value) return rows.failed ? <Waiting {...rows} /> : null;
  return (
    <details className="transit-details interchange">
      <summary>{station === 'hk-wek' ? l.hk : l.west}</summary>
      <ul className="rows">
        {rows.value
          .filter(([from]) => from === station)
          .map(([, to, m, a, b]) => (
            <li key={to}>
              <Go
                go={go}
                to={to === 'hk-wek' ? boardLink('cn-xja') : { ...stopRoute(to, networkRoute('hk')), exit: b }}
              >
                <b>{to === 'hk-wek' ? l.west : to === 'hk-kow' ? l.kowloon : l.austin}</b>
                <small>
                  {a} → {b} · {m} m
                </small>
              </Go>
            </li>
          ))}
      </ul>
      <p className="rail-note">{l.border}</p>
    </details>
  );
}
