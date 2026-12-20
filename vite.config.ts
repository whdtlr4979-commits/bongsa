import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import fs from 'node:fs';
import path from 'node:path';

/** pdf.js의 이미지 해독기(wasm)를 base64 문자열로 앱에 넣는다: import wasm from 'virtual:pdf-wasm' */
function pdfWasm(): Plugin {
  const id = 'virtual:pdf-wasm';
  const dir = path.resolve('node_modules/pdfjs-dist/wasm');
  return {
    name: 'pdf-wasm',
    resolveId: (s) => (s === id ? '\0' + id : null),
    load(s) {
      if (s !== '\0' + id) return null;
      const files = ['jbig2.wasm', 'openjpeg.wasm', 'qcms_bg.wasm'];
      const map = Object.fromEntries(files.map((f) => [f, fs.readFileSync(path.join(dir, f)).toString('base64')]));
      return `export default ${JSON.stringify(map)};`;
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [preact(), pdfWasm(), viteSingleFile()],
  build: { target: 'es2022', chunkSizeWarningLimit: 20000 },
});
