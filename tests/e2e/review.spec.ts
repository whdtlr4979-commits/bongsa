import { test, expect, Page } from '@playwright/test';
import { setupYear, uploadPdfs, manualCert, blockNetwork } from './helpers';
import { makeSyntheticPdf, fakeStudents } from '../fixtures/make-synthetic';

const c3 = fakeStudents(1, 3, 12, 2);
const c2 = fakeStudents(1, 2, 20, 2);

async function openFirstCert(page: Page) {
  await page.getByRole('tab', { name: '확인서 목록' }).click();
  await page.getByRole('button', { name: '열기' }).first().click();
  await expect(page.getByRole('heading', { name: '확인서 검토' })).toBeVisible();
}
const rows = (page: Page) => page.getByRole('table', { name: '참여자 명단' }).locator('tbody tr');

test('학번을 명렬표에 없는 값으로 바꾸면 빨간색 + 후보, 후보를 누르면 정상', async ({ page, browser }) => {
  await setupYear(page, [...c3, ...c2]);
  await uploadPdfs(page, [{ name: 'a.pdf', buffer: await makeSyntheticPdf(browser, 2, c3) }]);
  await openFirstCert(page);
  const first = rows(page).first();
  const id = await first.getByLabel('1행 학번').inputValue();
  const wrong = id.slice(0, 3) + '9' + id.slice(4);
  await first.getByLabel('1행 학번').fill(wrong);
  await expect(first).toContainText('명렬표에 없음');
  await first.getByRole('button', { name: new RegExp(`^${id} .+로 바꾸기$`) }).click();
  await expect(first).toContainText('정상');
  await expect(first.getByLabel('1행 학번')).toHaveValue(id);
});

test('학년·반 일괄 추가는 아직 없는 학번만 넣는다', async ({ page, browser }) => {
  await setupYear(page, [...c3, ...c2]);
  await uploadPdfs(page, [{ name: 'a.pdf', buffer: await makeSyntheticPdf(browser, 2, c3) }]);
  await openFirstCert(page);
  const before = await rows(page).count();
  await page.getByRole('button', { name: '학년·반 일괄 추가' }).click();
  await page.getByLabel('추가할 학년').selectOption('1');
  await page.getByLabel('추가할 반').selectOption('3');
  await page.getByLabel('추가할 인정시간').fill('2');
  await page.getByRole('button', { name: '명단에 추가' }).click();
  await expect(rows(page)).toHaveCount(before + (12 - before)); // 3반은 이미 들어 있다 → 빠진 학생만
  await page.getByRole('button', { name: '학년·반 일괄 추가' }).click();
  await page.getByLabel('추가할 학년').selectOption('1');
  await page.getByLabel('추가할 반').selectOption('2');
  await page.getByLabel('추가할 인정시간').fill('3');
  await page.getByRole('button', { name: '명단에 추가' }).click();
  await expect(rows(page)).toHaveCount(12 + 20);
});

test('확인할 칸이 남아 있으면 완료 전에 묻고, 수락하면 확인 완료', async ({ page, browser }) => {
  await setupYear(page, [...c3, ...c2]);
  await uploadPdfs(page, [{ name: 'a.pdf', buffer: await makeSyntheticPdf(browser, 2, c3) }]);
  await openFirstCert(page);
  await rows(page).first().getByLabel('1행 인정시간').fill('');
  await expect(rows(page).first()).toContainText('시간 없음');
  let asked = '';
  page.once('dialog', (d) => { asked = d.message(); d.accept(); });
  await page.getByRole('button', { name: '확인 완료' }).click();
  await expect(page.getByRole('heading', { name: '확인서 목록' })).toBeVisible();
  expect(asked).toContain('확인이 필요한 칸이');
  await expect(page.getByRole('row').filter({ hasText: '확인 완료' })).toHaveCount(1);
});

test('이 쪽부터 새 확인서로 나누기', async ({ page, browser }) => {
  await setupYear(page, [...c3, ...c2]);
  const pdf = await makeSyntheticPdf(browser, 2, c3, { extraPages: [c2] });
  await uploadPdfs(page, [{ name: 'two.pdf', buffer: pdf }]);
  await openFirstCert(page);
  await page.getByRole('button', { name: '다음 쪽' }).click();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: '이 쪽부터 새 확인서로 나누기' }).click();
  await page.getByRole('tab', { name: '확인서 목록' }).click();
  await expect(page.getByRole('row').filter({ hasText: '검토 중' })).toHaveCount(2);
});

