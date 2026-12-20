import { test, expect } from '@playwright/test';
import { appUrl, blockNetwork } from './helpers';
import { makeSyntheticPdf, makeSyntheticRosterXlsx, fakeStudents } from '../fixtures/make-synthetic';

test('명렬표 → 확인서 여러 개 올리기 → 새로고침 뒤에도 남음', async ({ page, browser }) => {
  const blocked = await blockNetwork(page);
  const a = fakeStudents(1, 3, 20, 2);
  const b = fakeStudents(2, 4, 20, 4);
  const pdfA = await makeSyntheticPdf(browser, 2, a);
  const pdfB = await makeSyntheticPdf(browser, 1, b.slice(0, 10));

  await page.goto(appUrl());
  await page.getByLabel('학년도').fill('2026');
  await page.getByRole('button', { name: '시작하기' }).click();

  // 명렬표 전에는 확인서를 올릴 수 없다
  await page.getByRole('tab', { name: '확인서 올리기' }).click();
  await expect(page.getByText('먼저 명렬표를 올려 주세요')).toBeVisible();

  await page.getByRole('tab', { name: '설정' }).click();
  await page.getByLabel('명렬표 파일').setInputFiles({ name: '명렬표.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: makeSyntheticRosterXlsx([...a, ...b]) });
  await expect(page.getByText('학생 40명을 불러왔습니다')).toBeVisible();

  await page.getByRole('tab', { name: '확인서 올리기' }).click();
  await page.getByLabel('확인서 PDF 파일').setInputFiles([
    { name: 'a.pdf', mimeType: 'application/pdf', buffer: pdfA },
    { name: '깨진.pdf', mimeType: 'application/pdf', buffer: Buffer.from('이건 PDF가 아닙니다') },
    { name: 'b.pdf', mimeType: 'application/pdf', buffer: pdfB },
  ]);
  const rowOf = (name: string) => page.getByRole('row').filter({ hasText: name });
  await expect(rowOf('깨진.pdf')).toContainText('읽기 실패: PDF 파일이 아니거나 깨진 파일입니다.', { timeout: 120_000 });
  await expect(rowOf('a.pdf')).toContainText('완료', { timeout: 120_000 });
  await expect(rowOf('b.pdf')).toContainText('완료', { timeout: 120_000 });
  await expect(rowOf('a.pdf')).toContainText('학생 20명');

  await page.reload();
  await page.getByRole('tab', { name: '확인서 목록' }).click();
  await expect(page.getByRole('row').filter({ hasText: '검토 중' })).toHaveCount(2);
  expect(blocked).toEqual([]);
});

test('올리는 중에 다른 탭에 갔다 와도 진행 목록이 남고, 끝날 때까지 새로 올릴 수 없다', async ({ page, browser }) => {
  const a = fakeStudents(1, 3, 10, 2);
  const b = fakeStudents(1, 4, 10, 2);
  const [pdfA, pdfB] = [await makeSyntheticPdf(browser, 2, a), await makeSyntheticPdf(browser, 2, b)];
  await page.goto(appUrl());
  await page.getByLabel('학년도').fill('2026');
  await page.getByRole('button', { name: '시작하기' }).click();
  await page.getByLabel('명렬표 파일').setInputFiles({ name: '명렬표.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: makeSyntheticRosterXlsx([...a, ...b]) });
  await page.getByRole('tab', { name: '확인서 올리기' }).click();
  await page.getByLabel('확인서 PDF 파일').setInputFiles([
    { name: 'a.pdf', mimeType: 'application/pdf', buffer: pdfA },
    { name: 'b.pdf', mimeType: 'application/pdf', buffer: pdfB },
  ]);
  await expect(page.getByRole('row').filter({ hasText: 'a.pdf' })).toContainText('읽는 중');
  await page.getByRole('tab', { name: '학생별 보기' }).click();
  await page.getByRole('tab', { name: '확인서 올리기' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'a.pdf' })).toBeVisible();
  await expect(page.getByLabel('확인서 PDF 파일')).toBeDisabled();
  await expect(page.getByRole('row').filter({ hasText: 'b.pdf' })).toContainText('완료', { timeout: 120_000 });
  await expect(page.getByLabel('확인서 PDF 파일')).toBeEnabled();
  await expect(page.getByRole('button', { name: '검토 시작' })).toBeVisible();
});
