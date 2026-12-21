// dist/fonts: Pretendard 가변 글꼴(필요한 글자 묶음만 내려받는 판, SIL OFL 1.1)을 사이트에 함께 둔다.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const web = path.join(path.dirname(require.resolve('pretendard/package.json')), 'dist', 'web', 'variable');
const out = path.join(import.meta.dirname, '..', 'dist', 'fonts');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
fs.copyFileSync(path.join(web, 'pretendardvariable-dynamic-subset.css'), path.join(out, 'pretendard.css'));
fs.cpSync(path.join(web, 'woff2-dynamic-subset'), path.join(out, 'woff2-dynamic-subset'), { recursive: true });
console.log('fonts', fs.readdirSync(path.join(out, 'woff2-dynamic-subset')).length, 'files');
