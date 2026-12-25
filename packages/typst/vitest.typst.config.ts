import { defineConfig } from 'vitest/config';

// The Typst tests need the `typst` command, so they run apart from
// `npm run check`: `npm run test:typst`.
const conditions = [
  '@algomotion/source',
  'import',
  'module',
  'node',
  'default',
];

export default defineConfig({
  resolve: { conditions },
  ssr: { resolve: { conditions } },
  test: {
    name: 'typst-cli',
    environment: 'node',
    include: ['tests/typst/**/*.spec.ts'],
    // 170 five-language modules evaluated in one Typst wasmi pass (ADR 0048).
    hookTimeout: 600_000,
    testTimeout: 600_000,
  },
});
