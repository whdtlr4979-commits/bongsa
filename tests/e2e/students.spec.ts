import { test, expect } from '@playwright/test';
import { setupYear, manualCert, blockNetwork } from './helpers';
import { fakeStudents } from '../fixtures/make-synthetic';

test('학생별 합계·상세·검토 중 배너·정렬', async ({ page }) => {
  const blocked = await blockNetwork(page);
  const roster = fakeStudents(1, 3, 12, 2);
  await setupYear(page, roster);
  await manualCert(page, { content: '환경 정화', date: '2026-04-01', rows: [['10301', 2], ['10303', 1]], done: true });
  await manualCert(page, { content: '캠페인', date: '2026-05-01', category: '정규교육과정 외', rows: [['10301', 4]], done: true });
  await manualCert(page, { content: '아직 검토 중', date: '2026-06-01', rows: [['10301', 10]], done: false });
  await manualCert(page, { content: '도서관 정리', date: '2026-06-02', rows: [['10302', 3]], done: true });

  await page.getByRole('tab', { name: '학생별 보기' }).click();
  await expect(page.getByText('검토 중인 확인서 1건')).toBeVisible();
  const table = page.getByRole('table', { name: '학생별 봉사시간' });
  const row = (id: string) => table.getByRole('row').filter({ hasText: id });
  await expect(row('10301')).toContainText('6');
  await expect(row('10302')).toContainText('3');
  await expect(table.locator('tbody tr')).toHaveCount(12); // 활동 없는 학생도 보인다

  await page.getByLabel('정렬').selectOption('hours-desc');
  await expect(table.locator('tbody tr').first()).toContainText('10301');

  await page.getByLabel('이름이나 학번 검색').fill('10302');
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await page.getByLabel('이름이나 학번 검색').fill('');

  await row('10301').click();
  const detail = page.getByRole('table', { name: '봉사활동 내역' });
  await expect(detail.locator('tbody tr')).toHaveCount(2);
  await expect(page.getByText('합계 6시간')).toBeVisible();
  await expect(page.getByText('교육과정 내 2시간')).toBeVisible();
  await expect(page.getByText('교육과정 외 4시간')).toBeVisible();
  expect(blocked).toEqual([]);
});
