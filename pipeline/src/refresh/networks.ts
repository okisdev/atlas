import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { download } from '../download.ts';
import {
  countAddresses,
  mergeRanges,
  networkFile,
  parseAddress,
  type Range,
  rangesOf,
  subtractRanges,
  toNetworks,
} from '../networks/ranges.ts';
import { cacheFile, digest, readTable, type Row, type Snapshot } from '../networks/snapshot.ts';
import { cache, data } from '../paths.ts';

interface Publisher {
  urls: string[];
  except?: string[];
  read: (text: string) => string[];
}

const root = join(data, 'generated/networks');
const largestChange = 20n;

const lines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
const googlePrefixes = (text: string): string[] =>
  JSON.parse(text).prefixes.map(({ ipv4Prefix, ipv6Prefix }: Record<string, string>) => ipv4Prefix ?? ipv6Prefix);
/** The parts of GitHub's own service. The other keys are machines that run the code of its users. */
const githubParts = ['hooks', 'web', 'shared_ingress', 'api', 'git', 'packages', 'pages'];

/** Where each service publishes its own addresses. `except` lists the ranges it rents to customers. */
export const publishers: Record<string, Publisher> = {
  aws: {
    urls: ['https://ip-ranges.amazonaws.com/ip-ranges.json'],
    read: (text) => {
      const { prefixes, ipv6_prefixes: prefixes6 } = JSON.parse(text);
      return [
        ...prefixes.map(({ ip_prefix: prefix }: Record<string, string>) => prefix),
        ...prefixes6.map(({ ipv6_prefix: prefix }: Record<string, string>) => prefix),
      ];
    },
  },
  cloudflare: { urls: ['https://www.cloudflare.com/ips-v4', 'https://www.cloudflare.com/ips-v6'], read: lines },
  fastly: {
    urls: ['https://api.fastly.com/public-ip-list'],
    read: (text) => {
      const { addresses, ipv6_addresses: addresses6 } = JSON.parse(text);
      return [...addresses, ...addresses6];
    },
  },
  github: {
    urls: ['https://api.github.com/meta'],
    read: (text) => {
      const meta = JSON.parse(text);
      return githubParts.flatMap((part) => meta[part]);
    },
  },
  google: {
    urls: ['https://www.gstatic.com/ipranges/goog.json'],
    except: ['https://www.gstatic.com/ipranges/cloud.json'],
    read: googlePrefixes,
  },
  telegram: { urls: ['https://core.telegram.org/resources/cidr.txt'], read: lines },
};

/** A source that answers with a part of its data, or with far too much, must not replace the last good one. */
export function checkChange(before: Range[], after: Range[], where: string) {
  for (const family of [4, 6] as const) {
    const [old, now] = [before, after].map((ranges) => countAddresses(ranges, family));
    const change = now > old ? now - old : old - now;
    if (change * 100n > old * largestChange)
      throw new Error(`${where}: IPv${family} went from ${old} to ${now} addresses`);
  }
}

/** The daily tables that say which country uses an address and which network announces it. Both are in the public domain. */
const tables = 'https://api.github.com/repos/sapics/ip-location-db/releases/tags/latest';
const snapshotTables = { country: 'user-country.csv', network: 'origin-asn.csv' };
/** Addresses whose country is beyond doubt, one for each way a wrong table has shown itself. */
export const known: Record<string, string> = {
  '223.5.5.5': 'CN',
  '114.114.114.114': 'CN',
  '203.198.7.66': 'HK',
  '8.8.8.8': 'US',
  '168.95.1.1': 'TW',
};

export function countryRanges(rows: Row[], country: string) {
  return mergeRanges(rows.filter(({ value }) => value === country));
}

export function checkCountries(rows: Row[]) {
  for (const [address, country] of Object.entries(known)) {
    const { family, value } = parseAddress(address)!;
    const found = rows.find((row) => row.family === family && row.first <= value && value <= row.last)?.value;
    if (found !== country) throw new Error(`${address} should be in ${country}, not ${found}`);
  }
}

async function refreshSnapshot(accept: string[]) {
  const { assets }: { assets: { name: string; browser_download_url: string; digest: string }[] } = JSON.parse(
    String(await download(tables)),
  );
  const contents = Object.fromEntries(
    await Promise.all(
      Object.entries(snapshotTables).map(async ([name, file]) => {
        const asset = assets.find((entry) => entry.name === file);
        if (!asset) throw new Error(`${file} is missing from ${tables}`);
        const content = await download(asset.browser_download_url);
        if (`sha256:${digest(content)}` !== asset.digest) throw new Error(`${file} does not match its digest`);
        return [name, content];
      }),
    ),
  ) as Record<keyof Snapshot['files'], Buffer>;
  const rows = readTable(contents.country.toString('utf8'));
  checkCountries(rows);
  readTable(contents.network.toString('utf8'));

  const ranges = countryRanges(rows, 'CN');
  const file = join(root, 'countries', 'cn.txt');
  if (!accept.includes('cn') && existsSync(file))
    checkChange(rangesOf(lines(readFileSync(file, 'utf8')), file), ranges, 'cn');

  mkdirSync(cache, { recursive: true });
  const files = {} as Snapshot['files'];
  for (const name of ['country', 'network'] as const) {
    const packed = gzipSync(contents[name], { level: 9 });
    files[name] = digest(packed);
    writeFileSync(join(cache, `${name}.csv.gz`), packed);
    writeFileSync(cacheFile(name, files[name]), packed);
  }
  writeFileSync(file, networkFile(toNetworks(ranges)));
  const day = new Date().toISOString().slice(0, 10);
  writeFileSync(join(root, 'snapshot.json'), `${JSON.stringify({ release: `networks-${day}`, files }, null, 2)}\n`);
}

async function refreshService(id: string, { urls, except = [], read }: Publisher, accept: string[]) {
  const [published, rented] = await Promise.all(
    [urls, except].map(async (list) =>
      rangesOf((await Promise.all(list.map(async (url) => String(await download(url))))).flatMap(read), id),
    ),
  );
  const ranges = subtractRanges(published, rented);
  if (!ranges.length) throw new Error(`${id}: no networks`);
  const file = join(root, 'services', `${id}.txt`);
  if (!accept.includes(id) && existsSync(file))
    checkChange(rangesOf(lines(readFileSync(file, 'utf8')), file), ranges, id);
  writeFileSync(file, networkFile(toNetworks(ranges)));
}

if (import.meta.main) {
  const accept = process.argv.slice(2);
  const names = [...Object.keys(publishers), 'cn'];
  if (!accept.every((name) => names.includes(name)))
    throw new Error(`Pass only names whose new size is right: ${names.join(', ')}`);
  const results = await Promise.allSettled([
    refreshSnapshot(accept),
    ...Object.entries(publishers).map(([id, publisher]) => refreshService(id, publisher, accept)),
  ]);
  for (const result of results) {
    if (result.status === 'fulfilled') continue;
    console.error(result.reason.message);
    process.exitCode = 1;
  }
}
