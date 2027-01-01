import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { download, downloadTo, ifPublished } from '../src/download.ts';

const url = 'https://example.org/table';

test('a stalled or oversized body stops the download', async (t) => {
  let cancelled = 0;
  t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(8));
          },
          cancel() {
            cancelled++;
          },
        }),
      ),
  );
  await assert.rejects(ifPublished(url, 1_000, 7), { kind: 'too_large' });
  await assert.rejects(download(url, 50), { kind: 'timeout' });
  assert.equal(cancelled, 2);
});

test('a wrong digest leaves the previous table as the only file', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'table');
  writeFileSync(file, 'previous');
  t.mock.method(globalThis, 'fetch', async () => new Response('different'));
  await assert.rejects(downloadTo(url, file, '0'.repeat(64)), { kind: 'broken' });
  assert.deepEqual(readdirSync(dir), ['table']);
  assert.equal(readFileSync(file, 'utf8'), 'previous');
});
