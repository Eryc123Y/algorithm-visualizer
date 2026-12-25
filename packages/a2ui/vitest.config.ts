import { defineConfig } from 'vitest/config';

const conditions = [
  '@algomotion/source',
  'import',
  'module',
  'node',
  'default',
];

const testTimeout =
  5000 * Math.max(1, Number(process.env['FUZZ_RUNS'] ?? 60) / 60);

export default defineConfig({
  resolve: { conditions },
  ssr: { resolve: { conditions } },
  test: {
    name: 'a2ui',
    testTimeout,
    environment: 'node',
    include: ['tests/**/*.spec.ts'],
  },
});
