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

import { expect } from '@playwright/test';
import { makeSyntheticRosterXlsx, type FakeStudent } from '../fixtures/make-synthetic';

/** 새 학년도를 만들고 가짜 명렬표를 올린다. */
export async function setupYear(page: Page, roster: FakeStudent[]) {
  await page.goto(appUrl());
  await page.getByLabel('학년도').fill('2026');
  await page.getByRole('button', { name: '시작하기' }).click();
  await page.getByRole('tab', { name: '설정' }).click();
  await page.getByLabel('명렬표 파일').setInputFiles({ name: '명렬표.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: makeSyntheticRosterXlsx(roster) });
  await expect(page.getByText(`학생 ${roster.length}명을 불러왔습니다`)).toBeVisible();
}

/** 확인서 PDF들을 올리고 모두 끝날 때까지 기다린다. */
export async function uploadPdfs(page: Page, files: { name: string; buffer: Buffer }[]) {
  await page.getByRole('tab', { name: '확인서 올리기' }).click();
  await page.getByLabel('확인서 PDF 파일').setInputFiles(files.map((f) => ({ ...f, mimeType: 'application/pdf' })));
  for (const f of files) await expect(page.getByRole('row').filter({ hasText: f.name })).toContainText(/완료|실패/, { timeout: 120_000 });
}
