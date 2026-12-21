import { test, expect, type Page, type Browser } from '@playwright/test';
import { appUrl, blockNetwork, setupYear, uploadPdfs, manualCert, newFakeGas, fakeAppsScript, enterShared, FAKE_ID, type FakeGas } from './helpers';
import { makeSyntheticPdf, fakeStudents } from '../fixtures/make-synthetic';

const c3 = fakeStudents(1, 3, 12, 2);
const roster = { students: c3.map(({ id, name }) => ({ id, name })), sourceFile: '명렬표.xlsx', importedAt: '2026-03-02T00:00:00.000Z' };
const ok = (gas: FakeGas, code: string, action: string, args?: unknown) => {
  const r = JSON.parse(JSON.stringify(gas.handle({ code, action, args })));
  if (!r.ok) throw new Error(`${action}: ${r.message}`);
  return r.data;
};
/** 학년도·명렬표·검토 중 확인서 하나를 넣어 둔 가짜 창구 */
function seeded(code = 'abc123') {
  const gas = newFakeGas(code);
  ok(gas, code, 'saveYear', { year: 2026, roster, lastChangeAt: null, lastBackupAt: null });
  const now = '2026-04-01T00:00:00.000Z';
  const cert = ok(gas, code, 'saveCert', {
    id: 'seed-1', year: 2026, fileName: '직접 입력', pageIds: [], manual: true, status: 'review', uncertain: [], createdAt: now, updatedAt: now,
    header: { category: '교육과정내', area: '환경보호', startDate: '2026-04-01', endDate: '2026-04-01', timeText: '', org: '학교', contact: '', place: '운동장', content: '교내 정화', confirmDate: '2026-04-02', declaredTotal: null },
    participants: c3.slice(0, 3).map((s) => ({ studentId: s.id, hours: 2, flag: 'ok', suggestions: [] })),
  });
  return { gas, cert };
}
async function teacher(browser: Browser, gas: FakeGas) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const blocked = await blockNetwork(page);
  await fakeAppsScript(page, gas);
  page.on('dialog', (d) => d.accept());
  return { ctx, page, blocked };
}
const studentRows = (page: Page) => page.getByRole('table', { name: '학생별 봉사시간' }).locator('tbody tr');
async function openSeed(page: Page) {
  await page.getByRole('tab', { name: '확인서 목록' }).click();
  await page.getByRole('button', { name: '열기' }).first().click();
  await expect(page.getByRole('heading', { name: '확인서 검토' })).toBeVisible();
}

test('혼자 쓰기 설정에서 공유 링크를 만들면 코드가 등록되고, 링크에는 코드가 없다', async ({ page }) => {
  const gas = newFakeGas();
  await blockNetwork(page);
  await fakeAppsScript(page, gas);
  await page.goto(appUrl());
  await page.getByLabel('학년도').fill('2026');
  await page.getByRole('button', { name: '시작하기' }).click();
  await page.getByRole('tab', { name: '설정' }).click();
  const box = page.getByRole('region', { name: '함께 쓰기' });
  await box.getByLabel('웹 앱 주소').fill(`https://script.google.com/macros/s/${FAKE_ID}/exec`);
  await box.getByLabel('새 접속 코드').fill('abc1');
  await box.getByRole('button', { name: '공유 링크 만들기' }).click();
  await expect(box.getByRole('alert')).toHaveText('접속 코드는 5자 이상이어야 합니다.');
  await box.getByLabel('새 접속 코드').fill('abc123');
  await box.getByRole('button', { name: '공유 링크 만들기' }).click();
  const link = box.getByTestId('shared-link');
  await expect(link).toHaveText(`https://whdtlr4979-commits.github.io/bongsa/?s=${FAKE_ID}`);
  await expect(box.getByRole('button', { name: '링크 복사' })).toBeVisible();
  expect(await link.textContent()).not.toContain('abc123');
  expect(gas.handle({ code: 'abc123', action: 'check' }).ok).toBe(true);
});

