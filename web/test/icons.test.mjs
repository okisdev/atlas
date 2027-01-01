import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createBuilder } from 'vite-plus';
import { iconBatches } from '../icons.ts';
import dev from '../src/worker/index.ts';

const root = mkdtempSync(join(tmpdir(), 'atlas-icons-'));
const source = join(root, 'published/icons');
const output = join(root, 'client/latest/icons');
const origin = 'https://atlas.harisfox.com/latest/icons/';
const icons = {
  'a.mono.svg': Buffer.from('<svg>星</svg>\n'),
  'b.png': Buffer.from([137, 80, 78, 71, 0, 255]),
  'c.svg': Buffer.alloc(16384, 1),
  'd.png': Buffer.alloc(16384, 2),
  'e.png': Buffer.alloc(16384, 3),
  'f.png': Buffer.alloc(16384, 4),
  'large.png': Buffer.alloc(16385, 5),
};

let worker;
after(() => rmSync(root, { recursive: true }));
before(async () => {
  mkdirSync(source, { recursive: true });
  mkdirSync(join(root, 'public'));
  symlinkSync(join(root, 'published'), join(root, 'public/latest'), 'dir');
  for (const [name, bytes] of Object.entries(icons)) writeFileSync(join(source, name), bytes);
  writeFileSync(join(root, 'index.html'), '<!doctype html>');
  const builder = await createBuilder({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [iconBatches()],
    environments: {
      client: { build: { outDir: 'client' } },
      atlas: {
        consumer: 'server',
        resolve: { noExternal: true },
        build: {
          ssr: fileURLToPath(new URL('../src/worker/index.ts', import.meta.url)),
          outDir: 'worker',
          copyPublicDir: false,
        },
      },
    },
  });
  await builder.build(builder.environments.atlas);
  await builder.build(builder.environments.client);
  worker = (await import(join(root, 'worker/index.mjs'))).default;
});

async function asset(req) {
  const path = join(output, new URL(req.url).pathname.split('/').at(-1));
  if (!existsSync(path)) return new Response(null, { status: 404 });
  const body = readFileSync(path);
  const headers = { ETag: '"file"', 'Content-Length': String(body.length), 'Referrer-Policy': 'strict-origin' };
  return new Response(req.method === 'HEAD' ? null : body, { headers });
}

const ask = (name, options, fetch = asset) => worker.fetch(new Request(origin + name, options), { ASSETS: { fetch } });

test('only the production client copy trades small icons for bounded batches', async () => {
  assert.deepEqual(readdirSync(output).sort(), ['0.bin', '1.bin', 'large.png']);
  assert.deepEqual(readFileSync(join(output, '0.bin')), Buffer.concat(Object.values(icons).slice(0, 5)));
  assert.deepEqual(readFileSync(join(output, '1.bin')), icons['f.png']);
  assert.deepEqual(readdirSync(source).sort(), Object.keys(icons));
  for (const [name, bytes] of Object.entries(icons)) {
    assert.deepEqual(readFileSync(join(source, name)), bytes);
    for (const method of ['GET', 'HEAD']) {
      const response = await ask(name + '?download=1', { method });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('Content-Length'), String(bytes.length));
      assert.equal(response.headers.get('Referrer-Policy'), 'strict-origin');
      assert.equal(response.headers.get('Cache-Control'), 'public, max-age=86400');
      assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
      assert.equal(response.headers.get('Link'), '</latest/NOTICE.txt>; rel="license"');
      assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
      assert.equal(response.headers.get('Strict-Transport-Security'), 'max-age=31536000');
      const svg = name.endsWith('.svg');
      assert.equal(response.headers.get('Content-Type'), svg ? 'image/svg+xml' : 'image/png');
      assert.equal(
        response.headers.get('Content-Security-Policy'),
        svg ? "default-src 'none'; style-src 'unsafe-inline'" : null,
      );
      if (method === 'GET') assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
      else assert.equal(response.body, null);
    }
  }
});

