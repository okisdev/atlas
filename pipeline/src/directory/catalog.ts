import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { isRegion } from './territories.ts';
import { type Checks, domain, isId, nameError, type Names } from './validation.ts';

export interface Block {
  note?: string;
  rules: string[];
  /** The service that brings the rules. */
  owner?: string;
}
type Rules = string[] | (string[] | Block)[];
/** A service as `services/` holds it. */
interface Entry extends Names {
  id: string;
  category: string;
  subcategory?: string;
  region?: string;
  exit?: 'direct';
  routes?: Rules;
  lists?: Record<string, Rules>;
  names?: string[];
}
/** Takes the rules of a service for a list, or for the list of its region when the path is null. */
export type AddBlock = (path: string | null, block: Block, where: string, service: Entry) => void;

export interface Owner extends Names {
  id: string;
}
export interface Service extends Names {
  id: string;
  owner?: string;
  category: string;
  subcategory?: string;
  region?: string;
  domains: string[];
}

const categories = new Set([
  'ai',
  'cloud',
  'developer',
  'finance',
  'gaming',
  'lifestyle',
  'music',
  'news',
  'platform',
  'productivity',
  'shopping',
  'social',
  'storage',
  'video',
]);

function normalizeBlocks(value: Rules, where: string, fail: Checks['fail']): Block[] {
  if (!Array.isArray(value) || value.length === 0) {
    fail(`${where}: rules are required`);
    return [];
  }
  if (value.every((item) => typeof item === 'string')) return [{ rules: value }];
  return (value as (string[] | Block)[]).map((item) => (Array.isArray(item) ? { rules: item } : item));
}

export function loadCatalog(directory: string, { fail, keys }: Checks, subcategories: Map<string, { title: string; zh?: string }>, addBlock: AddBlock) {
  const owners: Owner[] = [];
  const services: Service[] = [];
  const domainOwner = new Map<string, string>();
  const serviceIds = new Set<string>();
  const entries = readdirSync(directory, { withFileTypes: true });
  for (const entry of entries)
    if (!entry.isFile() || !entry.name.endsWith('.json')) fail(`data/services/${entry.name}: only .json files belong here`);
  const files = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => entry.name)
    .sort();
  for (const file of files) {
    const group: { owner?: Owner; services: Entry[] } = JSON.parse(readFileSync(join(directory, file), 'utf8'));
    if (!keys(group, ['owner', 'services'], file)) continue;
    if (!Array.isArray(group.services) || group.services.length === 0) {
      fail(`${file}: services must be a non empty array`);
      continue;
    }
    const owner = group.owner;
    if (owner !== undefined) {
      if (!keys(owner, ['id', 'name', 'zh', 'zhHant'], `${file} owner`)) continue;
      if (!isId(owner.id)) fail(`${file}: owner needs an id`);
      if (nameError(owner)) fail(`${file} owner: ${nameError(owner)}`);
      if (`${owner.id}.json` !== file) fail(`${file}: an owner's file is named after its id`);
      if (group.services.length < 2) fail(`${file}: an owner groups two or more services`);
      owners.push({ id: owner.id, name: owner.name, zh: owner.zh, zhHant: owner.zhHant });
    }
    for (const service of group.services) {
      const where = `service ${service?.id}`;
      if (!keys(service, ['id', 'name', 'zh', 'zhHant', 'category', 'subcategory', 'region', 'exit', 'routes', 'lists', 'names'], where)) continue;
      if (!isId(service.id)) fail(`${file}: ${service.id} is not a lowercase kebab case id`);
      if (serviceIds.has(service.id)) fail(`${where}: duplicate id`);
      serviceIds.add(service.id);
      if (nameError(service)) fail(`${where}: ${nameError(service)}`);
      if (!categories.has(service.category)) fail(`${where}: unknown category ${service.category}`);
      const { subcategory, region, exit, routes } = service;
      if (subcategory === undefined) {
        if (region !== undefined) fail(`${where}: region requires a subcategory`);
        if (exit !== undefined) fail(`${where}: exit requires a subcategory`);
        if (routes !== undefined) fail(`${where}: routes require a subcategory`);
      } else {
        if (!subcategories.has(subcategory)) fail(`${where}: undeclared subcategory ${subcategory}`);
        if (!isRegion(region!)) fail(`${where}: region must be a lowercase ISO 3166-1 alpha-2 code`);
        if (routes === undefined) fail(`${where}: subcategory requires routes`);
      }
      if (exit !== undefined && exit !== 'direct') fail(`${where}: exit must be direct`);
      if (owner === undefined && `${service.category}.json` !== file)
        fail(`${where}: a service without an owner lives in ${service.category}.json`);
      if (service.names !== undefined && !Array.isArray(service.names)) fail(`${where}: names must be an array`);
      const names = new Set(Array.isArray(service.names) ? service.names : []);
      const destinations: [path: string | null, rules: Rules][] = Object.entries(service.lists ?? {});
      if (routes !== undefined && subcategories.has(subcategory!) && isRegion(region!)) {
        destinations.push([null, routes]);
      }
      for (const [path, value] of destinations) {
        for (const block of normalizeBlocks(value, `${where} ${path ?? 'routes'}`, fail)) {
          addBlock(path, block, where, service);
          for (const rule of Array.isArray(block?.rules) ? block.rules : []) {
            const [type, value] = String(rule).split(',');
            if (type === 'DOMAIN' || type === 'DOMAIN-SUFFIX') names.add(value);
          }
        }
      }
      for (const name of names) {
        if (typeof name !== 'string' || !domain.test(name)) fail(`${where}: ${name} is not a lowercase domain`);
        const previous = domainOwner.get(name);
        if (previous !== undefined && previous !== service.id) fail(`${where}: ${name} already belongs to ${previous}`);
        domainOwner.set(name, service.id);
      }
      services.push({
        id: service.id,
        name: service.name,
        zh: service.zh,
        zhHant: service.zhHant,
        ...(owner ? { owner: owner.id } : {}),
        category: service.category,
        ...(subcategory !== undefined ? { subcategory } : {}),
        ...(region !== undefined ? { region } : {}),
        domains: [...names].sort(),
      });
    }
  }
  const declared = [...subcategories].map(([id, { title: name, zh }]) => ({ id, name, ...(zh ? { zh } : {}) }));
  return { catalog: { owners, subcategories: declared, services }, domainOwner };
}
