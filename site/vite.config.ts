import { mokieaInspect } from '@mokiea/inspect/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { data } from './data.mjs';

export default defineConfig({ plugins: [react(), data(), mokieaInspect({ inject: false })], worker: { format: 'es' }, build: { outDir: '../out', emptyOutDir: true } });
