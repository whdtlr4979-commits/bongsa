// dist/ocr-src.js 생성: tesseract 코어(wasm 내장) + 워커 + 한국어·영어 데이터를 문자열 하나로 묶는다.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = path.dirname(new URL(import.meta.url).pathname);
const pkgDir = (name) => path.dirname(require.resolve(`${name}/package.json`));

const core = fs.readFileSync(path.join(pkgDir('tesseract.js-core'), 'tesseract-core-simd-lstm.wasm.js'), 'utf8');
const worker = fs.readFileSync(path.join(pkgDir('tesseract.js'), 'dist/worker.min.js'), 'utf8');
const lang = (code) =>
  fs.readFileSync(path.join(pkgDir(`@tesseract.js-data/${code}`), '4.0.0_best_int', `${code}.traineddata.gz`)).toString('base64');
const shim = fs.readFileSync(path.join(root, 'ocr-worker-shim.js'), 'utf8');

const src = [
  'self.__LANG=' + JSON.stringify({ kor: lang('kor'), eng: lang('eng') }) + ';',
  shim,
  core,
  ';self.TesseractCore=TesseractCore;',
  worker,
].join('\n');

const out = path.join(root, '..', 'dist', 'ocr-src.js');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, 'window.__OCR_WORKER_SRC=' + JSON.stringify(src) + ';');
console.log('ocr-src.js', (fs.statSync(out).size / 1e6).toFixed(1), 'MB');
