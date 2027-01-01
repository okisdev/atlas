import { useEffect, useRef } from 'react';

const ITEMS = '.card:not([data-gone]) [data-item]';

/** The item that an arrow leads to, by where the items are on the screen. A row of chips and a list work the same. */
function beyond(items: HTMLElement[], from: HTMLElement, key: string): HTMLElement | undefined {
  const index = items.indexOf(from);
  if (key === 'ArrowLeft') return items[index - 1];
  if (key === 'ArrowRight') return items[index + 1];
  const down = key === 'ArrowDown';
  const box = from.getBoundingClientRect();
  const middle = (box.left + box.right) / 2;
  const others = items
    .map((item) => ({ item, box: item.getBoundingClientRect() }))
    .filter((other) => (down ? other.box.top >= box.bottom - 1 : other.box.bottom <= box.top + 1));
  if (!others.length) return;
  const line = down
    ? Math.min(...others.map((other) => other.box.top))
    : Math.max(...others.map((other) => other.box.top));
  const away = (other: DOMRect) => Math.abs((other.left + other.right) / 2 - middle);
  return others.filter((other) => Math.abs(other.box.top - line) < 4).sort((a, b) => away(a.box) - away(b.box))[0].item;
}

/** Moves the focus through the chips and rows of the open card. The field comes after the last one, where it is on the screen. */
function roam(event: KeyboardEvent, field: HTMLInputElement) {
  const items = [...document.querySelectorAll<HTMLElement>(ITEMS)].filter((item) => item.getClientRects().length);
  if (!items.length) return;
  const from = items.find((item) => item === document.activeElement);
  const side = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
  if (!from && side) return;
  event.preventDefault();
  const next = from ? beyond(items, from, event.key) : event.key === 'ArrowDown' ? items[0] : items.at(-1)!;
  if (next) next.focus();
  else if (!side) field.focus();
}

export interface Search {
  /** Moves the current row by one, from the last to the first and back. */
  move: (step: 1 | -1) => void;
  open: (inNewTab: boolean) => void;
}

/** One set of keys for the page. With results open they move through the results, and otherwise through what the card offers. */
export function useKeys(field: { current: HTMLInputElement | null }, search: Search | undefined, stepBack: () => void) {
  const latest = useRef({ search, stepBack });
  latest.current = { search, stepBack };
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      /* An input method uses the same keys to pick a word. */
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.altKey) return;
      if (target.closest('[role^="menu"], [aria-expanded="true"][aria-haspopup]')) return;
      if (target !== field.current && target.matches('input,select,textarea')) return;
      const { search, stepBack } = latest.current;
      const free = target === field.current || target === document.body;
      if (event.key === 'Escape') {
        event.preventDefault();
        stepBack();
      } else if (event.key.startsWith('Arrow') && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
        if (!free && !target.closest('.bar')) return;
        if (!search) roam(event, field.current!);
        else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          search.move(event.key === 'ArrowDown' ? 1 : -1);
        }
      } else if (event.key === 'Enter' && search && free) {
        event.preventDefault();
        search.open(event.metaKey || event.ctrlKey);
      }
    };
    addEventListener('keydown', press);
    return () => removeEventListener('keydown', press);
  }, [field]);
}
