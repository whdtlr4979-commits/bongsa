import Tesseract from 'tesseract.js';

export interface BBox { x0: number; y0: number; x1: number; y1: number }
export interface OcrWord { text: string; conf: number; bbox: BBox }
export interface OcrResult { text: string; words: OcrWord[]; lines: { text: string; bbox: BBox }[] }
export interface OcrOptions { psm?: number; whitelist?: string }
export interface Ocr {
  recognize(img: HTMLCanvasElement | ImageBitmap, opts?: OcrOptions): Promise<OcrResult>;
  terminate(): Promise<void>;
}

declare global {
  interface Window { __OCR_WORKER_SRC?: string }
}

/** 네트워크 없이 동작하는 OCR 엔진을 만든다. ocr-src.js가 먼저 로드되어 있어야 한다. */
export async function createOcr(): Promise<Ocr> {
  const src = window.__OCR_WORKER_SRC;
  if (!src) throw new Error('OCR 엔진 파일(ocr-src.js)을 찾을 수 없습니다. index.html과 같은 폴더에 있어야 합니다.');
  const workerPath = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
  const worker = await Tesseract.createWorker('kor+eng', 1, {
    workerPath,
    workerBlobURL: false,
    cacheMethod: 'none',
    corePath: 'inline.js',
    langPath: 'https://offline-lang',
  });

  return {
    async recognize(img, opts = {}) {
      await worker.setParameters({
        tessedit_pageseg_mode: String(opts.psm ?? 4) as any,
        tessedit_char_whitelist: opts.whitelist ?? '',
        preserve_interword_spaces: '1',
      });
      const r = await worker.recognize(img as any, {}, { text: true, blocks: true });
      const words: OcrWord[] = [];
      const lines: OcrResult['lines'] = [];
      for (const block of r.data.blocks ?? []) {
        for (const para of block.paragraphs) {
          for (const line of para.lines) {
            lines.push({ text: line.text.trim(), bbox: line.bbox });
            for (const w of line.words) words.push({ text: w.text, conf: w.confidence, bbox: w.bbox });
          }
        }
      }
      return { text: r.data.text, words, lines };
    },
    async terminate() {
      await worker.terminate();
      URL.revokeObjectURL(workerPath);
    },
  };
}
