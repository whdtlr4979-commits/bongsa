import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { setupYear, manualCert, uploadPdfs, blockNetwork, appUrl } from './helpers';
import { fakeStudents, makeSyntheticPdf } from '../fixtures/make-synthetic';
import * as XLSX from 'xlsx';

test('엑셀 내보내기, 백업 저장 → 기록 삭제 → 백업 불러오기', async ({ page, browser }) => {
  const blocked = await blockNetwork(page);
  const roster = fakeStudents(1, 3, 6, 2);
  await setupYear(page, roster);
  await uploadPdfs(page, [{ name: 'scan.pdf', buffer: await makeSyntheticPdf(browser, 2, roster.slice(0, 3)) }]);
  await manualCert(page, { content: '환경 정화', date: '2026-04-01', rows: [['10301', 2]], done: true });
  await expect(page.getByRole('button', { name: '백업 필요' })).toBeVisible();

  // 엑셀: 화면의 필터를 따른다
  await page.getByRole('tab', { name: '학생별 보기' }).click();
  await page.getByLabel('이름이나 학번 검색').fill('10301');
  const xl = page.waitForEvent('download');
  await page.getByRole('button', { name: '엑셀로 내보내기' }).click();
  const xd = await xl;
  expect(xd.suggestedFilename()).toMatch(/^봉사활동_2026학년도_\d{8}\.xlsx$/);
  const wb = XLSX.read(fs.readFileSync(await xd.path()));
  expect(XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets['학생별 합계'], { header: 1 }).slice(1)).toEqual([['10301', roster[0].name, 1, 2, 2, 0]]);

  // 백업 저장
  const backupBtn = page.getByRole('button', { name: '백업 필요' });
  await backupBtn.click();
  await expect(page.getByRole('heading', { name: '백업' })).toBeVisible();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: '백업 저장' }).click();
  const d = await dl;
  expect(d.suggestedFilename()).toMatch(/^봉사활동_백업_2026학년도_\d{8}\.json$/);
  const backupPath = await d.path();
  await expect(backupBtn).toHaveCount(0);

  // 이 컴퓨터의 기록을 모두 지움
  await page.evaluate(() => { localStorage.clear(); indexedDB.deleteDatabase('volunteer-hours'); });
  await page.goto(appUrl());
  await expect(page.getByRole('button', { name: '시작하기' })).toBeVisible();

  // 다른 파일은 거부
  await page.getByLabel('백업 파일').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
  await expect(page.getByText('백업 파일이 아닙니다')).toBeVisible();

  // 백업 불러오기
  await page.getByLabel('백업 파일').setInputFiles(backupPath);
  await expect(page.getByRole('table', { name: '학생별 봉사시간' })).toBeVisible();
  await expect(page.getByRole('table', { name: '학생별 봉사시간' }).getByRole('row').filter({ hasText: '10301' })).toContainText('2');
  await page.getByRole('tab', { name: '확인서 목록' }).click();
  await page.getByRole('row').filter({ hasText: '검토 중' }).getByRole('button', { name: '열기' }).click();
  const img = page.getByRole('img', { name: '원본 1쪽' });
  await expect(img).toBeVisible();
  expect(await img.evaluate((e: HTMLImageElement) => e.naturalWidth)).toBeGreaterThan(100);
  await expect(page.getByRole('button', { name: '백업 필요' })).toHaveCount(0);
  expect(blocked).toEqual([]);
});
