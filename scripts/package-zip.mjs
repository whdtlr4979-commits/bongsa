// dist → 봉사활동모아보기.zip (index.html, ocr-src.js, 사용설명서.html). 먼저 npm run build.
import fs from 'node:fs';
import path from 'node:path';
import { zipSync, strToU8 } from 'fflate';
import { marked } from 'marked';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
for (const f of ['index.html', 'ocr-src.js']) {
  if (!fs.existsSync(path.join(dist, f))) { console.error(`dist/${f}가 없습니다. 먼저 npm run build 하세요.`); process.exit(1); }
}

const md = fs.readFileSync(path.join(root, 'docs', '사용설명서.md'), 'utf8');
const guide = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>봉사활동 모아보기 사용 설명서</title>
<link rel="stylesheet" href="./fonts/pretendard.css">
<style>
  body { font-family: "Pretendard Variable", Pretendard, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", "맑은 고딕", sans-serif; color: #1E2530; background: #F5F6F8; margin: 0; line-height: 1.75; letter-spacing: -0.01em; }
  main { max-width: 46rem; margin: 2.5rem auto; background: #fff; border: 1px solid #E4E7EC; border-radius: 12px; padding: 2.5rem 3rem; }
  h1 { font-size: 1.6rem; margin-top: 0; } h2 { font-size: 1.2rem; margin-top: 2.2rem; border-bottom: 1px solid #EEF0F3; padding-bottom: .3rem; }
  a { color: #087A40; }
  code { background: #E8F5EE; color: #087A40; padding: 0 .3em; border-radius: 4px; font-family: inherit; }
  li { margin: .3rem 0; } strong { color: #1E2530; }
  @media print { body { background: #fff; } main { border: 0; margin: 0; padding: 0; } }
</style></head>
<body><main>
${marked.parse(md)}
</main></body></html>
`;

// 사이트에서도 설명서를 볼 수 있게 dist에도 둔다(앱 위쪽 '사용 설명서' 링크).
fs.writeFileSync(path.join(dist, '사용설명서.html'), guide);

const out = path.join(root, '봉사활동모아보기.zip');
const zip = zipSync({
  'index.html': fs.readFileSync(path.join(dist, 'index.html')),
  'ocr-src.js': fs.readFileSync(path.join(dist, 'ocr-src.js')),
  '사용설명서.html': strToU8(guide),
}, { level: 9 });
fs.writeFileSync(out, zip);
console.log(`${path.basename(out)} 만들었습니다 (${(zip.length / 1024 / 1024).toFixed(1)} MB)`);
