import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { countAddresses, mergeRanges, networkFile, parseNetwork, subtractRanges, toNetworks } from '../src/networks.mjs';

const root = fileURLToPath(new URL('../source/networks', import.meta.url));
const smallestShare = 80n;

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

/** A source that answers with a part of its data must not replace the whole. */
export function checkShrink(before, after, where) {
  for (const family of [4, 6]) {
    const [old, now] = [before, after].map((ranges) => countAddresses(ranges, family));
    if (now * 100n < old * smallestShare) throw new Error(`${where}: IPv${family} fell from ${old} to ${now} addresses`);
  }
}

async function download(url) {
  const response = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.text();
}

async function refreshService(id, { urls, except = [], read }, accept) {
  const [published, rented] = await Promise.all([urls, except].map(async (list) =>
    rangesOf((await Promise.all(list.map(download))).flatMap(read), id)));
  const ranges = subtractRanges(published, rented);
  if (!ranges.length) throw new Error(`${id}: no networks`);
  const file = join(root, 'services', `${id}.txt`);
  if (!accept.includes(id) && existsSync(file)) checkShrink(rangesOf(lines(readFileSync(file, 'utf8')), file), ranges, id);
  writeFileSync(file, networkFile(toNetworks(ranges)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const accept = process.argv.slice(2).filter((id) => Object.hasOwn(publishers, id));
  if (accept.length !== process.argv.length - 2) throw new Error(`Pass only names whose smaller size is right: ${Object.keys(publishers).join(', ')}`);
  const results = await Promise.allSettled(Object.entries(publishers).map(([id, publisher]) => refreshService(id, publisher, accept)));
  for (const { reason } of results) if (reason) console.error(reason.message);
  if (results.some(({ reason }) => reason)) process.exitCode = 1;
}
