import { readFileSync } from 'node:fs';
import type { Checks } from './validation.ts';

function patternError(pattern: unknown) {
  if (typeof pattern !== 'string' || !/^.+$/.test(pattern)) return 'a pattern is one line of text';
  try {
    if (new RegExp(pattern, 'iu').test('')) return `${pattern} matches anything`;
  } catch {
    return `${pattern} is not a regular expression`;
  }
}

export function loadStatements(path: string, { fail }: Checks) {
  const statements = new Map<string, string[]>();
  for (const [id, patterns] of Object.entries<string[]>(JSON.parse(readFileSync(path, 'utf8')))) {
    if (!Array.isArray(patterns) || !patterns.length) {
      fail(`statements ${id}: must be a non empty array`);
      continue;
    }
    const errors = patterns.map(patternError).filter(Boolean);
    for (const error of errors) fail(`statements ${id}: ${error}`);
    if (!errors.length) statements.set(id, patterns);
  }
  return statements;
}
