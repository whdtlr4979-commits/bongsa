import { test, expect, Page } from '@playwright/test';
import { appUrl, blockNetwork } from './helpers';
import { makeSyntheticPdf, fakeStudents, defaultHeader, FakeStudent } from '../fixtures/make-synthetic';

test.describe.configure({ mode: 'serial' });

async function process(page: Page, pdf: Buffer, known: string[]) {
  return page.evaluate(async ({ b64, known }) => {
    const api = (window as any).__SELFTEST_API;
    return api.processPdfBase64(b64, 'test.pdf', known, 2026);
  }, { b64: pdf.toString('base64'), known });
}

async function open(page: Page) {
  const blocked = await blockNetwork(page);
  await page.goto(appUrl('?selftest=pipeline'));
  await page.waitForFunction(() => (window as any).__SELFTEST_API, null, { timeout: 60_000 });
  return blocked;
}

const okCount = (r: any) => r.draft.participants.filter((p: any) => p.flag === 'ok').length;
const ids = (s: FakeStudent[]) => s.map((x) => x.id);

test('모양 2: 30명, 시간 2', async ({ page, browser }) => {
  const blocked = await open(page);
  const students = fakeStudents(1, 3, 30, 2);
  const r = await process(page, await makeSyntheticPdf(browser, 2, students), ids(students));
  expect(okCount(r)).toBeGreaterThanOrEqual(27);
  expect(r.draft.header.declaredTotal).toBe(30);
  expect(r.draft.header).toMatchObject({ category: defaultHeader.category, area: defaultHeader.area, startDate: '2026-05-02' });
  expect(r.pageImages).toBe(1);
  expect(blocked).toEqual([]);
});

test('모양 1: 10명, 8시간', async ({ page, browser }) => {
  await open(page);
  const students = fakeStudents(2, 4, 10, 8);
  const r = await process(page, await makeSyntheticPdf(browser, 1, students), ids(students));
  expect(okCount(r)).toBeGreaterThanOrEqual(9);
  expect(r.draft.participants.find((p: any) => p.flag === 'ok').hours).toBe(8);
});

test('회전된 쪽(/Rotate 90)도 읽는다', async ({ page, browser }) => {
  await open(page);
  const students = fakeStudents(1, 5, 30, 2);
  const r = await process(page, await makeSyntheticPdf(browser, 2, students, { rotate: 90 }), ids(students));
  expect(okCount(r)).toBeGreaterThanOrEqual(27);
});

test('후면 참고 양식은 뒤쪽 명단을 읽지 않는다', async ({ page, browser }) => {
  await open(page);
  const back = fakeStudents(1, 6, 30, 1);
  const r = await process(page, await makeSyntheticPdf(browser, 2, [], { rosterNote: true, extraPages: [back] }), ids(back));
  expect(r.draft.participants).toEqual([]);
  expect(r.pageImages).toBe(2);
});
