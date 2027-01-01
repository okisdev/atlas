export const edition = '20270101';
export const firstZoom = 6;
export const lastZoom = 15;

export const regions: Record<string, [number, number, number, number]> = {
  sg: [103.59, 1.19, 104.06, 1.47],
  shanghai: [120.8, 30.62, 122.15, 31.89],
  'hong-kong': [113.8, 22.13, 114.49, 22.59],
  tokyo: [139.42, 35.44, 140.49, 35.91],
  taipei: [121.12, 24.65, 122.05, 25.34],
  'new-york': [-74.315, 40.43, -73.645, 40.97],
};

const yOf = (latitude: number) => (1 - Math.asinh(Math.tan((latitude * Math.PI) / 180)) / Math.PI) / 2;
const bounds = Object.entries(regions).map(([name, [w, s, e, n]]) => ({
  name,
  west: w / 360 + 0.5,
  east: e / 360 + 0.5,
  north: yOf(n),
  south: yOf(s),
}));

export function tileAt(path: string) {
  const found = /^\/tiles\/(\d{8})\/([1-9]\d?)\/(0|[1-9]\d{0,4})\/(0|[1-9]\d{0,4})\.mvt$/.exec(path);
  if (!found || found[1] !== edition) return;
  const [z, x, y] = found.slice(2).map(Number);
  if (z < firstZoom || z > lastZoom) return;
  const count = 2 ** z;
  const sheet = bounds.find(
    (b) => x < b.east * count && x + 1 > b.west * count && y < b.south * count && y + 1 > b.north * count,
  );
  if (sheet) return { key: `${edition}/${sheet.name}.pmtiles`, z, x, y };
}

export interface Tile {
  z: number;
  x: number;
  y: number;
}

export function tilePath({ z, x, y }: Tile) {
  return `/tiles/${edition}/${z}/${x}/${y}.mvt`;
}

export function destinationTiles([lng, lat]: number[], zoom: number, width: number, height: number) {
  const z = Math.min(lastZoom, Math.floor(zoom));
  if (z < firstZoom) return [];
  const count = 2 ** z;
  const cx = (lng / 360 + 0.5) * count;
  const cy = yOf(lat) * count;
  const size = 512 * 2 ** (zoom - z);
  const targets: Tile[] = [];
  for (let x = Math.floor(cx - width / (2 * size)); x < cx + width / (2 * size); x++)
    for (let y = Math.floor(cy - height / (2 * size)); y < cy + height / (2 * size); y++) targets.push({ z, x, y });
  const distance = ({ x, y }: Tile) => (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2;
  return targets
    .sort((a, b) => distance(a) - distance(b))
    .map(({ x, y }) => ({ z, x: ((x % count) + count) % count, y }))
    .map(tilePath)
    .filter((path) => tileAt(path))
    .slice(0, 4);
}
