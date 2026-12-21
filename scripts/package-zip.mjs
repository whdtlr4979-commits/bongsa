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
<style>
  body { font-family: "Malgun Gothic", "맑은 고딕", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif; color: #1f2a44; background: #f3f5f8; margin: 0; line-height: 1.75; }
  main { max-width: 46rem; margin: 2.5rem auto; background: #fff; border: 1px solid #d9dee8; border-top: 6px solid #1f2a44; padding: 2.5rem 3rem; }
  h1 { font-size: 1.6rem; margin-top: 0; } h2 { font-size: 1.2rem; margin-top: 2.2rem; border-bottom: 1px solid #d9dee8; padding-bottom: .3rem; }
  code { background: #eef2fa; padding: 0 .3em; border-radius: 3px; font-family: inherit; }
  li { margin: .3rem 0; } strong { color: #111a33; }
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
