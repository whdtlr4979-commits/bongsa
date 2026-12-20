import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { unzipSync } from 'fflate';
import * as XLSX from 'xlsx';
import { blockNetwork } from './helpers';
import { fakeStudents, makeSyntheticPdf, makeSyntheticRosterXlsx } from '../fixtures/make-synthetic';

const ZIP = path.resolve(process.cwd(), '봉사활동모아보기.zip');

test('배포 zip을 풀어 처음부터 끝까지: 명렬표 → 확인서 3장 → 검토 → 합계 → 엑셀', async ({ page, browser }) => {
  // 1) zip 풀기: 세 파일만 들어 있어야 한다
  expect(fs.existsSync(ZIP), 'npm run package 먼저').toBe(true);
  const files = unzipSync(fs.readFileSync(ZIP));
  expect(Object.keys(files).sort()).toEqual(['index.html', 'ocr-src.js', '사용설명서.html']);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vh-zip-'));
  for (const [name, data] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), data);
  expect(new TextDecoder().decode(files['사용설명서.html'])).toContain('외부로 전송되지 않습니다');

  // 2) 가짜 학생: 1-3반 12명(2시간, 모양 2), 2-4반 10명(4시간, 모양 1), 1-5반 8명(명단 없는 확인서 → 일괄 추가 3시간)
  const a = fakeStudents(1, 3, 12, 2);
  const b = fakeStudents(2, 4, 10, 4);
  const c = fakeStudents(1, 5, 8, 3);
  const expected = new Map([...a, ...b, ...c].map((s) => [s.id, s.hours]));

  const blocked = await blockNetwork(page);
  await page.goto(`file://${dir}/index.html`);
  await page.getByLabel('학년도').fill('2026');
  await page.getByRole('button', { name: '시작하기' }).click();
  await page.getByLabel('명렬표 파일').setInputFiles({ name: '명렬표.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: makeSyntheticRosterXlsx([...a, ...b, ...c]) });
  await expect(page.getByText('학생 30명을 불러왔습니다')).toBeVisible();

  await page.getByRole('tab', { name: '확인서 올리기' }).click();
  await page.getByLabel('확인서 PDF 파일').setInputFiles([
    { name: '모양2.pdf', mimeType: 'application/pdf', buffer: await makeSyntheticPdf(browser, 2, a) },
    { name: '모양1.pdf', mimeType: 'application/pdf', buffer: await makeSyntheticPdf(browser, 1, b) },
    { name: '후면참고.pdf', mimeType: 'application/pdf', buffer: await makeSyntheticPdf(browser, 2, [], { rosterNote: true }) },
  ]);
  for (const n of ['모양2.pdf', '모양1.pdf', '후면참고.pdf']) {
    await expect(page.getByRole('row').filter({ hasText: n })).toContainText('완료', { timeout: 150_000 });
  }

  // 3) 검토: 차례로 확인 완료. 명단이 빈 확인서는 학년·반 일괄 추가.
  await page.getByRole('button', { name: '검토 시작' }).click();
  page.on('dialog', (d) => d.accept());
  const reviewed: string[] = [];
  for (let i = 0; i < 3; i++) {
    await expect(page.getByRole('heading', { name: '확인서 검토' })).toBeVisible();
    // 앞 확인서를 저장한 뒤 다음 확인서가 실제로 열릴 때까지 기다린다
    const file = page.getByTestId('review-file');
    await expect(file).not.toHaveText(new RegExp(`^(${reviewed.map((f) => f.replace('.', '\\.')).join('|') || '$^'})$`));
    reviewed.push((await file.textContent())!);
    const body = page.getByRole('table', { name: '참여자 명단' }).locator('tbody tr');
    if (await body.count() === 0) {
      await page.getByRole('button', { name: '학년·반 일괄 추가' }).click();
      await page.getByLabel('추가할 학년').selectOption('1');
      await page.getByLabel('추가할 반').selectOption('5');
      await page.getByLabel('추가할 인정시간').fill('3');
      await page.getByRole('button', { name: '명단에 추가' }).click();
      await expect(body).toHaveCount(8);
    }
    await page.getByRole('button', { name: '확인 완료' }).click();
  }
  await expect(page.getByRole('heading', { name: '확인서 목록' })).toBeVisible();
  expect(reviewed.sort()).toEqual(['모양1.pdf', '모양2.pdf', '후면참고.pdf']);
  await expect(page.getByText('검토 중', { exact: true })).toHaveCount(0);
  await expect(page.getByText('확인 완료', { exact: true })).toHaveCount(3);

  // 4) 학생별 합계가 정답과 같다
  await page.getByRole('tab', { name: '학생별 보기' }).click();
  const table = page.getByRole('table', { name: '학생별 봉사시간' });
  await expect(table.locator('tbody tr')).toHaveCount(30);
  const got = await table.locator('tbody tr').evaluateAll((trs) => trs.map((tr) => [tr.children[0].textContent, Number(tr.children[3].textContent)] as [string, number]));
  expect(new Map(got)).toEqual(expected);

  // 5) 엑셀
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: '엑셀로 내보내기' }).click();
  const wb = XLSX.read(fs.readFileSync(await (await dl).path()));
  const sums = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets['학생별 합계'], { header: 1 }).slice(1) as [string, string, number, number][];
  expect(new Map(sums.map((r) => [r[0], r[3]]))).toEqual(expected);
  expect(XLSX.utils.sheet_to_json(wb.Sheets['활동 내역'])).toHaveLength(30);

  expect(blocked).toEqual([]);
  fs.rmSync(dir, { recursive: true, force: true });
});
