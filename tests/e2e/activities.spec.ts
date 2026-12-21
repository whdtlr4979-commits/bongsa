import { test, expect } from '@playwright/test';
import { setupYear, manualCert, blockNetwork, uploadPdfs } from './helpers';
import { fakeStudents, makeSyntheticPdf } from '../fixtures/make-synthetic';

test('활동별 보기: 반마다 낸 확인서를 한 활동으로 묶어 반별로 본다', async ({ page }) => {
  const blocked = await blockNetwork(page);
  const roster = [...fakeStudents(1, 1, 3, 0), ...fakeStudents(1, 3, 3, 0)];
  await setupYear(page, roster);
  await manualCert(page, { content: '환경 정화', date: '2026-04-01', rows: [['10101', 2], ['10102', 2]], done: true });
  await manualCert(page, { content: '환경 정화', date: '2026-04-01', rows: [['10301', 3]], done: true });
  await manualCert(page, { content: '캠페인', date: '2026-05-01', rows: [['10103', 1]], done: false });
  await manualCert(page, { content: '다른 학년 활동', date: '2026-06-01', rows: [['30101', 2]], done: false }); // 명렬표 학생 0명

  await page.getByRole('tab', { name: '활동별 보기' }).click();
  const side = page.getByRole('complementary', { name: '활동 목록' });
  const items = side.locator('button.stu');
  await expect(items).toHaveCount(2); // 0명 활동은 보이지 않는다
  await expect(side).not.toContainText('다른 학년 활동');
  await expect(items.filter({ hasText: '캠페인' })).toContainText('검토 중');

  await items.filter({ hasText: '환경 정화' }).click();
  await expect(items.filter({ hasText: '환경 정화' })).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('환경 정화');
  const stat = (label: string) => page.locator('.stat').filter({ has: page.getByText(label, { exact: true }) }).locator('dd');
  await expect(stat('참여 인원')).toHaveText('3명');
  await expect(stat('총 인정시간')).toHaveText('7시간');
  await expect(stat('반')).toHaveText('2개');
  await expect(stat('확인서')).toHaveText('2장');

  // 오른쪽 확인서 내용: 전체면 확인서를 단추로 바꿔 본다
  const report = page.getByRole('region', { name: '확인서 내용' });
  await expect(report).toContainText('활동 내용');
  await expect(report).toContainText('환경 정화');
  await expect(report).toContainText('직접 입력한 확인서');
  const certPicks = report.getByRole('group', { name: '확인서 고르기' }).getByRole('button');
  await expect(certPicks).toHaveText(['1반 확인서', '3반 확인서']);
  await expect(certPicks.first()).toHaveAttribute('aria-pressed', 'true');
  await certPicks.nth(1).click();
  await expect(certPicks.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(report).not.toContainText('반마다 다름'); // 두 확인서 항목이 같다

  // 전체: 반 카드가 모두 나온다
  const c1 = page.getByRole('region', { name: '1학년 1반' });
  const c3 = page.getByRole('region', { name: '1학년 3반' });
  await expect(c1.locator('tbody tr')).toHaveCount(2);
  await expect(c1).toContainText('2명 · 4시간');
  await expect(c3.locator('tbody tr')).toHaveCount(1);
  await expect(page.getByRole('group', { name: '반 고르기' })).toHaveCount(0); // 활동 안 반 단추는 없다

  // 왼쪽에서 3반을 고르면 3반 학생이 있는 활동만, 오른쪽엔 3반 카드만
  await side.getByRole('button', { name: '3반' }).click();
  await expect(side.getByRole('button', { name: '3반' })).toHaveAttribute('aria-pressed', 'true');
  await expect(items).toHaveCount(1);
  await expect(items.first()).toContainText('환경 정화');
  await expect(items.first()).toContainText('1명');
  await expect(c3.locator('tbody tr')).toHaveCount(1);
  await expect(c1).toHaveCount(0);
  await expect(report.getByRole('group', { name: '확인서 고르기' })).toHaveCount(0); // 3반 확인서 한 장
  await side.getByRole('button', { name: '1반' }).click();
  await expect(items).toHaveCount(2);
  await expect(c1.locator('tbody tr')).toHaveCount(2);
  await expect(c3).toHaveCount(0);
  await side.getByRole('button', { name: '전체' }).click();

  await side.getByLabel('활동 검색').fill('캠페');
  await expect(items).toHaveCount(1);
  await items.first().click();
  await expect(page.getByRole('region', { name: '1학년 1반' })).toContainText('검토 중');
  await expect(stat('참여 인원')).toHaveText('0명');

  await side.getByLabel('활동 검색').fill('');
  await items.filter({ hasText: '환경 정화' }).click();
  const name = roster.find((s) => s.id === '10102')!.name;
  await c1.getByRole('button', { name }).click();
  await expect(page.getByRole('tab', { name: '학생별 보기' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
  expect(blocked).toEqual([]);
});

test('활동별 보기: 올린 확인서는 오른쪽에 항목과 원본 첫 쪽을 보여 준다', async ({ page, browser }) => {
  const blocked = await blockNetwork(page);
  const roster = fakeStudents(1, 3, 10, 2);
  await setupYear(page, roster);
  await uploadPdfs(page, [{ name: 'a.pdf', buffer: await makeSyntheticPdf(browser, 2, roster) }]);
  await page.getByRole('tab', { name: '활동별 보기' }).click();
  await page.getByRole('complementary', { name: '활동 목록' }).locator('button.stu').first().click();
  const report = page.getByRole('region', { name: '확인서 내용' });
  await expect(report).toContainText('검토 중');
  await expect(report).toContainText('정규교육과정 외');
  const img = report.getByRole('img', { name: '확인서 원본 첫 쪽' });
  await expect(img).toBeVisible();
  expect(await img.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await report.getByRole('button', { name: '원본 보기' }).click();
  await expect(page.getByRole('heading', { name: '확인서 검토' })).toBeVisible();
  expect(blocked).toEqual([]);
});
