import { test, expect } from '@playwright/test';
import { setupYear, manualCert, blockNetwork, uploadPdfs, newFakeGas, fakeAppsScript, enterShared } from './helpers';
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
  // 위쪽 칸: 시작일자·종료일자·봉사활동 영역·봉사활동 기관·봉사활동 내용
  const stats = page.locator('.stat dt');
  await expect(stats).toHaveText(['시작일자', '종료일자', '봉사활동 영역', '봉사활동 기관', '봉사활동 장소', '봉사활동 내용']);
  const stat = (label: string) => page.locator('.stat').filter({ has: page.getByText(label, { exact: true }) }).locator('dd');
  await expect(stat('시작일자')).toHaveText('2026-04-01');
  await expect(stat('종료일자')).toHaveText('2026-04-01');
  await expect(stat('봉사활동 영역')).toHaveText('없음');
  await expect(stat('봉사활동 기관')).toHaveText('없음');
  await expect(stat('봉사활동 장소')).toHaveText('없음');
  await expect(stat('봉사활동 내용')).toHaveText('환경 정화');
  await expect(page.getByRole('region', { name: '확인서 내용' })).toHaveCount(0); // 확인서 내용 카드는 없앴다
  await expect(page.getByRole('region', { name: /원문/ })).toHaveCount(0); // 원문은 원본 보기를 눌러야 나온다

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
  await side.getByRole('button', { name: '1반' }).click();
  await expect(items).toHaveCount(2);
  await expect(c1.locator('tbody tr')).toHaveCount(2);
  await expect(c3).toHaveCount(0);
  await side.getByRole('button', { name: '전체' }).click();

  await side.getByLabel('활동 검색').fill('캠페');
  await expect(items).toHaveCount(1);
  await items.first().click();
  await expect(page.getByRole('region', { name: '1학년 1반' })).toContainText('검토 중');
  await expect(stat('시작일자')).toHaveText('2026-05-01');

  await side.getByLabel('활동 검색').fill('');
  await items.filter({ hasText: '환경 정화' }).click();
  const name = roster.find((s) => s.id === '10102')!.name;
  await c1.getByRole('button', { name }).click();
  await expect(page.getByRole('tab', { name: '학생별 보기' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
  expect(blocked).toEqual([]);
});

test('활동별 보기: 원본 보기를 누르면 오른쪽에 원문이 열리고 쪽을 넘겨 본다', async ({ page, browser }) => {
  const blocked = await blockNetwork(page);
  const roster = fakeStudents(1, 3, 10, 2);
  await setupYear(page, roster);
  await uploadPdfs(page, [{ name: 'a.pdf', buffer: await makeSyntheticPdf(browser, 2, roster.slice(0, 5), { extraPages: [roster.slice(5)] }) }]);
  await page.getByRole('tab', { name: '활동별 보기' }).click();
  await page.getByRole('complementary', { name: '활동 목록' }).locator('button.stu').first().click();
  await expect(page.locator('.stat').filter({ hasText: '시작일자' }).locator('dd')).toHaveText('2026-05-02');
  await expect(page.locator('.stat').filter({ hasText: '봉사활동 장소' }).locator('dd')).toHaveText('가상고등학교');

  await page.getByRole('region', { name: '1학년 3반' }).getByRole('button', { name: '원본 보기' }).click();
  const viewer = page.getByRole('region', { name: '3반 확인서 원문' });
  await expect(viewer).toBeVisible();
  await expect(page.getByRole('tab', { name: '활동별 보기' })).toHaveAttribute('aria-selected', 'true'); // 화면을 떠나지 않는다
  await expect(viewer).toContainText('1 / 2쪽');
  const img = viewer.getByRole('img', { name: '원본 1쪽' });
  await expect(img).toBeVisible();
  expect(await img.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await viewer.getByRole('button', { name: '다음 쪽' }).click();
  await expect(viewer).toContainText('2 / 2쪽');
  await expect(viewer.getByRole('img', { name: '원본 2쪽' })).toBeVisible();
  await expect(viewer.getByRole('button', { name: '다음 쪽' })).toBeDisabled();

  await viewer.getByRole('button', { name: '닫기' }).click();
  await expect(viewer).toHaveCount(0);
  await page.getByRole('region', { name: '1학년 3반' }).getByRole('button', { name: '원본 보기' }).click();
  await page.getByRole('region', { name: '3반 확인서 원문' }).getByRole('button', { name: '검토 화면에서 열기' }).click();
  await expect(page.getByRole('heading', { name: '확인서 검토' })).toBeVisible();
  expect(blocked).toEqual([]);
});

test('원문 쪽을 받아 오는 동안 둥근 사각형 실루엣을 보여 준다(함께 쓰기)', async ({ page, browser }) => {
  const roster = fakeStudents(1, 3, 10, 2);
  const gas = newFakeGas('abc123');
  gas.handle({ code: 'abc123', action: 'saveYear', args: { year: 2026, roster: { students: roster.map(({ id, name }) => ({ id, name })), sourceFile: 'r.xlsx', importedAt: '2026-03-02T00:00:00.000Z' }, lastChangeAt: null, lastBackupAt: null } });
  await blockNetwork(page);
  await fakeAppsScript(page, gas);
  await enterShared(page, 'abc123');
  await uploadPdfs(page, [{ name: 'a.pdf', buffer: await makeSyntheticPdf(browser, 2, roster.slice(0, 5), { extraPages: [roster.slice(5)] }) }]);

  // 원문 한 쪽(getPage)을 받아 오는 요청을 붙잡아 둔다
  let release = () => {};
  let hold = Promise.resolve();
  const gate = () => { hold = new Promise<void>((r) => { release = r; }); };
  await page.route('https://script.google.com/macros/s/**', async (route) => {
    if ((route.request().postData() ?? '').includes('"getPage"')) await hold;
    return route.fallback();
  });

  await page.getByRole('tab', { name: '활동별 보기' }).click();
  await page.getByRole('complementary', { name: '활동 목록' }).locator('button.stu').first().click();
  gate();
  await page.getByRole('region', { name: '1학년 3반' }).getByRole('button', { name: '원본 보기' }).click();
  const viewer = page.getByRole('region', { name: '3반 확인서 원문' });
  const skeleton = viewer.getByRole('status', { name: '원문 1쪽을 불러오는 중' });
  await expect(skeleton).toBeVisible();
  // 실루엣은 안에 아무것도 없는 둥근 모서리 직사각형 하나다.
  await expect(skeleton.locator('*')).toHaveCount(0);
  expect(parseFloat(await skeleton.evaluate((el) => getComputedStyle(el).borderTopLeftRadius))).toBeGreaterThan(0);
  await expect(viewer.getByRole('img', { name: '원본 1쪽' })).toHaveCount(0);
  release();
  await expect(viewer.getByRole('img', { name: '원본 1쪽' })).toBeVisible();
  await expect(skeleton).toHaveCount(0);

  gate();
  await viewer.getByRole('button', { name: '다음 쪽' }).click();
  await expect(viewer).toContainText('2 / 2쪽');
  await expect(viewer.getByRole('status', { name: '원문 2쪽을 불러오는 중' })).toBeVisible();
  await expect(viewer.getByRole('img', { name: '원본 1쪽' })).toHaveCount(0); // 앞 쪽 그림을 남겨 두지 않는다
  release();
  await expect(viewer.getByRole('img', { name: '원본 2쪽' })).toBeVisible();

  gate();
  await viewer.getByRole('button', { name: '이전 쪽' }).click();
  await expect(viewer.getByRole('status', { name: '원문 1쪽을 불러오는 중' })).toBeVisible();
  release();
  await expect(viewer.getByRole('img', { name: '원본 1쪽' })).toBeVisible();
});

async function openTwoPageOriginal(page: import('@playwright/test').Page, browser: import('@playwright/test').Browser) {
  const roster = fakeStudents(1, 3, 10, 2);
  await setupYear(page, roster);
  await uploadPdfs(page, [{ name: 'a.pdf', buffer: await makeSyntheticPdf(browser, 2, roster.slice(0, 5), { extraPages: [roster.slice(5)] }) }]);
  await page.getByRole('tab', { name: '활동별 보기' }).click();
  await page.getByRole('complementary', { name: '활동 목록' }).locator('button.stu').first().click();
  await page.getByRole('region', { name: '1학년 3반' }).getByRole('button', { name: '원본 보기' }).click();
  const viewer = page.getByRole('region', { name: '3반 확인서 원문' });
  await expect(viewer.getByRole('img', { name: '원본 1쪽' })).toBeVisible();
  return viewer;
}

test('원문 PDF 저장: 확인서의 모든 쪽을 PDF 한 파일로 내려받는다', async ({ page, browser }) => {
  const blocked = await blockNetwork(page);
  const viewer = await openTwoPageOriginal(page, browser);
  const dl = page.waitForEvent('download');
  await viewer.getByRole('button', { name: 'PDF 저장' }).click();
  const file = await dl;
  expect(file.suggestedFilename()).toBe('봉사활동확인서_2026-05-02_학교 주변 환경 정화 캠페인_3반 확인서.pdf');
  const bytes = new Uint8Array(await (await import('node:fs/promises')).readFile(await file.path()));
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await getDocument({ data: bytes }).promise;
  expect(doc.numPages).toBe(2);
  await expect(viewer.getByRole('button', { name: 'PDF 저장' })).toBeEnabled();
  expect(blocked).toEqual([]);
});

test('원문 인쇄: 모든 쪽을 인쇄용으로 펼쳐 인쇄 창을 열고, 끝나면 치운다', async ({ page, browser }) => {
  const blocked = await blockNetwork(page);
  await page.addInitScript(() => {
    const w = window as unknown as { print: () => void; __print?: { count: number; loaded: boolean; title: string } };
    w.print = () => {
      const imgs = [...document.querySelectorAll<HTMLImageElement>('#print-root img')];
      w.__print = { count: imgs.length, loaded: imgs.every((i) => i.complete && i.naturalWidth > 0), title: document.title };
    };
  });
  const viewer = await openTwoPageOriginal(page, browser);
  const before = await page.title();
  await viewer.getByRole('button', { name: '인쇄' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __print?: unknown }).__print ?? null)).toEqual({
    count: 2, loaded: true, title: '봉사활동확인서_2026-05-02_학교 주변 환경 정화 캠페인_3반 확인서',
  });
  // 인쇄할 때는 원문 쪽만 보이고 화면의 나머지는 숨는다
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('#print-root img')).toHaveCount(2);
  await expect(page.locator('#print-root img').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: '3반 확인서 원문' })).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await expect(page.locator('#print-root')).toBeHidden();
  await expect(page.getByRole('heading', { name: '3반 확인서 원문' })).toBeVisible();
  // 인쇄 창을 닫으면 인쇄용 쪽을 치우고 제목을 되돌린다
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(page.locator('#print-root')).toHaveCount(0);
  expect(await page.title()).toBe(before);
  expect(blocked).toEqual([]);
});

test('오늘 올리거나 직접 입력한 확인서가 든 활동은 활동 목록에 NEW가 붙는다', async ({ page, browser }) => {
  const roster = fakeStudents(1, 3, 5, 2);
  await setupYear(page, roster);
  await manualCert(page, { content: '환경 정화', date: '2026-04-01', rows: [['10301', 2]], done: true });
  await uploadPdfs(page, [{ name: 'a.pdf', buffer: await makeSyntheticPdf(browser, 2, roster) }]);
  await page.getByRole('tab', { name: '활동별 보기' }).click();
  const side = page.getByRole('complementary', { name: '활동 목록' });
  const uploaded = side.getByRole('button', { name: /학교 주변 환경 정화 캠페인/ });
  await expect(uploaded.locator('.badge.new')).toHaveText('NEW');
  await expect(uploaded).toHaveAccessibleName(/오늘 추가/);
  await expect(side.getByRole('button', { name: /^04-01 환경 정화/ }).locator('.badge.new')).toHaveText('NEW'); // 직접 입력도
});
