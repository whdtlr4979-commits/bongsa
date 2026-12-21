import { Page } from '@playwright/test';
import path from 'node:path';

export const DIST = path.resolve(process.cwd(), 'dist');
// APP_URL이 있으면 그 주소(예: 웹 서버에 올린 사이트)로 시험한다. 없으면 dist를 file://로 연다.
const BASE = process.env.APP_URL?.replace(/\/?$/, '/');
// 웹 주소는 기본 창구(함께 쓰기)로 열릴 수 있으므로, 쿼리를 주지 않으면 ?solo=1로 혼자 쓰기를 연다.
export const appUrl = (query = '') => (BASE ? `${BASE}index.html${query || '?solo=1'}` : `file://${DIST}/index.html${query}`);

/** file: 이외의 모든 요청을 막고 그 목록을 돌려준다. */
export async function blockNetwork(page: Page): Promise<string[]> {
  const blocked: string[] = [];
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith('file:') || url.startsWith('blob:') || url.startsWith('data:') || (BASE && url.startsWith(BASE))) return route.continue();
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

/** 확인서 목록 → 직접 입력으로 확인서를 만든다(OCR 없이). */
export async function manualCert(page: Page, c: { content: string; date: string; category?: '정규교육과정 내' | '정규교육과정 외'; rows: [string, number][]; done: boolean }) {
  await page.getByRole('tab', { name: '확인서 목록' }).click();
  await page.getByRole('button', { name: '직접 입력' }).click();
  await expect(page.getByRole('heading', { name: '확인서 검토' })).toBeVisible();
  await page.getByLabel('활동 내용').fill(c.content);
  await page.getByLabel('봉사 시작일').fill(c.date);
  await page.getByLabel('봉사 종료일').fill(c.date);
  await page.getByLabel(c.category ?? '정규교육과정 내').check();
  for (const [i, [id, h]] of c.rows.entries()) {
    await page.getByRole('button', { name: '행 추가' }).click();
    await page.getByLabel(`${i + 1}행 학번`, { exact: true }).fill(id);
    await page.getByLabel(`${i + 1}행 인정시간`, { exact: true }).fill(String(h));
  }
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: c.done ? '확인 완료' : '검토 중으로 저장' }).click();
  await expect(page.getByRole('heading', { name: '확인서 목록' })).toBeVisible();
}

import { loadAppsScript, type AppsScript } from '../gas/load';

export const FAKE_ID = 'AKfycbx_fake_deployment_0001';
export type FakeGas = AppsScript & { failNext: Map<string, number> };

/** 설치를 마친 가짜 기록 창구. code를 주면 그 코드로 등록해 둔다. */
export function newFakeGas(code?: string): FakeGas {
  const gas = Object.assign(loadAppsScript(), { failNext: new Map<string, number>() });
  gas.설치();
  if (code) gas.handle({ action: 'setCode', args: { new: code } });
  return gas;
}

/** script.google.com 요청을 가짜 창구로 답한다. 여러 페이지가 같은 gas를 넘기면 같은 기록을 함께 쓴다.
 *  gas.failNext에 동작 이름과 횟수를 넣으면 그 요청을 네트워크 오류로 끊는다. */
export async function fakeAppsScript(page: Page, gas: FakeGas) {
  await page.route('https://script.google.com/macros/s/**', async (route) => {
    const body = route.request().postData() ?? '';
    let action = '';
    try { action = JSON.parse(body).action; } catch { /* 그대로 넘김 */ }
    const n = gas.failNext.get(action) ?? 0;
    if (n > 0) { gas.failNext.set(action, n - 1); return route.abort('failed'); }
    const out = gas.doPost({ postData: { contents: body } }).getContent();
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: out });
  });
}

/** 함께 쓰기 링크(file:// 판)를 열고 코드를 넣어 들어간다. */
export async function enterShared(page: Page, code: string, remember = false) {
  await page.goto(appUrl(`?s=${FAKE_ID}`));
  await page.getByLabel('접속 코드').fill(code);
  if (remember) await page.getByLabel('이 컴퓨터에서 기억하기').check();
  await page.getByRole('button', { name: '들어가기' }).click();
}
