import { bindings, defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'atlas',
    compatibilityDate: '2026-11-26',
    entrypoint: './src/index.ts',
    /* Installed profiles, apps and CardDAV accounts keep the address they were set up with. */
    domains: ['atlas.harisfox.com', 'ruleset.harisfox.com'],
    workersDev: false,
    assets: { runWorkerFirst: ['/*', '!/ground/*'] },
    env: {
      ASSETS: bindings.assets(),
    },
  },
});
