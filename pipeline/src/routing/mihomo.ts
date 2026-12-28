import type { List } from './lists.ts';
import { renderList } from './render.ts';

export const mihomo = {
  path: (list: List) => `mihomo/${list.path.replace(/\.list$/, '.yaml')}`,
  render: (list: List) =>
    renderList(
      list,
      'mihomo',
      (rule) => `  - ${JSON.stringify(rule)}`,
      list.blocks.length ? 'payload:\n' : 'payload: []',
    ),
};
