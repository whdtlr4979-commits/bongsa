import { test, expect } from '@playwright/test';
import { appUrl, blockNetwork } from './helpers';

test('offline OCR works from file://', async ({ page }) => {
  const blocked = await blockNetwork(page);
  await page.goto(appUrl('?selftest=1'));
  await page.waitForFunction(() => (window as any).__SELFTEST, null, { timeout: 120_000 });
  const result = await page.evaluate(() => (window as any).__SELFTEST as string);
  expect(result).toContain('10114');
  expect(result).toContain('봉사활동');
  expect(blocked).toEqual([]);
});
