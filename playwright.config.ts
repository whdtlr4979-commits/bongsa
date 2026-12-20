import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 180_000,
  workers: 2,
  use: { trace: 'off', viewport: { width: 1400, height: 900 } },
});
