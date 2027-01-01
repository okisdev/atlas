import { fileURLToPath } from 'node:url';
import { cloudflare } from '@cloudflare/vite-plugin';
import { mokieaInspect } from '@mokiea/inspect/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite-plus';
import { iconBatches } from './icons.ts';

export default defineConfig({
  plugins: [react(), mokieaInspect({ inject: false }), cloudflare(), iconBatches()],
  resolve: { alias: { 'virtual:directory': fileURLToPath(new URL('../dist/page.json', import.meta.url)) } },
  json: { namedExports: false, stringify: true },
  worker: { format: 'es' },
});
