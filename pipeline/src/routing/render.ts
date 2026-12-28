import type { List } from './lists.ts';
import { type Target, targetRule } from './rules.ts';

export function renderList(list: List, target: Target, formatRule: (rule: string) => string, preamble = '') {
  const header = [`# Ruleset: ${list.title}`, ...list.header.flatMap((paragraph) => ['#', `# ${paragraph}`])];
  const blocks = list.blocks.map(({ note, rules }) => {
    const lines = rules.map((rule) => formatRule(targetRule(target, rule)));
    if (note) lines.unshift(`# ${note}`);
    return lines.join('\n');
  });
  return `${header.join('\n')}\n\n${preamble}${blocks.join('\n\n')}\n`;
}
