import { readFileSync } from 'node:fs';
import { type Checks, isId, isText, type Names, nameError } from './validation.ts';

export interface BrandType extends Names {
  id: string;
}
export interface Merchant {
  type: string;
  about?: string;
  aliases?: string[];
}

export function loadMerchants(path: string, { fail, keys }: Checks) {
  const merchants = new Map<string, Merchant>();
  const { types, brands, ...rest }: { types: BrandType[]; brands: Record<string, Merchant> } = JSON.parse(readFileSync(path, 'utf8'));
  for (const key of Object.keys(rest)) fail(`data/merchants.json: unknown key ${key}`);
  const typeIds = new Set<string>();
  for (const type of types) {
    if (!keys(type, ['id', 'name', 'zh', 'zhHant'], `merchant type ${type?.id}`)) continue;
    if (!isId(type.id)) fail(`merchant type ${type.id}: needs an id`);
    if (nameError(type)) fail(`merchant type ${type.id}: ${nameError(type)}`);
    if (typeIds.has(type.id)) fail(`merchant type ${type.id}: listed twice`);
    typeIds.add(type.id);
  }
  const claimed = new Map<string, string>();
  for (const [id, merchant] of Object.entries(brands)) {
    const where = `merchant ${id}`;
    if (!keys(merchant, ['type', 'about', 'aliases'], where)) continue;
    const { type, about, aliases } = merchant;
    if (!typeIds.has(type)) fail(`${where}: unknown type ${type}`);
    if (about !== undefined && !isText(about)) fail(`${where}: about is one line of text`);
    if (aliases !== undefined && !(Array.isArray(aliases) && aliases.length && aliases.every(isText))) {
      fail(`${where}: aliases must be a non empty array of names`);
      continue;
    }
    for (const alias of aliases ?? []) {
      const key = alias.toLowerCase();
      if (claimed.has(key)) fail(`${where}: ${alias} already belongs to ${claimed.get(key)}`);
      claimed.set(key, id);
    }
    merchants.set(id, merchant);
  }
  return { types, merchants };
}
