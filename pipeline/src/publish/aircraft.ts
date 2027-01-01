import type { Model } from '../subjects/models.ts';

/** Views share a scale. Only overall length, span and height are measured. */
export function viewsOf(model: Model) {
  const { lengthM: l, wingspanM: w, heightM: h, fuselageWidthM } = model.dimensions;
  const wide = model.category === 'wide-body';
  const r = (fuselageWidthM ?? (wide ? 5.7 : model.category === 'narrow-body' ? 3.8 : 2.8)) / 2;
  const prop = model.engines.type === 'turboprop';
  const rear = model.engines.mount === 'rear';
  const high = model.wingPosition === 'high';
  const t = model.tail === 't-tail';
  const half = w / 2;
  const sweep = prop ? 0 : l * 0.21;
  const root = l * (prop ? 0.365 : rear ? 0.46 : 0.33);
  const e = r * (wide ? 0.5 : prop ? 0.32 : 0.53);
  const ink = '#405e78',
    metal = '#b6c9d7',
    edge = '#7392ac';
  const round = (n: number) => Number(n.toFixed(3));
  const pair = (shape: string) => shape + '<g transform="scale(1 -1)">' + shape + '</g>';
  const engines = (model.engines.count === 4 ? [0.34, 0.64] : [0.37]).map((k) => ({
    x: rear ? l * 0.75 : root + sweep * k - e * 1.6,
    y: rear ? r + e : k * half,
  }));
  const nacelle = (x: number, y: number) =>
    `<g transform="translate(${x} ${y})"><path fill="${ink}" d="M0 ${-e}h${2 * e}l${1.2 * e} ${0.44 * e}v${1.12 * e}l${-1.2 * e} ${0.44 * e}H0Q${-e * 0.36} 0 0 ${-e}"/>${prop ? `<ellipse rx=".18" ry="${e * 4}" fill="${edge}"/>` : ''}</g>`;
  const wing = `<path fill="${edge}" d="M${root} 0 L${root + sweep} ${half} h${l * 0.04} L${root + l * 0.18} ${half * 0.4} L${root + l * 0.26} 0Z"/>`;
  const tail = `<path d="M${l * 0.78} 0 L${l * 0.92} ${half * 0.34} h${l * 0.052} L${l * 0.94} 0Z"/>`;
  const body = `<path fill="${ink}" d="M0 0Q${r * 0.4} ${-r} ${r * 3.3} ${-r} H${l * 0.77} Q${l * 0.92} ${-r * 0.85} ${l} 0 Q${l * 0.92} ${r * 0.85} ${l * 0.77} ${r} H${r * 3.3} Q${r * 0.4} ${r} 0 0Z"/>`;
  const y = high ? -r * 0.72 : r * 0.5;
  const motorY = rear ? -r * 0.45 : y + e * 0.92;
  const fin = r * 1.95 - h;
  const side = `<path fill="${ink}" d="M0 0 Q0 ${-r * 0.5} ${r * 1.2} ${-r * 0.58} Q${r * 2} ${-r} ${r * 3.3} ${-r} H${l * 0.78} L${l * 0.92} ${fin} h${l * 0.05} L${l * 0.96} ${-r * 0.6} L${l} ${-r * 0.22} L${l * 0.77} ${r} H${r * 3.3}Q0 ${r} 0 0Z"/><path d="M${root} ${y} l${l * 0.28} ${high ? 0 : -r * 0.8} l${-l * 0.08} ${r * 1.1}Z M${l * 0.81} ${t ? fin : -r * 0.36}h${l * 0.17}l${-l * 0.05} .6Z"/>${engines.map((a) => nacelle(a.x, motorY)).join('')}`;
  const nose =
    `<path d="M0 ${fin} L.4 0H-.4Z" fill="${ink}"/>` +
    [-1, 1]
      .map(
        (sign) =>
          `<g transform="scale(${sign} 1)"><path fill="${edge}" d="M0 ${y}L${half} ${y - r * 0.56}L${half} ${y - r * 0.46}L0 ${y + r * 0.5}Z M0 ${t ? fin : -r * 0.6} h${half * 0.34}l${-half * 0.34} .52Z"/>${engines.map((a) => `<circle cx="${a.y}" cy="${motorY}" r="${e}" fill="${ink}"/><circle cx="${a.y}" cy="${motorY}" r="${prop ? e * 3.8 : e * 0.66}" fill="${metal}" opacity="${prop ? 0.4 : 1}"/>`).join('')}</g>`,
      )
      .join('') +
    `<circle r="${r}" fill="${ink}"/>`;
  const gap = 4;
  const width = w + gap * 3 + Math.max(l, w);
  const height = Math.max(l, 2 * h + gap) + 2 * gap;
  const center = w + 2 * gap + Math.max(l, w) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" fill="${metal}"><g transform="translate(${half + gap} ${(height - l) / 2}) rotate(90)">${pair(wing + tail + engines.map((a) => nacelle(a.x, a.y)).join(''))}${body}</g><g transform="translate(${center - l / 2} ${height * 0.28 + h * 0.23})">${side}</g><g transform="translate(${center} ${height * 0.72 + h * 0.23})">${nose}</g></svg>\n`.replace(
    /\d+\.\d{4,}/g,
    (v) => String(round(Number(v))),
  );
}
