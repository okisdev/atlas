import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSource } from '../src/load.mjs';

const root = fileURLToPath(new URL('../source', import.meta.url));
const bulletin = /T-SP-OB\.(\d+)-/;
const headers = { 'user-agent': 'Mozilla/5.0' };
const shareWorthListing = 1;

/** The changes to the ITU list of mobile network codes that the text of one Operational Bulletin announces. */
export function networkCodeChanges(text) {
  const start = text.search(/Annex to ITU Operational Bulletin No\. 1280/);
  if (start < 0) return [];
  const end = text.slice(start).search(/\n[_ ]*_{8,}|\n\s*MCC:/);
  const changes = [];
  let action;
  let territory;
  for (const line of text.slice(start, end < 0 ? undefined : start + end).split('\n')) {
    const heading = /^\s*(\S.*?)?\s*\b(ADD|SUP|LIR)\s*$/.exec(line);
    if (heading) {
      action = heading[2];
      territory = heading[1] ?? territory;
      continue;
    }
    const entry = /^\s*(\d{3})[ -](\d{2,3})(?:\s+(\S.*?))?\s*$/.exec(line);
    if (entry && action) changes.push({ action, territory, plmn: entry[1] + entry[2], name: entry[3] ?? '' });
  }
  return changes;
}

async function fetchBulletin(number, years) {
  for (const year of years) {
    const url = `https://www.itu.int/dms_pub/itu-t/opb/sp/T-SP-OB.${number}-${year}-OAS-PDF-E.pdf`;
    const response = await fetch(url, { headers });
    if (response.status === 404) continue;
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    return { url, pdf: Buffer.from(await response.arrayBuffer()) };
  }
}

async function review(since) {
  const { carriers } = loadSource(root).brands;
  const unlisted = JSON.parse(readFileSync(join(root, 'unlisted.json'), 'utf8'));
  const byCode = new Map(carriers.flatMap(({ id, plmns }) => plmns.map((plmn) => [plmn, id])));
  const byNetwork = new Set(carriers.flatMap(({ asns }) => asns));

  const year = new Date().getFullYear();
  const codes = [];
  let latest = since;
  for (;;) {
    const found = await fetchBulletin(latest + 1, [year, year - 1]);
    if (!found) break;
    latest += 1;
    const text = execFileSync('pdftotext', ['-layout', '-', '-'], { input: found.pdf, encoding: 'utf8', maxBuffer: 1 << 26 });
    for (const change of networkCodeChanges(text)) codes.push({ ...change, carrier: byCode.get(change.plmn) ?? null, source: found.url });
  }

  const response = await fetch('https://stats.labs.apnic.net/cgi-bin/aspop?f=j', { headers });
  if (!response.ok) throw new Error(`APNIC: HTTP ${response.status}`);
  const networks = (await response.json()).Data
    .filter((network) => network['Percent of CC Pop'] >= shareWorthListing && network.Users >= 2000)
    .filter(({ AS }) => !byNetwork.has(AS) && !Object.hasOwn(unlisted.asns, AS))
    .map((network) => ({ region: network.CC.toLowerCase(), asn: network.AS, name: network.Description, share: network['Percent of CC Pop'] }));
  return { since, latest, codes, networks };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , flag, value] = process.argv;
  const { carriers } = loadSource(root).brands;
  const read = carriers.flatMap(({ sources }) => sources.map((source) => Number(bulletin.exec(source)?.[1] ?? 0)));
  const since = flag === '--since' ? Number(value) : Math.max(...read);
  if (!Number.isInteger(since) || since < 1280) throw new Error('Pass the last bulletin already read, for example --since 1354');
  console.log(JSON.stringify(await review(since), null, 2));
}
