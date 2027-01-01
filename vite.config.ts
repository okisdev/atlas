import foundation from '@okisdev/foundation/oxlint.json' with { type: 'json' };
import { defineConfig, type UserConfig } from 'vite-plus';

const rules = foundation.rules as NonNullable<NonNullable<UserConfig['lint']>['rules']>;

export default defineConfig({
  fmt: {
    singleQuote: true,
    printWidth: 120,
    sortPackageJson: false,
    /* Scripts write the data, and its rules hold one entry on each line. */
    ignorePatterns: ['data/**', 'web/public/**', 'web/src/page/places.json', '**/*.css', '**/*.md', 'pnpm-lock.yaml'],
  },
  lint: {
    overrides: [
      {
        files: [
          'pipeline/src/download.ts',
          'pipeline/src/refresh/*.ts',
          'pipeline/src/networks/snapshot.ts',
          'web/src/**/*.ts',
          'web/ground.mjs',
        ],
        rules: {
          'no-restricted-globals': rules['no-restricted-globals'],
          'no-restricted-imports': rules['no-restricted-imports'],
        },
      },
    ],
    plugins: ['typescript', 'react', 'import', 'unicorn', 'oxc'],
    jsPlugins: [{ name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' }],
    categories: { correctness: 'error' },
    options: { typeAware: true, typeCheck: true },
    rules: {
      'vite-plus/prefer-vite-plus-imports': 'error',
      'typescript/no-unused-vars': ['error', { ignoreRestSiblings: true }],
      'typescript/no-floating-promises': [
        'error',
        { allowForKnownSafeCalls: [{ from: 'package', package: 'node', name: ['test', 'before', 'after'] }] },
      ],
      /* Effects read files, and a ref holds the newest handlers for listeners that are added once. */
      'react/set-state-in-effect': 'off',
      'react/refs': 'off',
    },
  },
});
