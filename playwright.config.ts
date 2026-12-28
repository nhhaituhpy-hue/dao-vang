import { defineConfig } from '@playwright/test';
import { browserOptions } from './scripts/browser-budget.ts';

// End-to-end checks use the production-optimized QA bundle, never the public release files.
export default defineConfig({
  testDir: './tests/e2e',
  // Keep separate from scripts/snap.mjs, which writes to test-results/snap.
  outputDir: 'test-results/e2e',
  timeout: 150_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  globalSetup: './scripts/e2e-setup.ts',
  workers: 1,
  maxFailures: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
    channel: 'chrome',
    launchOptions: browserOptions,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
