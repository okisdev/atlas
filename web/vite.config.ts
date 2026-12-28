import { cloudflare } from '@cloudflare/vite-plugin';
import { mokieaInspect } from '@mokiea/inspect/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { directoryModule } from './directory.mjs';

export default defineConfig({ plugins: [react(), directoryModule(), mokieaInspect({ inject: false }), cloudflare()], worker: { format: 'es' } });