test('development uses the original asset request and skips batching', async () => {
  const plugin = iconBatches();
  assert.equal(plugin.apply({}, { command: 'serve', mode: 'production' }), false);
  assert.equal(plugin.apply({}, { command: 'build', mode: 'development' }), false);
  const request = new Request(origin + 'a.mono.svg', { method: 'HEAD' });
  const calls = [];
  const ASSETS = {
    async fetch(input) {
      calls.push(input);
      return new Response(null, { headers: { ETag: '"direct"' } });
    },
  };
  const response = await dev.fetch(request, { ASSETS });
  assert.equal(response.headers.get('ETag'), '"direct"');
  assert.deepEqual(calls, [request]);
});

test('a linked output or changed copy fails the build before any icons are removed', () => {
  const plugin = iconBatches();
  plugin.config({ root });
  const write = (dir) => plugin.writeBundle.call({ environment: { name: 'client' } }, { dir: join(root, dir) });
  assert.throws(() => write('public'), /public directory/);
  const copy = join(root, 'changed/latest/icons');
  mkdirSync(copy, { recursive: true });
  for (const [name, bytes] of Object.entries(icons)) writeFileSync(join(copy, name), bytes);
  writeFileSync(join(copy, 'f.png'), 'changed');
  assert.throws(() => write('changed'), /Icon changed during build/);
  for (const name of Object.keys(icons)) {
    assert.ok(existsSync(join(copy, name)));
    assert.deepEqual(readFileSync(join(source, name)), icons[name]);
  }
});

test('revalidates each icon independently without forwarding client headers to its batch', async () => {
  const etag = (await ask('%61.mono.svg')).headers.get('ETag');
  assert.ok(etag && etag !== '"file"');
  const calls = [];
  for (const method of ['GET', 'HEAD']) {
    const response = await ask(
      'a.mono.svg?x=1',
      { method, headers: { 'If-None-Match': 'W/' + etag, Range: 'bytes=0-3' } },
      (req) => {
        calls.push(req);
        return asset(req);
      },
    );
    assert.equal(response.status, 304);
    assert.equal(response.headers.get('ETag'), etag);
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=86400');
    assert.equal(response.body, null);
  }
  assert.equal(calls.length, 2);
  for (const req of calls) {
    assert.equal(req.url, origin + '0.bin');
    assert.equal(req.method, 'GET');
    assert.equal(req.headers.has('Range'), false);
    assert.equal(req.headers.has('If-None-Match'), false);
  }
  const neighbor = await ask('b.png', { headers: { 'If-None-Match': etag } });
  assert.equal(neighbor.status, 200);
  assert.notEqual(neighbor.headers.get('ETag'), etag);
});

test('missing names and internal batches stay private and uncached', async () => {
  for (const name of ['missing.png', 'constructor', '0.bin', '0%2Ebin', 'nested%2Fa.mono.svg']) {
    for (const method of ['GET', 'HEAD']) {
      const response = await ask(name, { method });
      assert.equal(response.status, 404);
      assert.equal(response.headers.get('Cache-Control'), null);
      assert.equal(await response.text(), method === 'HEAD' ? '' : 'Not found');
    }
  }
  assert.equal((await ask('b.png', { method: 'POST' })).status, 405);
});

test('an unavailable, partial, corrupt or oversized batch cannot supply an icon or poison the next request', async () => {
  for (const fetch of [
    async () => {
      throw new Error('offline');
    },
    async () => new Response(null, { status: 404 }),
    async () => new Response(null, { status: 500 }),
    async () => new Response(icons['a.mono.svg'], { status: 206 }),
    async () => new Response(icons['a.mono.svg'].subarray(1)),
    async () => new Response(Buffer.alloc(icons['a.mono.svg'].length)),
    async () => new Response(Buffer.concat([icons['a.mono.svg'], Buffer.alloc(65536)])),
  ]) {
    const response = await ask('a.mono.svg', {}, fetch);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(response.body, null);
  }
  assert.equal((await ask('a.mono.svg')).status, 200);
});

test('a stuck batch read times out and cancels the asset request', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  let signal;
  const pending = ask('b.png', { method: 'HEAD' }, (req) => {
    signal = req.signal;
    return new Promise(() => {});
  });
  now = 5000;
  t.mock.timers.tick(now);
  const response = await pending;
  assert.equal(response.status, 503);
  assert.equal(response.body, null);
  assert.equal(signal.aborted, true);
});
