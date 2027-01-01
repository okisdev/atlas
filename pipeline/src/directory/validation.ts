import type { Names } from '../formats.ts';

export interface Checks {
  fail: (message: string) => void;
  keys: (object: unknown, allowed: string[], where: string) => boolean;
  /** Throws every failure at once. */
  finish: () => void;
}

export const domain = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/;
export const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '' && !/[\r\n|]/.test(value);
export const isId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value);

export const isList = (value: unknown, accepts: (item: any) => boolean) =>
  Array.isArray(value) &&
  value.length > 0 &&
  new Set(value).size === value.length &&
  value.every((item) => accepts(item));

/** English, Simplified Chinese and Traditional Chinese each have a field. A brand without a Chinese name repeats the one it uses. */
export function nameError({ name, zh, zhHant }: Partial<Names>) {
  if (![name, zh, zhHant].every(isText)) return 'name, zh and zhHant are each required as one line of text';
  if (/\p{Script=Han}/u.test(name!)) return 'name is in English';
  return undefined;
}

export function validation(): Checks {
  const errors: string[] = [];
  function fail(message: string) {
    errors.push(message);
  }
  function keys(object: unknown, allowed: string[], where: string) {
    if (typeof object !== 'object' || object === null || Array.isArray(object)) {
      fail(`${where}: must be an object`);
      return false;
    }
    for (const key of Object.keys(object)) {
      if (!allowed.includes(key)) fail(`${where}: unknown key ${key}`);
    }
    return true;
  }
  function finish() {
    if (errors.length) throw new Error(errors.join('\n'));
  }
  return { fail, keys, finish };
}

export function isOfficialSource(value: unknown) {
  return typeof value === 'string' && URL.canParse(value) && new URL(value).protocol === 'https:';
}

export function isDate(value: unknown) {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString().startsWith(value)
  );
}

const timezones = new Map<string, boolean>();
export function isTimezone(name: string) {
  if (!timezones.has(name)) {
    try {
      timezones.set(
        name,
        /^[A-Z]\w+\/[\w/-]+$/.test(name) && Boolean(new Intl.DateTimeFormat('en', { timeZone: name })),
      );
    } catch {
      timezones.set(name, false);
    }
  }
  return timezones.get(name)!;
}

export function isTravelUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !isOfficialSource(value) || !/^https:\/\/[^/]/.test(value) || /\s/.test(value))
    return false;
  const { username, password, hostname, searchParams } = new URL(value);
  return (
    !username &&
    !password &&
    !/(^|\.)iata\.org\.*$/.test(hostname) &&
    ![...searchParams.keys()].some((name) =>
      /^(?:key|api[_-]?key|access_token|token|password|secret|signature)$/i.test(name),
    )
  );
}
