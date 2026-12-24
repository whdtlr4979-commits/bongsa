import { test, expect } from '@playwright/test';
import { setupYear, uploadPdfs, manualCert, blockNetwork } from './helpers';
import { fakeStudents, makeSyntheticPdf } from '../fixtures/make-synthetic';

test('확인서 목록에 파일 이름이 보이고, 날짜순·파일 이름순으로 나열한다', async ({ page, browser }) => {
  const blocked = await blockNetwork(page);
  const roster = fakeStudents(1, 3, 5, 2);
  await setupYear(page, roster);
  await uploadPdfs(page, [
    { name: '3반 확인서 10.pdf', buffer: await makeSyntheticPdf(browser, 2, roster) },
    { name: '3반 확인서 2.pdf', buffer: await makeSyntheticPdf(browser, 2, roster.slice(0, 3)) },
  ]);
  await manualCert(page, { content: '환경 정화', date: '2026-04-01', rows: [['10301', 2]], done: true });

  const table = page.getByRole('table', { name: '확인서 목록' });
  await expect(table.getByRole('columnheader', { name: '파일' })).toBeVisible();
  const files = () => table.locator('tbody tr td.file').allTextContents();
  const sort = page.getByLabel('정렬');
  await expect(sort).toHaveValue('date');
  // 날짜순: 4월 직접 입력이 먼저, 5월 두 장은 올린 차례대로
  expect(await files()).toEqual(['직접 입력', '3반 확인서 10.pdf', '3반 확인서 2.pdf']);

  await sort.selectOption({ label: '파일 이름순' });
  await expect.poll(files).toEqual(['3반 확인서 2.pdf', '3반 확인서 10.pdf', '직접 입력']);
  await sort.selectOption({ label: '날짜순' });
  await expect.poll(files).toEqual(['직접 입력', '3반 확인서 10.pdf', '3반 확인서 2.pdf']);
  expect(blocked).toEqual([]);
});
