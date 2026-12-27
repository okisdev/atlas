import { cpSync, createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Converter } from 'opencc-js/cn2t';
import trades from './trades.json' with { type: 'json' };
import { partsOf, regionsOf } from './regions.mjs';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const tables = fileURLToPath(new URL('../.networks/latest/', import.meta.url));
const mime = { '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.vcf': 'text/vcard; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };

const convert = Converter({ from: 'cn', to: 'hk' });
/** Hong Kong orders the word for a carrier the other way round. */
const traditional = (text) => convert(text).replaceAll('運營商', '營運商');
const namesIn = (tag) => new Intl.DisplayNames(tag, { type: 'region' });
const [names, namesHant] = [namesIn('zh-Hans'), namesIn('zh-Hant-HK')];

/** The catalog describes brands in Simplified Chinese. The page names the place on its own, so the English leaves it out. */
function describe(about) {
  const { place, trade } = partsOf(about);
  const code = place?.toUpperCase();
  const zhHant = code && about.startsWith(`${names.of(code)}的`) ? `${namesHant.of(code)}的${traditional(trade)}` : traditional(about);
  return { name: trades[trade], zh: about, zhHant };
}

const json = (path) => JSON.parse(readFileSync(join(dist, path), 'utf8'));

function directory() {
  const { types, brands } = json('catalog/brands.json');
  const { carriers } = json('catalog/carriers.json');
  const { books } = json('contacts/cards.json');
  const carried = new Map();
  for (const { id, region } of carriers) if (region) carried.set(id, [...(carried.get(id) ?? []), region]);
  return {
    types: Object.fromEntries(types.map(({ id, name, zh, zhHant }) => [id, { name, zh, zhHant }])),
    brands: brands.map((brand) => {
      const { id, name, zh, zhHant, aliases, domains, type, about, icon, phones } = brand;
      return {
        id, name, zh, zhHant, aliases, domains, type, icon,
        about: about && describe(about),
        regions: regionsOf(brand, carried.get(id) ?? []),
        phones: phones?.map(({ region, number }) => ({ region, number })),
      };
    }),
    carriers: carriers.map(({ id, region, plmns, asns }) => ({ id, region, plmns, asns })),
    books: Object.fromEntries(Object.entries(books).map(([book, { ids }]) => [book, ids.length])),
  };
}

const parsed = (value) => `export default JSON.parse(${JSON.stringify(JSON.stringify(value))})`;
const modules = { 'virtual:directory': () => parsed(directory()) };

/** The published files as modules for the page and under `/latest/`, both while developing and in the build. */
export function data() {
  let output;
  return {
    name: 'ruleset-data',
    configResolved({ root, build }) {
      output = resolve(root, build.outDir, 'latest');
    },
    resolveId: (id) => (Object.hasOwn(modules, id) ? `\0${id}` : undefined),
    load: (id) => (id.startsWith('\0') && Object.hasOwn(modules, id.slice(1)) ? modules[id.slice(1)]() : undefined),
    writeBundle() {
      cpSync(dist, output, { recursive: true });
      cpSync(tables, join(output, 'networks'), { recursive: true });
    },
    configureServer(server) {
      server.middlewares.use('/latest/', (request, response, next) => {
        const path = normalize(decodeURIComponent(new URL(request.url, 'http://localhost').pathname));
        const file = [join(dist, path), join(tables, path.replace(/^\/networks\//, ''))].find((file) => existsSync(file) && statSync(file).isFile());
        if (path.includes('..') || !file) return next();
        response.setHeader('Content-Type', mime[extname(file)] ?? 'application/octet-stream');
        createReadStream(file).pipe(response);
      });
    },
  };
}
