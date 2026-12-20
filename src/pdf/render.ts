import * as pdfjs from 'pdfjs-dist';
// 워커 파일을 따로 불러오지 않고(file://에서는 막힘) 같은 스레드에서 pdf.js를 돌린다.
import * as pdfWorker from 'pdfjs-dist/build/pdf.worker.mjs';

// 스캔 PDF의 JBIG2·JPEG2000 이미지 해독기(wasm)를 앱 안에 넣어 둔다(인터넷에서 받지 않음).
import EMBEDDED from 'virtual:pdf-wasm';

(globalThis as any).pdfjsWorker = pdfWorker;

const b64Bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** pdf.js가 해독기 파일을 요청하면 내장 데이터로 답한다. 글꼴·CMap 요청은 거절한다(스캔본에는 필요 없음). */
class EmbeddedBinaryDataFactory {
  constructor(_opts: unknown) {}
  async fetch({ kind, filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    if (kind === 'wasmUrl' && EMBEDDED[filename]) return b64Bytes(EMBEDDED[filename]);
    throw new Error(`오프라인에서는 불러올 수 없는 PDF 자원입니다: ${filename}`);
  }
}

/** PDF 각 쪽을 주어진 dpi로 그린다. 쪽 회전(/Rotate)은 pdf.js가 반영한다. */
export async function renderPdf(data: ArrayBuffer, dpi: number): Promise<{ canvases: HTMLCanvasElement[] }> {
  const task = pdfjs.getDocument({
    data: new Uint8Array(data),
    // 외부 파일을 불러오지 않도록 모든 경로를 비운다.
    BinaryDataFactory: EmbeddedBinaryDataFactory, useWorkerFetch: false,
    useSystemFonts: true, isEvalSupported: false, disableFontFace: true,
  } as any);
  const doc = await task.promise;
  const canvases: HTMLCanvasElement[] = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const viewport = page.getViewport({ scale: dpi / 72 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, canvas, viewport } as any).promise;
      canvases.push(canvas);
      page.cleanup();
    }
  } finally {
    await task.destroy();
  }
  return { canvases };
}

/** 보기용 JPEG(긴 변 2000px, 품질 0.8). */
export async function toViewJpeg(c: HTMLCanvasElement): Promise<{ blob: Blob; width: number; height: number }> {
  const scale = Math.min(1, 2000 / Math.max(c.width, c.height));
  const out = document.createElement('canvas');
  out.width = Math.round(c.width * scale);
  out.height = Math.round(c.height * scale);
  out.getContext('2d')!.drawImage(c, 0, 0, out.width, out.height);
  const blob = await new Promise<Blob>((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error('이미지 변환 실패'))), 'image/jpeg', 0.8));
  return { blob, width: out.width, height: out.height };
}
