import { test, expect } from '@playwright/test';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { DIST } from './helpers';

// 웹 주소로 열면 같은 사이트에 둔 Pretendard 글꼴을 쓴다(바깥 글꼴 서버에는 요청하지 않는다).
let server: http.Server;
let base: string;
test.beforeAll(async () => {
  const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
  server = http.createServer((req, res) => {
    const file = path.join(DIST, decodeURIComponent(new URL(req.url!, 'http://x').pathname));
    if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' }).end(fs.readFileSync(file));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = process.env.APP_URL?.replace(/\/?$/, '/') ?? `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});
test.afterAll(() => new Promise<void>((r) => server.close(() => r())));

test('웹 주소로 열면 Pretendard 글꼴을 같은 사이트에서 받아 쓴다', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith(base) && !/^(data|blob):/.test(r.url())) outside.push(r.url()); });
  await page.goto(`${base}index.html?solo=1`);
  await expect(page.getByRole('button', { name: '시작하기' }).or(page.getByRole('tab', { name: '학생별 보기' }))).toBeVisible();
  const loaded = await page.evaluate(async () => {
    const faces = await document.fonts.load('14px "Pretendard Variable"', '봉사');
    return faces.filter((f) => f.status === 'loaded').length;
  });
  expect(loaded).toBeGreaterThan(0);
  expect(outside).toEqual([]);
});
