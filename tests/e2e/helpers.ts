import { Page } from '@playwright/test';
import path from 'node:path';

export const DIST = path.resolve(process.cwd(), 'dist');
export const appUrl = (query = '') => `file://${DIST}/index.html${query}`;

/** file: 이외의 모든 요청을 막고 그 목록을 돌려준다. */
export async function blockNetwork(page: Page): Promise<string[]> {
  const blocked: string[] = [];
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith('file:') || url.startsWith('blob:') || url.startsWith('data:')) return route.continue();
    blocked.push(url);
    return route.abort();
  });
  return blocked;
}
