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
  const detail = page.getByRole('list', { name: '봉사활동 내역' });
  await expect(detail.getByRole('listitem')).toHaveCount(2);
  const stat = (label: string) => page.locator('.stat').filter({ has: page.getByText(label, { exact: true }) }).locator('dd');
  await expect(stat('합계')).toHaveText('6시간');
  await expect(stat('교육과정 내')).toHaveText('2시간');
  await expect(stat('교육과정 외')).toHaveText('4시간');
  await expect(stat('활동')).toHaveText('2건');
  expect(blocked).toEqual([]);
});

test('왼쪽 학생 목록: 반으로 고르고 이름을 누르면 그 학생을 본다', async ({ page }) => {
  const roster = [...fakeStudents(1, 2, 5, 1), ...fakeStudents(1, 3, 4, 2)];
  await setupYear(page, roster);
  await manualCert(page, { content: '환경 정화', date: '2026-04-01', rows: [['10302', 2]], done: true });
  await page.getByRole('tab', { name: '학생별 보기' }).click();

  const side = page.getByRole('complementary', { name: '학생 목록' });
  const items = side.getByRole('button', { name: /^10[23]\d\d/ });
  await expect(items).toHaveCount(9);
  await side.getByRole('button', { name: '3반' }).click();
  await expect(side.getByRole('button', { name: '3반' })).toHaveAttribute('aria-pressed', 'true');
  await expect(items).toHaveCount(4);
  await expect(page.getByRole('table', { name: '학생별 봉사시간' }).locator('tbody tr')).toHaveCount(4); // 가운데 표도 같은 반만

  await items.filter({ hasText: '10302' }).click();
  await expect(items.filter({ hasText: '10302' })).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(roster.find((s) => s.id === '10302')!.name);
  await expect(page.getByRole('list', { name: '봉사활동 내역' }).getByRole('listitem')).toContainText('환경 정화');

  await page.getByRole('button', { name: '학생 목록으로' }).click();
  await expect(page.getByRole('table', { name: '학생별 봉사시간' })).toBeVisible();
});

test('오늘 추가한 확인서에 든 학생은 학생 목록에 NEW가 붙는다', async ({ page }) => {
  const roster = [...fakeStudents(1, 3, 3, 0), ...fakeStudents(1, 4, 2, 0)];
  await setupYear(page, roster);
  await manualCert(page, { content: '환경 정화', date: '2026-04-01', rows: [['10301', 2]], done: true });
  await manualCert(page, { content: '캠페인', date: '2026-05-01', rows: [['10401', 1]], done: false }); // 검토 중이어도
  await page.getByRole('tab', { name: '학생별 보기' }).click();
  const side = page.getByRole('complementary', { name: '학생 목록' });
  for (const s of [roster[0], roster[3]]) {
    const row = side.getByRole('button', { name: new RegExp(s.name) });
    await expect(row.locator('.badge.new')).toHaveText('NEW');
    await expect(row).toHaveAccessibleName(/오늘 추가/);
  }
  for (const s of [roster[1], roster[2], roster[4]]) {
    await expect(side.getByRole('button', { name: new RegExp(s.name) }).locator('.badge.new')).toHaveCount(0);
  }
});
