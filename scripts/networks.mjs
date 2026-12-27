import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { countAddresses, mergeRanges, networkFile, parseAddress, parseNetwork, subtractRanges, toNetworks } from '../src/networks.mjs';

const root = fileURLToPath(new URL('../source/networks', import.meta.url));
const cache = fileURLToPath(new URL('../.networks', import.meta.url));
const largestChange = 20n;

const lines = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean);
const googlePrefixes = (text) => JSON.parse(text).prefixes.map(({ ipv4Prefix, ipv6Prefix }) => ipv4Prefix ?? ipv6Prefix);
/** The parts of GitHub's own service. The other keys are machines that run the code of its users. */
const githubParts = ['hooks', 'web', 'shared_ingress', 'api', 'git', 'packages', 'pages'];

/** Where each service publishes its own addresses. `except` lists the ranges it rents to customers. */
export const publishers = {
  aws: {
    urls: ['https://ip-ranges.amazonaws.com/ip-ranges.json'],
    read: (text) => {
      const { prefixes, ipv6_prefixes: prefixes6 } = JSON.parse(text);
      return [...prefixes.map(({ ip_prefix: prefix }) => prefix), ...prefixes6.map(({ ipv6_prefix: prefix }) => prefix)];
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

export function rangesOf(networks, where) {
  return mergeRanges(networks.map((network) => {
    const range = parseNetwork(network);
    if (!range) throw new Error(`${where}: ${network} is not a network`);
    return range;
  }));
}

/** A source that answers with a part of its data, or with far too much, must not replace the last good one. */
export function checkChange(before, after, where) {
  for (const family of [4, 6]) {
    const [old, now] = [before, after].map((ranges) => countAddresses(ranges, family));
    const change = now > old ? now - old : old - now;
    if (change * 100n > old * largestChange) throw new Error(`${where}: IPv${family} went from ${old} to ${now} addresses`);
  }
}

/** The daily tables that say which country uses an address and which network announces it. Both are in the public domain. */
const tables = 'https://api.github.com/repos/sapics/ip-location-db/releases/tags/latest';
const release = 'https://github.com/okisdev/ruleset/releases/download';
const snapshotTables = { country: 'user-country.csv', network: 'origin-asn.csv' };
/** Addresses whose country is beyond doubt, one for each way a wrong table has shown itself. */
const known = { '223.5.5.5': 'CN', '114.114.114.114': 'CN', '203.198.7.66': 'HK', '8.8.8.8': 'US', '168.95.1.1': 'TW' };

const digest = (content) => createHash('sha256').update(content).digest('hex');

/** Reads the first columns of a table as ranges with the value of the third. */
export function readTable(text) {
  const rows = [];
  for (const line of text.split('\n')) {
    if (!line) continue;
    const [start, end, value] = line.split(',', 3);
    const [first, last] = [parseAddress(start), parseAddress(end)];
    if (!first || first.family !== last?.family || first.value > last.value || !value) throw new Error(`Not a range: ${line}`);
    rows.push({ family: first.family, first: first.value, last: last.value, value });
  }
  return rows;
}

/** The name behind each AS number of the network table. */
export function readNames(text) {
  const names = new Map();
  for (const line of text.split('\n')) {
    const [, , asn] = line.split(',', 3);
    if (!asn || names.has(asn)) continue;
    const name = line.split(',').slice(3).join(',');
    names.set(asn, name.startsWith('"') ? name.slice(1, -1).replaceAll('""', '"') : name);
  }
  return names;
}

export function countryRanges(rows, country) {
  return mergeRanges(rows.filter(({ value }) => value === country));
}

export function checkCountries(rows) {
  for (const [address, country] of Object.entries(known)) {
    const { family, value } = parseAddress(address);
    const found = rows.find((row) => row.family === family && row.first <= value && value <= row.last)?.value;
    if (found !== country) throw new Error(`${address} should be in ${country}, not ${found}`);
  }
}

/** The pinned tables, from the cache or the release that holds them. */
export async function openSnapshot() {
  const { release: tag, files } = JSON.parse(readFileSync(join(root, 'snapshot.json'), 'utf8'));
  return Object.fromEntries(await Promise.all(Object.entries(files).map(async ([name, sha256]) => {
    const file = join(cache, `${name}-${sha256}.csv.gz`);
    let content = existsSync(file) ? readFileSync(file) : undefined;
    if (!content || digest(content) !== sha256) {
      content = await download(`${release}/${tag}/${name}.csv.gz`, 'bytes');
      if (digest(content) !== sha256) throw new Error(`${tag}: ${name}.csv.gz does not match its digest`);
      mkdirSync(cache, { recursive: true });
      writeFileSync(file, content);
    }
    return [name, gunzipSync(content).toString('utf8')];
  })));
}

async function refreshSnapshot(accept) {
  const { assets } = JSON.parse(await download(tables));
  const contents = Object.fromEntries(await Promise.all(Object.entries(snapshotTables).map(async ([name, file]) => {
    const asset = assets.find((entry) => entry.name === file);
    if (!asset) throw new Error(`${file} is missing from ${tables}`);
    const content = await download(asset.browser_download_url, 'bytes');
    if (`sha256:${digest(content)}` !== asset.digest) throw new Error(`${file} does not match its digest`);
    return [name, content];
  })));
  const rows = readTable(contents.country.toString('utf8'));
  checkCountries(rows);
  readTable(contents.network.toString('utf8'));

  const ranges = countryRanges(rows, 'CN');
  const file = join(root, 'countries', 'cn.txt');
  if (!accept.includes('cn') && existsSync(file)) checkChange(rangesOf(lines(readFileSync(file, 'utf8')), file), ranges, 'cn');

  mkdirSync(cache, { recursive: true });
  const files = {};
  for (const [name, content] of Object.entries(contents)) {
    const packed = gzipSync(content, { level: 9 });
    files[name] = digest(packed);
    writeFileSync(join(cache, `${name}.csv.gz`), packed);
    writeFileSync(join(cache, `${name}-${files[name]}.csv.gz`), packed);
  }
  writeFileSync(file, networkFile(toNetworks(ranges)));
  const day = new Date().toISOString().slice(0, 10);
  writeFileSync(join(root, 'snapshot.json'), `${JSON.stringify({ release: `networks-${day}`, files }, null, 2)}\n`);
}

async function download(url, as = 'text') {
  const response = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return as === 'bytes' ? Buffer.from(await response.arrayBuffer()) : response.text();
}

async function refreshService(id, { urls, except = [], read }, accept) {
  const [published, rented] = await Promise.all([urls, except].map(async (list) =>
    rangesOf((await Promise.all(list.map(download))).flatMap(read), id)));
  const ranges = subtractRanges(published, rented);
  if (!ranges.length) throw new Error(`${id}: no networks`);
  const file = join(root, 'services', `${id}.txt`);
  if (!accept.includes(id) && existsSync(file)) checkChange(rangesOf(lines(readFileSync(file, 'utf8')), file), ranges, id);
  writeFileSync(file, networkFile(toNetworks(ranges)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const accept = process.argv.slice(2);
  const names = [...Object.keys(publishers), 'cn'];
  if (!accept.every((name) => names.includes(name))) throw new Error(`Pass only names whose new size is right: ${names.join(', ')}`);
  const results = await Promise.allSettled([refreshSnapshot(accept), ...Object.entries(publishers).map(([id, publisher]) => refreshService(id, publisher, accept))]);
  for (const { reason } of results) if (reason) console.error(reason.message);
  if (results.some(({ reason }) => reason)) process.exitCode = 1;
}
