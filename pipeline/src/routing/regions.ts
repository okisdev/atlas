import { parseNetwork } from '../networks/ranges.ts';
import type { List } from './lists.ts';

interface Cidr {
  prefix: number;
  network: bigint;
}
interface Matcher {
  rule: string;
  type: string;
  value: string;
  cidr?: Cidr;
}

const domainTypes = ['DOMAIN', 'DOMAIN-SUFFIX', 'DOMAIN-WILDCARD'];
const ipWidths = new Map([
  ['IP-CIDR', 32],
  ['IP-CIDR6', 128],
]);

function parseCidr(type: string, value = ''): Cidr | undefined {
  const width = ipWidths.get(type)!;
  const range = parseNetwork(value);
  if (!range || range.family !== (width === 32 ? 4 : 6)) return;
  const prefix = Number(value.split('/')[1]);
  return { prefix, network: range.first >> BigInt(width - prefix) };
}

export function regionRuleError(rule: unknown) {
  if (typeof rule !== 'string') return;
  const [type, value] = rule.split(',');
  if (domainTypes.includes(type)) return;
  if (!ipWidths.has(type))
    return `${type} is not allowed in routes. Use ${[...domainTypes, ...ipWidths.keys()].join(', ')}`;
  if (!parseCidr(type, value)) return `${rule} must use a canonical CIDR`;
}

function globStates(patterns: string[]) {
  const states = new Set<string>();
  for (let pattern of patterns) {
    while (!states.has(pattern)) {
      states.add(pattern);
      if (!pattern.startsWith('*')) break;
      pattern = pattern.slice(1);
    }
  }
  return states;
}

function globStep(states: Set<string>, char: string | null) {
  const next: string[] = [];
  for (const pattern of states) {
    const token = pattern[0];
    if (token === '*') next.push(pattern);
    else if (token === '?' || token === char) next.push(pattern.slice(1));
  }
  return globStates(next);
}

function globCovers(broader: string[], narrower: string[]) {
  // All characters absent from both patterns have the same transitions.
  const alphabet = new Set<string | null>([...Array.from(broader.join('') + narrower.join('')), null]);
  alphabet.delete('*');
  alphabet.delete('?');
  const pending = [[globStates(broader), globStates(narrower)]];
  const seen = new Set<string>();
  while (pending.length) {
    const [wide, narrow] = pending.pop()!;
    if (narrow.has('') && !wide.has('')) return false;
    const key = JSON.stringify([[...wide].sort(), [...narrow].sort()]);
    if (seen.has(key)) continue;
    seen.add(key);
    for (const char of alphabet) {
      const next = globStep(narrow, char);
      if (next.size) pending.push([globStep(wide, char), next]);
    }
  }
  return true;
}

function domainPatterns({ type, value }: Matcher) {
  return type === 'DOMAIN-SUFFIX' ? [value, `*.${value}`] : [value];
}

function covers(broader: Matcher, narrower: Matcher) {
  if (broader.cidr || narrower.cidr) {
    if (!broader.cidr || !narrower.cidr || broader.type !== narrower.type) return false;
    const wide = broader.cidr;
    const narrow = narrower.cidr;
    return narrow.prefix >= wide.prefix && narrow.network >> BigInt(narrow.prefix - wide.prefix) === wide.network;
  }
  if (broader.type === 'DOMAIN') return narrower.type === 'DOMAIN' && broader.value === narrower.value;
  if (broader.type === 'DOMAIN-SUFFIX' && narrower.type !== 'DOMAIN-WILDCARD') {
    return narrower.value === broader.value || narrower.value.endsWith(`.${broader.value}`);
  }
  return globCovers(domainPatterns(broader), domainPatterns(narrower));
}

export function orderRegionLists(lists: Map<string | null, List>) {
  const pending = [...lists.values()].sort((a, b) => {
    const left = a.region ?? '';
    const right = b.region ?? '';
    return left < right ? -1 : left > right ? 1 : 0;
  });
  const prerequisites = new Map<List, Set<List>>();
  const direct = lists.get(null);
  const rules = new Map<List, Matcher[]>();
  for (const list of pending) {
    prerequisites.set(list, new Set(direct && list !== direct ? [direct] : []));
    rules.set(
      list,
      [...list.rules].map((rule) => {
        const [type, value] = rule.split(',');
        return { rule, type, value, cidr: ipWidths.has(type) ? parseCidr(type, value) : undefined };
      }),
    );
  }
  for (const broader of pending) {
    for (const narrower of pending) {
      if (broader === narrower) continue;
      const covering = rules.get(broader)!.find((wide) => rules.get(narrower)!.some((narrow) => covers(wide, narrow)));
      if (!covering) continue;
      if (broader === direct)
        throw new Error(`${narrower.path} must precede the direct list ${direct.path} because of ${covering.rule}`);
      prerequisites.get(broader)!.add(narrower);
    }
  }
  const ordered: List[] = [];
  while (pending.length) {
    const index = pending.findIndex((list) => prerequisites.get(list)!.size === 0);
    if (index < 0)
      throw new Error(`Region list order has a cycle among ${pending.map((list) => list.path).join(', ')}`);
    const [next] = pending.splice(index, 1);
    ordered.push(next);
    for (const list of pending) prerequisites.get(list)!.delete(next);
  }
  return ordered;
}