test('처음 들어가기: 틀린 코드는 거절, 맞으면 학년도·명렬표·확인서를 올리고 다른 선생님도 같은 기록을 본다', async ({ browser }) => {
  const gas = newFakeGas('abc123');
  const a = await teacher(browser, gas);
  await enterShared(a.page, 'zzz999');
  await expect(a.page.getByRole('alert')).toHaveText('접속 코드가 맞지 않습니다.');
  await a.page.getByLabel('접속 코드').fill('abc123');
  await a.page.getByRole('button', { name: '들어가기' }).click();
  await expect(a.page.getByText('기록은 설치한 선생님 구글 드라이브에 저장되며 접속 코드를 아는 사람만 볼 수 있습니다.')).toBeVisible();
  await a.page.getByLabel('학년도').fill('2026');
  await a.page.getByRole('button', { name: '시작하기' }).click();
  await expect(a.page.getByText('함께 쓰기', { exact: true }).first()).toBeVisible();
  await a.page.getByLabel('명렬표 파일').setInputFiles({ name: '명렬표.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: (await import('../fixtures/make-synthetic')).makeSyntheticRosterXlsx(c3) });
  await expect(a.page.getByText('학생 12명을 불러왔습니다')).toBeVisible();
  await uploadPdfs(a.page, [{ name: 'a.pdf', buffer: await makeSyntheticPdf(browser, 2, c3) }]);
  await expect(a.page.getByRole('row').filter({ hasText: 'a.pdf' })).toContainText('완료 (학생 12명');
  await a.page.getByRole('button', { name: '검토 시작' }).click();
  await a.page.getByRole('button', { name: '확인 완료' }).click();
  await expect(a.page.getByRole('heading', { name: '확인서 목록' })).toBeVisible();
  expect(a.blocked).toEqual([]);

  const b = await teacher(browser, gas);
  await enterShared(b.page, 'abc123');
  await expect(studentRows(b.page)).toHaveCount(12);
  await b.page.getByRole('tab', { name: '확인서 목록' }).click();
  await expect(b.page.getByRole('table').locator('tbody tr')).toHaveCount(1);
  expect(b.blocked).toEqual([]);
});

test('두 선생님이 같은 확인서를 고치면 뒤에 저장한 사람에게 충돌을 알리고, 새로 불러오면 앞사람 내용이 보인다', async ({ browser }) => {
  const { gas } = seeded();
  const a = await teacher(browser, gas), b = await teacher(browser, gas);
  await enterShared(a.page, 'abc123');
  await enterShared(b.page, 'abc123');
  await openSeed(a.page);
  await openSeed(b.page);
  await a.page.getByLabel('1행 인정시간', { exact: true }).fill('3');
  await a.page.getByRole('button', { name: '확인 완료' }).click();
  await expect(a.page.getByRole('heading', { name: '확인서 목록' })).toBeVisible();
  await b.page.getByLabel('2행 인정시간', { exact: true }).fill('5');
  await b.page.getByRole('button', { name: '확인 완료' }).click();
  const alert = b.page.getByRole('alert').filter({ hasText: '다른 선생님이' });
  await expect(alert).toHaveText(/다른 선생님이 먼저 이 확인서를 고쳤습니다\. 새로 불러오면 내가 고친 내용은 사라집니다\./);
  await expect(b.page.getByLabel('2행 인정시간', { exact: true })).toHaveValue('5');
  await alert.getByRole('button', { name: '새로 불러오기' }).click();
  await expect(b.page.getByLabel('1행 인정시간', { exact: true })).toHaveValue('3');
  await expect(b.page.getByLabel('2행 인정시간', { exact: true })).toHaveValue('2');
});

test('같은 확인서를 다른 선생님이 고친 뒤 지우려 하면 충돌을 알리고 목록을 새로 받는다', async ({ browser }) => {
  const { gas, cert } = seeded();
  const a = await teacher(browser, gas);
  await enterShared(a.page, 'abc123');
  await a.page.getByRole('tab', { name: '확인서 목록' }).click();
  await expect(a.page.getByRole('row').filter({ hasText: '검토 중' })).toHaveCount(1);
  await a.page.waitForLoadState('networkidle'); // 탭을 바꿀 때 받는 목록이 다 온 뒤에 다른 선생님이 고친다
  ok(gas, 'abc123', 'saveCert', { ...cert, status: 'done' });
  await a.page.getByRole('button', { name: '삭제' }).click();
  await expect(a.page.getByRole('alert')).toContainText('다른 선생님이 먼저 이 확인서를 고쳤습니다.');
  await expect(a.page.getByRole('row').filter({ hasText: '확인 완료' })).toHaveCount(1);
});

test('검토 중에 다른 선생님이 코드를 바꾸면 저장할 때 코드 창이 뜨고, 고친 내용은 남아 새 코드로 다시 저장된다', async ({ browser }) => {
  const { gas } = seeded();
  const a = await teacher(browser, gas), b = await teacher(browser, gas);
  await enterShared(a.page, 'abc123');
  await enterShared(b.page, 'abc123');
  await openSeed(b.page);
  await b.page.getByLabel('1행 인정시간', { exact: true }).fill('4');

  await a.page.getByRole('tab', { name: '설정' }).click();
  const box = a.page.getByRole('region', { name: '함께 쓰기' });
  await box.getByLabel('지금 접속 코드').fill('abc123');
  await box.getByLabel('새 접속 코드').fill('qwe456');
  await box.getByRole('button', { name: '접속 코드 바꾸기' }).click();
  await expect(box.getByRole('status')).toContainText('접속 코드를 바꿨습니다');

  await b.page.getByRole('button', { name: '확인 완료' }).click();
  const gate = b.page.getByRole('dialog', { name: '봉사활동 모아보기 · 함께 쓰기' });
  await expect(gate).toBeVisible();
  await expect(b.page.getByLabel('1행 인정시간', { exact: true })).toHaveValue('4');
  await gate.getByLabel('접속 코드').fill('qwe456');
  await gate.getByRole('button', { name: '들어가기' }).click();
  await expect(gate).toBeHidden();
  await b.page.getByRole('button', { name: '확인 완료' }).click();
  await expect(b.page.getByRole('heading', { name: '확인서 목록' })).toBeVisible();
  expect(ok(gas, 'qwe456', 'getCert', 'seed-1').participants[0].hours).toBe(4);
});

test('올리는 중 저장이 끊기면 그 파일만 저장 실패로 표시하고 다음 파일은 계속한다', async ({ browser }) => {
  const { gas } = seeded();
  const a = await teacher(browser, gas);
  await enterShared(a.page, 'abc123');
  gas.failNext.set('saveCert', 1);
  const pdf = await makeSyntheticPdf(browser, 2, c3);
  await uploadPdfs(a.page, [{ name: 'a.pdf', buffer: pdf }, { name: 'b.pdf', buffer: pdf }]);
  await expect(a.page.getByRole('row').filter({ hasText: 'a.pdf' })).toContainText('저장 실패: 기록 창구에 연결하지 못했습니다');
  await expect(a.page.getByRole('row').filter({ hasText: 'b.pdf' })).toContainText('완료 (학생 12명');
  expect(ok(gas, 'abc123', 'listCerts', 2026)).toHaveLength(2);
});

test('혼자 쓰던 백업을 함께 쓰는 기록으로 불러오면 한 번 더 묻고, 진행을 보이며, 합계가 같다', async ({ browser, page }) => {
  await setupYear(page, c3);
  await manualCert(page, { content: '교내 정화', date: '2026-04-01', rows: [[c3[0].id, 2], [c3[1].id, 3]], done: true });
  await manualCert(page, { content: '캠페인', date: '2026-05-01', rows: [[c3[0].id, 1]], done: true });
  await page.getByRole('tab', { name: '학생별 보기' }).click();
  const before = await studentRows(page).allTextContents();
  await page.getByRole('tab', { name: '설정' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '백업 저장' }).click()]);
  const backup = await download.path();

  const { gas } = seeded();
  const a = await teacher(browser, gas);
  await enterShared(a.page, 'abc123');
  await a.page.getByRole('tab', { name: '설정' }).click();
  const asked: string[] = [];
  a.page.removeAllListeners('dialog');
  a.page.on('dialog', (d) => { asked.push(d.message()); d.accept(); });
  // 불러오기가 끝나면 학생별 보기로 넘어가므로, 진행 표시가 바뀔 때마다 적어 둔다.
  await a.page.evaluate(() => {
    const seen: string[] = ((window as unknown as { __progress: string[] }).__progress = []);
    new MutationObserver(() => {
      const t = document.querySelector('[data-testid="backup-progress"]')?.textContent;
      if (t && seen.at(-1) !== t) seen.push(t);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await a.page.getByLabel('백업 파일').setInputFiles(backup);
  await expect(studentRows(a.page).first()).toBeVisible();
  expect(asked).toEqual(['2026학년도 함께 쓰는 기록을 백업 내용으로 바꿀까요? 다른 선생님들의 기록도 모두 바뀝니다.']);
  expect((await a.page.evaluate(() => (window as unknown as { __progress: string[] }).__progress)).at(-1)).toBe('3/3');
  // 불러온 뒤 목록을 새로 받는 동안 잠깐 이전 합계가 보일 수 있어, 같아질 때까지 기다린다.
  await expect(studentRows(a.page)).toHaveText(before);
  expect(ok(gas, 'abc123', 'listCerts', 2026)).toHaveLength(2);
});

test('백업 불러오기가 중간에 끊기면 어디서 멈췄는지 보이고, 다시 불러오면 처음부터 깨끗이 된다', async ({ browser, page }) => {
  await setupYear(page, c3);
  await manualCert(page, { content: '교내 정화', date: '2026-04-01', rows: [[c3[0].id, 2]], done: true });
  await manualCert(page, { content: '캠페인', date: '2026-05-01', rows: [[c3[0].id, 1]], done: true });
  await page.getByRole('tab', { name: '설정' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '백업 저장' }).click()]);
  const backup = await download.path();

  const { gas } = seeded();
  const a = await teacher(browser, gas);
  await enterShared(a.page, 'abc123');
  await a.page.getByRole('tab', { name: '설정' }).click();
  gas.failNext.set('saveCert', 1);
  // 학년도 다음 확인서 첫 장을 보내다 끊긴다
  await a.page.getByLabel('백업 파일').setInputFiles(backup);
  const hit = a.page.getByRole('alert');
  await expect(hit).toContainText('기록 창구에 연결하지 못했습니다');
  await expect(hit).toContainText('1/3에서 멈췄습니다');
  await a.page.getByLabel('백업 파일').setInputFiles(backup);
  await expect(studentRows(a.page).first()).toBeVisible();
  expect(ok(gas, 'abc123', 'listCerts', 2026).map((c: { header: { content: string } }) => c.header.content).sort()).toEqual(['교내 정화', '캠페인']);
});

test('기억하기: 고르지 않으면 이 탭만, 고르면 이 컴퓨터에 남고, 나가기를 누르면 다시 코드 화면', async ({ browser }) => {
  const { gas } = seeded();
  const a = await teacher(browser, gas);
  await enterShared(a.page, 'abc123');
  await expect(studentRows(a.page)).toHaveCount(12);
  await a.page.reload();
  await expect(studentRows(a.page)).toHaveCount(12);
  await expect(a.page.getByLabel('접속 코드')).toHaveCount(0);
  const tab2 = await a.ctx.newPage();
  await fakeAppsScript(tab2, gas);
  await tab2.goto(appUrl(`?s=${FAKE_ID}`));
  await expect(tab2.getByLabel('접속 코드')).toBeVisible();

  const b = await teacher(browser, gas);
  await enterShared(b.page, 'abc123', true);
  await expect(studentRows(b.page)).toHaveCount(12);
  const bTab2 = await b.ctx.newPage();
  await fakeAppsScript(bTab2, gas);
  await bTab2.goto(appUrl(`?s=${FAKE_ID}`));
  await expect(studentRows(bTab2)).toHaveCount(12);
  await bTab2.getByRole('tab', { name: '설정' }).click();
  await bTab2.getByRole('button', { name: '이 컴퓨터에서 나가기' }).click();
  await expect(bTab2.getByLabel('접속 코드')).toBeVisible();
  await bTab2.reload();
  await expect(bTab2.getByLabel('접속 코드')).toBeVisible();
});

test('틀린 시도가 너무 많아 잠기면 코드 화면에 잠시 뒤 다시 시도하라고 알린다', async ({ browser }) => {
  const { gas } = seeded();
  for (let i = 0; i < 30; i++) gas.handle({ code: 'wrong1', action: 'check' });
  const a = await teacher(browser, gas);
  await enterShared(a.page, 'abc123');
  await expect(a.page.getByRole('alert')).toHaveText('잠시 뒤 다시 시도해 주세요.');
});

test('코드 화면에서 혼자 쓰기로 열 수 있다', async ({ browser }) => {
  const { gas } = seeded();
  const a = await teacher(browser, gas);
  await a.page.goto(appUrl(`?s=${FAKE_ID}`));
  await a.page.getByRole('link', { name: '혼자 쓰기로 열기' }).click();
  await expect(a.page.getByText('모든 기록은 이 컴퓨터에만 저장됩니다.')).toBeVisible();
  expect(a.blocked).toEqual([]);
});
