import { Resvg } from '@resvg/resvg-js';

const SIDE = 48;
/** The brightness of the card behind an icon at night, as `page.css` sets it. */
const NIGHT = 0.017;

const linear = (value: number) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const LEVELS = Array.from({ length: 256 }, (_, value) => linear(value / 255));

/** The pixels as resvg draws them, with each color already multiplied by its alpha. */
function pixelsOf(content: string | Buffer) {
  const drawing =
    typeof content === 'string'
      ? content
      : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIDE} ${SIDE}"><image width="${SIDE}" height="${SIDE}" href="data:image/png;base64,${content.toString('base64')}"/></svg>`;
  return new Resvg(drawing, { fitTo: { mode: 'width', value: SIDE }, font: { loadSystemFonts: false } }).render();
}

/** How much of an icon a ground of the given brightness swallows. One that brings its own ground loses nothing. */
function lostOn(ground: number, content: string | Buffer): number {
  const { pixels, width, height } = pixelsOf(content);
  let seen = 0;
  let lost = 0;
  for (let at = 0; at < pixels.length; at += 4) {
    const alpha = pixels[at + 3];
    if (alpha < 128) continue;
    seen++;
    const [red, green, blue] = [0, 1, 2].map((channel) => LEVELS[Math.round((pixels[at + channel] * 255) / alpha)]);
    const light = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    if ((Math.max(light, ground) + 0.05) / (Math.min(light, ground) + 0.05) < (ground < 0.5 ? 1.8 : 1.15)) lost++;
  }
  return seen < width * height * 0.9 ? lost / seen : 0;
}

/** Whether a dark page swallows a third of an icon, such as the dark name beside a colored sign. */
export const needsPlate = (content: string | Buffer) => lostOn(NIGHT, content) > 0.35;
/** Whether an icon is mostly white on nothing, which leaves it empty on a light page and on a contact card. */
export const isWhite = (content: string | Buffer) => lostOn(1, content) > 0.95;
