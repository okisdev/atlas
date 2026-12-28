import type { PageDirectory as Directory } from 'atlas-pipeline/formats';
import { type Hit, START, WHOLE, WORD } from './hit.ts';
import { brandKey, brandRoute, brandWeight } from './names.ts';
import { marked } from './text.ts';

/** The host in a link or an address of mail, or in the start of one. */
const hostIn = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replace(/^[a-z][\w+.-]*:\/\//, '')
    .replace(/^[^/@]*@/, '')
    .replace(/[/?#].*$/, '')
    .replace(/:\d+$/, '')
    .replace(/^www\./, '')
    .replace(/\.$/, '');

/** Finds the brand behind a domain or a host below it. The longest domain wins. */
export function domainReader({ brands }: Directory) {
  const domains = brands.flatMap((brand) => brand.domains.map((domain) => ({ brand, domain })));
  return (text: string): Hit[] => {
    const host = hostIn(text);
    if (host.length < 3 || !/^[a-z\d_-]+(\.[a-z\d_-]+)*$/.test(host) || /^[\d.]+$/.test(host)) return [];
    const above = domains.filter(
      ({ domain }) => host === domain || (host.includes('.') && host.endsWith(`.${domain}`)),
    );
    const nearest = Math.max(0, ...above.map(({ domain }) => domain.length));
    /* `online.example.co` is on its way to a host below `example.com`. */
    const tails = host
      .split('.')
      .map((_, index, labels) => labels.slice(index).join('.'))
      .filter((tail, index) => !index || tail.includes('.'));
    return domains.flatMap(({ brand, domain }): Hit[] => {
      const hit = (fit: number, typed: number, weight = 0): Hit[] => [
        {
          key: brandKey(brand),
          to: brandRoute(brand),
          subject: { brand },
          fit,
          weight: brandWeight(brand) + weight,
          evidence: marked(domain, 0, typed),
        },
      ];
      if (domain.length === nearest && (host === domain || host.endsWith(`.${domain}`)))
        return hit(WHOLE, domain.length, 1000);
      const tail = tails.find((part) => domain.startsWith(part));
      return tail ? hit(tail === host ? (host.includes('.') ? START : WORD) : WORD, tail.length) : [];
    });
  };
}
