import { test, expect, type Page, type Browser } from '@playwright/test';
import { setupYear, uploadPdfs, manualCert, blockNetwork } from './helpers';
import { fakeStudents, makeSyntheticPdf } from '../fixtures/make-synthetic';

const c3 = fakeStudents(1, 3, 5, 2);
const c4 = fakeStudents(1, 4, 3, 1);

/** 3반 확인서 한 장(원본 있음)을 올려 확인 완료하고, 4반은 직접 입력으로 넣는다. */
async function prepare(page: Page, browser: Browser) {
  await setupYear(page, [...c3, ...c4]);
  await uploadPdfs(page, [{ name: 'a.pdf', buffer: await makeSyntheticPdf(browser, 2, c3) }]);
  await page.getByRole('tab', { name: '확인서 목록' }).click();
  await page.getByRole('button', { name: '열기' }).first().click();
  const accept = (d: import('@playwright/test').Dialog) => d.accept();
  page.on('dialog', accept); // 확인할 칸이 남았다고 물으면 수락
  await page.getByRole('button', { name: '확인 완료' }).click();
  await expect(page.getByRole('heading', { name: '확인서 목록' })).toBeVisible();
  page.off('dialog', accept);
  await manualCert(page, { content: '환경 정화', date: '2026-04-01', rows: [['10401', 1]], done: true });
}
const tab = (page: Page, name: string) => page.getByRole('tab', { name });
const sidebar = (page: Page) => page.getByRole('complementary', { name: '학생 목록' });

test('학생별 보기의 원본 보기는 화면을 떠나지 않고 오른쪽에 원문을 연다', async ({ page, browser }) => {
  const blocked = await blockNetwork(page);
  await prepare(page, browser);
  await tab(page, '학생별 보기').click();
  await sidebar(page).getByRole('button', { name: new RegExp(c3[0].name) }).click();
  await expect(page.getByRole('heading', { name: c3[0].name, level: 1 })).toBeVisible();
  await page.getByRole('list', { name: '봉사활동 내역' }).getByRole('button', { name: '원본 보기' }).click();
  const viewer = page.getByRole('region', { name: /원문$/ });
  await expect(viewer.getByRole('img', { name: '원본 1쪽' })).toBeVisible();
  await expect(tab(page, '학생별 보기')).toHaveAttribute('aria-selected', 'true');
  await expect(viewer.getByRole('button', { name: 'PDF 저장' })).toBeVisible();
  await viewer.getByRole('button', { name: '닫기' }).click();
  await expect(viewer).toHaveCount(0);

  // 직접 입력한 확인서는 원문이 없다
  await sidebar(page).getByRole('button', { name: new RegExp(c4[0].name) }).click();
  const entries = page.getByRole('list', { name: '봉사활동 내역' });
  await expect(entries).toContainText('직접 입력');
  await expect(entries.getByRole('button', { name: '원본 보기' })).toHaveCount(0);
  expect(blocked).toEqual([]);
});

test('검토 화면에 갔다가 뒤로 가면 보던 학생과 고른 반이 그대로 있다', async ({ page, browser }) => {
  await prepare(page, browser);
  await tab(page, '학생별 보기').click();
  await sidebar(page).getByRole('button', { name: '3반' }).click();
  await sidebar(page).getByRole('button', { name: new RegExp(c3[1].name) }).click();
  await page.getByRole('list', { name: '봉사활동 내역' }).getByRole('button', { name: '원본 보기' }).click();
  await page.getByRole('region', { name: /원문$/ }).getByRole('button', { name: '검토 화면에서 열기' }).click();
  await expect(page.getByRole('heading', { name: '확인서 검토' })).toBeVisible();

  await page.goBack();
  await expect(page.getByRole('heading', { name: c3[1].name, level: 1 })).toBeVisible();
  await expect(tab(page, '학생별 보기')).toHaveAttribute('aria-selected', 'true');
  await expect(sidebar(page).getByRole('button', { name: '3반' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('region', { name: /원문$/ })).toBeVisible(); // 펼쳐 둔 원문도 남는다

  await page.goForward();
  await expect(page.getByRole('heading', { name: '확인서 검토' })).toBeVisible();
});

test('뒤로 가기로 학생 목록·이전 탭으로 돌아가고, 앞으로 가기도 된다', async ({ page, browser }) => {
  await prepare(page, browser);
  await tab(page, '학생별 보기').click();
  await sidebar(page).getByRole('button', { name: new RegExp(c3[0].name) }).click();
  await expect(page.getByRole('heading', { name: c3[0].name, level: 1 })).toBeVisible();
  await tab(page, '활동별 보기').click();
  await page.getByRole('complementary', { name: '활동 목록' }).getByRole('button', { name: /^04-01 환경 정화/ }).click();
  await expect(page.getByRole('heading', { name: '환경 정화', level: 1 })).toBeVisible();

  await page.goBack(); // 활동 목록
  await expect(page.getByRole('heading', { name: '활동별 보기', level: 1 })).toBeVisible();
  await page.goBack(); // 학생별 보기의 그 학생
  await expect(tab(page, '학생별 보기')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: c3[0].name, level: 1 })).toBeVisible();
  await page.goBack(); // 학생 목록
  await expect(page.getByRole('heading', { name: '학생별 보기', level: 1 })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('heading', { name: c3[0].name, level: 1 })).toBeVisible();
});