test('저장하지 않고 다른 탭으로 가면 묻고, 취소하면 고친 내용이 남는다', async ({ page, browser }) => {
  await setupYear(page, [...c3, ...c2]);
  await uploadPdfs(page, [{ name: 'a.pdf', buffer: await makeSyntheticPdf(browser, 2, c3) }]);
  await openFirstCert(page);
  // 고치지 않았으면 묻지 않는다
  let asked = '';
  page.on('dialog', (d) => { asked = d.message(); d.dismiss(); });
  await page.getByRole('tab', { name: '학생별 보기' }).click();
  await expect(page.getByRole('heading', { name: '학생별 보기' })).toBeVisible();
  expect(asked).toBe('');

  await openFirstCert(page);
  await rows(page).first().getByLabel('1행 학번').fill('19999');
  await page.getByRole('tab', { name: '학생별 보기' }).click();
  expect(asked).toBe('저장하지 않은 고친 내용이 있습니다. 버리고 나갈까요?');
  await expect(page.getByRole('heading', { name: '확인서 검토' })).toBeVisible();
  await expect(rows(page).first().getByLabel('1행 학번')).toHaveValue('19999');

  page.removeAllListeners('dialog');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('tab', { name: '학생별 보기' }).click();
  await expect(page.getByRole('heading', { name: '학생별 보기' })).toBeVisible();
  await openFirstCert(page);
  await expect(rows(page).first().getByLabel('1행 학번')).not.toHaveValue('19999');
});

test('명렬표에 없는 반 학생은 올릴 때 빼고, 남은 모르는 학번은 저장할 때 빼고 알린다', async ({ page, browser }) => {
  await setupYear(page, c3); // 우리 반(1-3)만
  await uploadPdfs(page, [{ name: 'a.pdf', buffer: await makeSyntheticPdf(browser, 2, [...c3, ...c2]) }]);
  await expect(page.getByRole('row').filter({ hasText: 'a.pdf' })).toContainText('학생 12명');
  await openFirstCert(page);
  await expect(rows(page)).toHaveCount(12);
  await expect(page.getByRole('status')).toContainText('명렬표에 없는 학생 20명은 저장하지 않음');

  // 모르는 학번 한 줄을 남긴 채 저장
  await rows(page).first().getByLabel('1행 학번').fill('10399');
  const asked: string[] = [];
  page.on('dialog', (d) => { asked.push(d.message()); d.accept(); });
  await page.getByRole('button', { name: '확인 완료' }).click();
  await expect(page.getByRole('heading', { name: '확인서 목록' })).toBeVisible();
  expect(asked.join('\n')).toContain('명렬표에 없는 학생 1명은 저장하지 않습니다');
  await expect(page.getByRole('row').filter({ hasText: '확인 완료' })).toContainText('11');
  await page.getByRole('tab', { name: '학생별 보기' }).click();
  await expect(page.getByRole('table', { name: '학생별 봉사시간' }).locator('tbody tr')).toHaveCount(12);
  await expect(page.getByText('10399')).toHaveCount(0);
});

test('검토 화면의 원본도 인쇄하고 PDF로 저장한다', async ({ page, browser }) => {
  const blocked = await blockNetwork(page);
  await page.addInitScript(() => {
    const w = window as unknown as { print: () => void; __print?: { count: number; loaded: boolean; title: string } };
    w.print = () => {
      const imgs = [...document.querySelectorAll<HTMLImageElement>('#print-root img')];
      w.__print = { count: imgs.length, loaded: imgs.every((i) => i.complete && i.naturalWidth > 0), title: document.title };
    };
  });
  await setupYear(page, c3);
  await uploadPdfs(page, [{ name: 'a.pdf', buffer: await makeSyntheticPdf(browser, 2, c3.slice(0, 5), { extraPages: [c3.slice(5)] }) }]);
  await openFirstCert(page);
  await expect(page.getByRole('img', { name: '원본 1쪽' })).toBeVisible();
  const name = '봉사활동확인서_2026-05-02_학교 주변 환경 정화 캠페인_3반 확인서';

  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'PDF 저장' }).click();
  const file = await dl;
  expect(file.suggestedFilename()).toBe(`${name}.pdf`);
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const bytes = new Uint8Array(await (await import('node:fs/promises')).readFile(await file.path()));
  expect((await getDocument({ data: bytes }).promise).numPages).toBe(2);

  await page.getByRole('button', { name: '인쇄' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __print?: unknown }).__print ?? null)).toEqual({ count: 2, loaded: true, title: name });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
  await expect(page.locator('#print-root')).toHaveCount(0);
  expect(blocked).toEqual([]);
});

test('직접 입력한 확인서의 검토 화면에는 인쇄·PDF 저장이 없다', async ({ page }) => {
  await setupYear(page, c3);
  await manualCert(page, { content: '환경 정화', date: '2026-04-01', rows: [['10301', 2]], done: false });
  await openFirstCert(page);
  await expect(page.getByRole('button', { name: 'PDF 저장' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '인쇄' })).toHaveCount(0);
});
