/**
 * Draws the flags of the component library as small pictures, because all of them together weigh more than the page. Run it by hand
 * after an update of the library: node web/flags.mjs
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as icons from '@mokiea/react/icon';
import { Resvg } from '@resvg/resvg-js';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const OUTPUT = fileURLToPath(new URL('./public/flags/', import.meta.url));
/** Three times the width that a row shows. */
const WIDTH = 60;

rmSync(OUTPUT, { recursive: true, force: true });
mkdirSync(OUTPUT);
let total = 0;
let bytes = 0;
for (const [name, Flag] of Object.entries(icons)) {
  const code = /^Flag([A-Z]{2})Icon$/.exec(name)?.[1].toLowerCase();
  if (!code) continue;
  const drawing = /href="data:image\/svg\+xml,([^"]+)"/.exec(renderToStaticMarkup(createElement(Flag)))[1];
  const picture = new Resvg(decodeURIComponent(drawing), { fitTo: { mode: 'width', value: WIDTH } }).render().asPng();
  total++;
  bytes += picture.length;
  writeFileSync(`${OUTPUT}${code}.png`, picture);
}
console.log(`${total} flags, ${Math.round(bytes / 1000)} kB.`);
