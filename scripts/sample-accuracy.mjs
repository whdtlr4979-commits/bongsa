// 실제 확인서 인식 정도를 "개수로만" 측정한다. 학번·이름·OCR 원문은 절대 출력하지 않는다.
// 사용: SAMPLES_DIR=/경로 node scripts/sample-accuracy.mjs   (먼저 npm run build)
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const dir = process.env.SAMPLES_DIR;
if (!dir) { console.error('SAMPLES_DIR 환경변수가 필요합니다.'); process.exit(1); }
const files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.pdf')).sort();
const ID = /^[1-3](0[1-9]|1[0-9])(0[1-9]|[1-4][0-9])$/;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto('file://' + path.resolve('dist/index.html') + '?selftest=pipeline');
await page.waitForFunction(() => window.__SELFTEST_API);
for (const [i, f] of files.entries()) {
  const b64 = fs.readFileSync(path.join(dir, f)).toString('base64');
  const t0 = Date.now();
  const r = await page.evaluate(({ b64 }) => window.__SELFTEST_API.processPdfBase64(b64, 'sample.pdf', [], 2026), { b64 });
  const ps = r.draft.participants;
  const unique = new Set(ps.map((p) => p.studentId).filter((id) => ID.test(id)));
  const withHours = ps.filter((p) => p.hours !== null).length;
  const h = r.draft.header;
  const filled = ['category', 'area', 'startDate', 'org', 'place', 'content', 'confirmDate', 'declaredTotal'].filter((k) => h[k] !== null && h[k] !== '');
  console.log(`샘플 ${i + 1}: 쪽 ${r.pageImages}, 명단 행 ${ps.length}, 학번 모양 고유 ${unique.size}, 기재 총인원 ${h.declaredTotal ?? '?'}, 시간 읽은 행 ${withHours}/${ps.length}, 윗부분 채운 칸 ${filled.length}/8 (불확실 ${r.uncertain.length}), ${((Date.now() - t0) / 1000).toFixed(1)}초`);
}
await browser.close();
