import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: { __QA__: true, __APP_VERSION__: JSON.stringify('test') },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    globalSetup: ['./scripts/browser-budget.ts'],
    fileParallelism: false,
    maxWorkers: 1,
    maxConcurrency: 1,
    bail: 1,
    reporters: ['default'],
  },
});
