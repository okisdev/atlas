import { regionName } from '../directory/territories.ts';
import { type Checks, domain, isText } from '../directory/validation.ts';
import { createHostMatcher } from './matcher.ts';

export interface Block {
  note?: string;
  rules: string[];
  /** The brand whose service brings the rules. */
  owner?: string;
}
export interface List {
  path: string;
  title: string;
  kind: 'policy' | 'service' | 'region' | 'legacy';
  policy: string;
  sni: boolean;
  subcategory?: string;
  /** The territory whose services a list of a subcategory holds, null for its direct list. */
  region?: string | null;
  header: string[];
  blocks: Block[];
  rules: Set<string>;
}
/** An entry of `lists.json`. A region entry expands to one list for each territory. */
export interface Definition {
  path: string;
  title: string;
  kind: 'policy' | 'service' | 'region';
  sni?: boolean;
  intro?: string;
  header: string[];
  policy?: string;
  policySuffix?: string;
  blocks?: (Block & { networks?: string })[];
  subcategory?: string;
  zh?: string;
  legacy?: Record<'proxy' | 'direct', string>;
}
export interface Subcategory extends Definition {
  lists: Map<string | null, List>;
}

export const policies = new Map([
  ['direct', 'DIRECT'],
  ['direct-or-proxy', 'DIRECT or a proxy policy'],
  ['proxy', 'a proxy policy'],
  ['mainland', 'a mainland policy'],
  ['reject', 'a reject policy'],
  ['ai', 'an AI policy'],
  ['streaming', 'a streaming policy'],
  ['gaming', 'a gaming policy'],
]);

export function createList({
  path,
  title,
  kind,
  policy,
  sni = false,
  policySuffix = '',
  intro,
  header,
  subcategory,
  region,
}: Pick<List, 'path' | 'title' | 'kind' | 'policy' | 'header' | 'subcategory' | 'region'> &
  Pick<Definition, 'sni' | 'policySuffix' | 'intro'>): List {
  const expectation =
    policy === 'region'
      ? `a policy that exits in ${regionName(region!)}, or DIRECT where the gateway sits in ${regionName(region!)}`
      : policies.get(policy);
  const opening = `Expects ${expectation}${policySuffix}.`;
  return {
    path,
    title,
    kind,
    policy,
    sni,
    ...(subcategory !== undefined ? { subcategory, region } : {}),
    header: [intro ? `${opening} ${intro}` : opening, ...header],
    blocks: [],
    rules: new Set(),
  };
}

/** Fails when a reject list catches a protected host, or the list it names misses it. */
export function checkProtected(
  entries: { host: string; list?: string; reason: string }[],
  lists: List[],
  { fail, keys }: Checks,
) {
  if (!Array.isArray(entries)) return fail('data/routing/protected.json: must be an array');
  const matchers = new Map(lists.map((list) => [list.path, createHostMatcher([list])]));
  for (const [index, entry] of entries.entries()) {
    const where = `data/routing/protected.json[${index}]`;
    if (!keys(entry, ['host', 'list', 'reason'], where)) continue;
    if (!isText(entry.reason)) fail(`${where}: reason is required`);
    if (typeof entry.host !== 'string' || !domain.test(entry.host)) {
      fail(`${where}: host must be a domain`);
      continue;
    }
    for (const [path, match] of matchers) {
      if (!path.startsWith('Library/Reject/')) continue;
      const hit = match(entry.host);
      if (hit) fail(`${where}: ${entry.host} is protected but ${path} rejects it with ${hit.rule}`);
    }
    if (entry.list !== undefined) {
      if (!matchers.has(entry.list)) fail(`${where}: ${entry.list} is not a list`);
      else if (!matchers.get(entry.list)!(entry.host)) fail(`${where}: ${entry.list} does not match ${entry.host}`);
    }
  }
}

/** Names in the blocks of service lists that no brand claims. */
export function unclaimedNames(lists: List[], domainOwner: Map<string, string>) {
  const unclaimed: string[] = [];
  for (const list of lists) {
    if (list.kind !== 'service') continue;
    for (const block of list.blocks) {
      if (block.owner) continue;
      for (const rule of block.rules) {
        const [type, name] = rule.split(',');
        if (type !== 'DOMAIN' && type !== 'DOMAIN-SUFFIX') continue;
        const labels = name.split('.');
        if (!labels.some((_, index) => domainOwner.has(labels.slice(index).join('.')))) {
          unclaimed.push(`${list.path}: ${name}`);
        }
      }
    }
  }
  return unclaimed;
}
