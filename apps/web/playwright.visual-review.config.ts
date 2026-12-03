import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  testMatch: 'product-experience.spec.ts',
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  use: { baseURL: 'https://127.0.0.1:35445' },
  reporter: 'list',
  outputDir: '../../.data/visual-production/journey-results',
});
