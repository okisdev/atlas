import { bindings, defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'atlas',
    compatibilityDate: '2026-11-26',
    entrypoint: './src/index.ts',
    domains: ['atlas.harisfox.com'],
    workersDev: false,
    assets: { runWorkerFirst: ['/*', '!/ground/*'] },
    env: {
      ASSETS: bindings.assets(),
    },
  },
});