test('활동별 보기에서 검토 화면에 갔다가 뒤로 가면 그 활동과 원문으로 돌아온다', async ({ page, browser }) => {
  await prepare(page, browser);
  await tab(page, '활동별 보기').click();
  await page.getByRole('complementary', { name: '활동 목록' }).getByRole('button', { name: /캠페인/ }).click();
  await page.getByRole('region', { name: '1학년 3반' }).getByRole('button', { name: '원본 보기' }).click();
  await page.getByRole('region', { name: /원문$/ }).getByRole('button', { name: '검토 화면에서 열기' }).click();
  await expect(page.getByRole('heading', { name: '확인서 검토' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: '학교 주변 환경 정화 캠페인', level: 1 })).toBeVisible();
  await expect(page.getByRole('region', { name: /원문$/ })).toBeVisible();
});

test('고친 내용이 있는 검토 화면에서 뒤로 가면 묻고, 계속 고치기를 고르면 그대로 남는다', async ({ page, browser }) => {
  await prepare(page, browser);
  await tab(page, '확인서 목록').click();
  await page.getByRole('button', { name: '열기' }).first().click();
  await page.getByLabel('활동 내용').fill('고친 내용');

  await page.goBack();
  const ask = page.getByRole('alertdialog', { name: '저장하지 않은 고친 내용이 있습니다' });
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: '계속 고치기' }).click();
  await expect(ask).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '확인서 검토' })).toBeVisible();
  await expect(page.getByLabel('활동 내용')).toHaveValue('고친 내용');

  await page.goBack();
  await ask.getByRole('button', { name: '버리고 나가기' }).click();
  await expect(page.getByRole('heading', { name: '확인서 목록' })).toBeVisible();
  // 나간 뒤에는 다시 묻지 않는다
  await tab(page, '학생별 보기').click();
  await expect(page.getByRole('heading', { name: '학생별 보기', level: 1 })).toBeVisible();
});

test('학생별 보기에서 연 검토 화면은 확인 완료하면 보던 학생으로 돌아간다', async ({ page, browser }) => {
  await prepare(page, browser);
  await manualCert(page, { content: '대기 활동', date: '2026-06-01', rows: [['10302', 1]], done: false }); // 검토 중인 다른 확인서
  await tab(page, '학생별 보기').click();
  await sidebar(page).getByRole('button', { name: '3반' }).click();
  await sidebar(page).getByRole('button', { name: new RegExp(c3[0].name) }).click();
  await page.getByRole('list', { name: '봉사활동 내역' }).getByRole('button', { name: '원본 보기' }).click();
  await page.getByRole('region', { name: /원문$/ }).getByRole('button', { name: '검토 화면에서 열기' }).click();
  await expect(page.getByRole('heading', { name: '확인서 검토' })).toBeVisible();
  page.on('dialog', (d) => d.accept());
  await page.getByRole('button', { name: '확인 완료' }).click();

  await expect(page.getByRole('heading', { name: c3[0].name, level: 1 })).toBeVisible();
  await expect(tab(page, '학생별 보기')).toHaveAttribute('aria-selected', 'true');
  await expect(sidebar(page).getByRole('button', { name: '3반' })).toHaveAttribute('aria-pressed', 'true');
  // 검토 화면 기록을 겹쳐 쌓지 않아, 뒤로 가면 학생을 고르기 전 목록이 나온다
  await page.goBack();
  await expect(page.getByRole('heading', { name: '학생별 보기', level: 1 })).toBeVisible();
});

test('활동별 보기에서 연 검토 화면은 검토 중으로 저장하면 그 활동으로 돌아간다', async ({ page, browser }) => {
  await prepare(page, browser);
  await tab(page, '활동별 보기').click();
  await page.getByRole('complementary', { name: '활동 목록' }).getByRole('button', { name: /캠페인/ }).click();
  await page.getByRole('region', { name: '1학년 3반' }).getByRole('button', { name: '원본 보기' }).click();
  await page.getByRole('region', { name: /원문$/ }).getByRole('button', { name: '검토 화면에서 열기' }).click();
  await page.getByRole('button', { name: '검토 중으로 저장' }).click();
  await expect(page.getByRole('heading', { name: '학교 주변 환경 정화 캠페인', level: 1 })).toBeVisible();
  await expect(tab(page, '활동별 보기')).toHaveAttribute('aria-selected', 'true');
});

test('확인서 목록에서 연 검토 화면은 확인 완료하면 전처럼 다음 검토할 확인서로 넘어간다', async ({ page, browser }) => {
  await prepare(page, browser);
  await manualCert(page, { content: '대기 활동', date: '2026-06-01', rows: [['10302', 1]], done: false });
  await page.getByRole('row').filter({ hasText: '학교 주변 환경 정화 캠페인' }).getByRole('button', { name: '열기' }).click();
  page.on('dialog', (d) => d.accept());
  await page.getByRole('button', { name: '확인 완료' }).click();
  await expect(page.getByRole('heading', { name: '확인서 검토' })).toBeVisible();
  await expect(page.getByLabel('활동 내용')).toHaveValue('대기 활동');
});
