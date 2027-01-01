import { hash } from 'node:crypto';
import { readFileSync, readdirSync, realpathSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite-plus';
import { BATCH_BYTES, type IconIndex } from './src/worker/icons.ts';

function indexIcons(source: string) {
  const index: IconIndex = {};
  const batches: string[][] = [];
  let offset = 0;
  for (const name of readdirSync(source).sort()) {
    if (!/\.(svg|png)$/.test(name)) continue;
    const bytes = readFileSync(join(source, name));
    if (bytes.length > 16 * 1024) continue;
    if (!batches.length || offset + bytes.length > BATCH_BYTES) {
      batches.push([]);
      offset = 0;
    }
    const batch = batches.length - 1;
    batches[batch].push(name);
    index[name] = [batch, offset, bytes.length, hash('sha256', bytes, 'base64')];
    offset += bytes.length;
  }
  return { source, index, batches };
}

export function iconBatches(): Plugin {
  let icons: ReturnType<typeof indexIcons>;
  return {
    name: 'atlas-icons',
    apply: (_, { command, mode }) => command === 'build' && mode === 'production',
    config({ root = process.cwd() }) {
      icons = indexIcons(realpathSync(resolve(root, 'public/latest/icons')));
    },
    configEnvironment(name) {
      if (name !== 'client') return { define: { 'import.meta.iconIndex': JSON.stringify(icons.index) } };
    },
    writeBundle({ dir }) {
      if (this.environment.name !== 'client' || !dir) return;
      const { source, index, batches } = icons;
      const output = realpathSync(join(dir, 'latest/icons'));
      if (output === source) throw new Error('Cannot batch icons in the public directory');
      for (const [id, names] of batches.entries()) {
        const contents = names.map((name) => {
          const bytes = readFileSync(join(output, name));
          if (hash('sha256', bytes, 'base64') !== index[name][3]) throw new Error(`Icon changed during build: ${name}`);
          return bytes;
        });
        writeFileSync(join(output, id + '.bin'), Buffer.concat(contents), { flag: 'wx' });
      }
      for (const name of Object.keys(index)) unlinkSync(join(output, name));
    },
  };
}
