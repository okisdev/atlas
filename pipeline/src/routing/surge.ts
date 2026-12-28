import type { List } from './lists.ts';
import { renderList } from './render.ts';

export const surge = {
  path: (list: List) => `surge/${list.path}`,
  render: (list: List) => renderList(list, 'surge', (rule) => rule),
};
