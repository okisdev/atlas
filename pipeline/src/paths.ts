import { fileURLToPath } from 'node:url';

const folder = (name: string) => fileURLToPath(new URL(`../../${name}`, import.meta.url));

export const data = folder('data');
export const dist = folder('dist');
/** Downloads that a digest in `data/` pins. */
export const cache = folder('.cache');
