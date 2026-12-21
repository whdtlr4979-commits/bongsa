import { test, expect, type Page } from '@playwright/test';
import { appUrl, setupYear, manualCert, newFakeGas, fakeAppsScript, FAKE_ID } from './helpers';
import { fakeStudents } from '../fixtures/make-synthetic';

const c3 = fakeStudents(1, 3, 12, 2);
const SPACES = [0, 4, 8, 12, 16, 24, 32, 48];

/** 지금 화면의 규격 위반을 모두 모아 돌려준다(빈 배열이면 통과). */
async function violations(page: Page): Promise<string[]> {
  return page.evaluate((spaces) => {
    const out: string[] = [];
    const name = (el: Element) => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${[...el.classList].map((c) => '.' + c).join('')}「${(el.textContent ?? '').trim().slice(0, 12)}」`;
    const visible = (el: Element) => (el as HTMLElement).checkVisibility?.() && el.getBoundingClientRect().width > 0;
    const body = getComputedStyle(document.body);
    // 참고 앱(특기사항 모음)과 같은 글자·색
    if (body.fontSize !== '14px') out.push(`body font-size ${body.fontSize}`);
    if (Math.abs(parseFloat(body.lineHeight) - 21) > 0.05) out.push(`body line-height ${body.lineHeight}`);
    if (!body.fontFamily.startsWith('"Pretendard Variable"')) out.push(`body font-family ${body.fontFamily}`);
    if (body.backgroundColor !== 'rgb(245, 246, 248)') out.push(`body background ${body.backgroundColor}`);
    for (const el of document.querySelectorAll('button.primary')) {
      if (visible(el) && getComputedStyle(el).backgroundColor !== 'rgb(8, 122, 64)') out.push(`primary 색 ${getComputedStyle(el).backgroundColor} ${name(el)}`);
    }

    const controls = document.querySelectorAll('button, select, input:not([type]), input[type=text], input[type=number], input[type=date], input[type=search], input[type=password]');
    for (const el of controls) {
      if (!visible(el) || el.getAttribute('role') === 'tab') continue; // 탭은 위쪽 막대 높이를 따른다
      const h = Math.round(el.getBoundingClientRect().height);
      const want = el.classList.contains('compact') ? 30 : el.classList.contains('lg') ? 44 : el.classList.contains('stu') ? 40 : 36;
      if (h !== want) out.push(`높이 ${h}px(기대 ${want}) ${name(el)}`);
    }

    const panels = [...document.querySelectorAll('.panel')].filter(visible);
    for (const p of panels) {
      const cs = getComputedStyle(p);
      for (const side of ['Top', 'Right', 'Bottom', 'Left'] as const) {
        const v = cs[`padding${side}`];
        if (v !== '24px') out.push(`panel padding${side} ${v} ${name(p)}`);
      }
      for (const el of [p, ...p.querySelectorAll('*')]) {
        if (!visible(el)) continue;
        const s = getComputedStyle(el);
        for (const prop of ['marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'rowGap', 'columnGap'] as const) {
          const v = s[prop];
          if (v === 'normal') continue;
          const n = Math.round(parseFloat(v) * 100) / 100;
          if (!spaces.includes(n)) out.push(`${prop} ${v} ${name(el)}`);
        }
      }
    }
    const gaps = new Set<number>();
    for (const p of panels) {
      const next = p.nextElementSibling;
      if (next && next.classList.contains('panel') && visible(next)) gaps.add(Math.round(next.getBoundingClientRect().top - p.getBoundingClientRect().bottom));
    }
    if (gaps.size > 1) out.push(`panel 사이 간격이 다름: ${[...gaps].join(', ')}`);
    for (const g of gaps) if (g !== 24) out.push(`panel 사이 간격 ${g}px`);
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`가로로 넘침 ${document.documentElement.scrollWidth}>${innerWidth}`);
    return out;
  }, SPACES);
}

test('모든 화면의 간격·글자·버튼 높이가 규격과 같다', async ({ page }) => {
  await setupYear(page, c3);
  await manualCert(page, { content: '교내 정화', date: '2026-04-01', rows: [[c3[0].id, 2], [c3[1].id, 3]], done: true });
  page.on('dialog', (d) => d.accept().catch(() => {})); // manualCert가 남긴 once 처리기와 겹칠 수 있다
  const screens: [string, () => Promise<void>][] = [
    ['학생별 보기', async () => { await page.getByRole('tab', { name: '학생별 보기' }).click(); await expect(page.getByRole('table', { name: '학생별 봉사시간' })).toBeVisible(); }],
    ['학생 한 명', async () => { await page.getByRole('table', { name: '학생별 봉사시간' }).locator('tbody tr').first().click(); }],
    ['활동별 보기', async () => { await page.getByRole('tab', { name: '활동별 보기' }).click(); await page.getByRole('complementary', { name: '활동 목록' }).locator('button.stu').first().click(); await expect(page.getByRole('region', { name: /반$/ }).first()).toBeVisible(); }],
    ['확인서 목록', async () => { await page.getByRole('tab', { name: '확인서 목록' }).click(); await expect(page.getByRole('heading', { name: '확인서 목록' })).toBeVisible(); }],
    ['확인서 올리기', async () => { await page.getByRole('tab', { name: '확인서 올리기' }).click(); await expect(page.getByRole('heading', { name: '확인서 올리기' })).toBeVisible(); }],
    ['설정', async () => { await page.getByRole('tab', { name: '설정' }).click(); await expect(page.getByRole('heading', { name: '함께 쓰기' })).toBeVisible(); }],
    ['검토(직접 입력)', async () => {
      await page.getByRole('tab', { name: '확인서 목록' }).click();
      await page.getByRole('button', { name: '직접 입력' }).click();
      await page.getByRole('button', { name: '행 추가' }).click();
      await page.getByRole('button', { name: '학년·반 일괄 추가' }).click();
    }],
    ['검토(저장된 확인서)', async () => {
      await page.getByRole('tab', { name: '확인서 목록' }).click();
      await page.getByRole('button', { name: '열기' }).first().click();
      await page.getByLabel('1행 학번', { exact: true }).fill('10399');
    }],
  ];
  const all: string[] = [];
  for (const width of [1280, 768]) {
    await page.setViewportSize({ width, height: 800 });
    for (const [label, open] of screens) {
      await open();
      all.push(...(await violations(page)).map((v) => `[${width} ${label}] ${v}`));
    }
  }
  const gas = newFakeGas('abc123');
  await fakeAppsScript(page, gas);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(appUrl(`?s=${FAKE_ID}`));
  await expect(page.getByLabel('접속 코드')).toBeVisible();
  all.push(...(await violations(page)).map((v) => `[코드 화면] ${v}`));
  expect([...new Set(all)]).toEqual([]);
});

test('주요 버튼은 화면마다 하나뿐이다', async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  await setupYear(page, c3);
  for (const tab of ['학생별 보기', '활동별 보기', '확인서 목록', '확인서 올리기', '설정']) {
    await page.getByRole('tab', { name: tab }).click();
    expect(await page.locator('button.primary:visible').count(), tab).toBeLessThanOrEqual(1);
  }
});
