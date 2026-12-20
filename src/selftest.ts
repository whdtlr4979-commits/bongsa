// 자동 시험용 진입점(?selftest=...). 실제 사용 화면에서는 쓰이지 않는다.
import { createOcr, type Ocr } from './ocr/engine';
import { processPdf } from './extract/pipeline';

declare global {
  interface Window { __SELFTEST?: unknown; __SELFTEST_API?: Record<string, unknown> }
}

export async function runSelftest(mode: string): Promise<void> {
  try {
    if (mode === '1') {
      const c = document.createElement('canvas');
      c.width = 600; c.height = 120;
      const x = c.getContext('2d')!;
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      x.fillStyle = '#000'; x.font = '40px sans-serif';
      x.fillText('10114 봉사활동 8시간', 10, 70);
      const ocr = await createOcr();
      const r = await ocr.recognize(c);
      await ocr.terminate();
      window.__SELFTEST = r.text;
    } else if (mode === 'pipeline') {
      let ocr: Ocr | null = null;
      window.__SELFTEST_API = {
        async processPdfBase64(b64: string, name: string, known: string[], year: number) {
          ocr ??= await createOcr();
          const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
          const r = await processPdf(new File([bytes], name, { type: 'application/pdf' }), ocr, new Set(known), year);
          return { draft: r.draft, uncertain: r.uncertain, pageImages: r.pageImages.length };
        },
      };
    }
  } catch (e) {
    window.__SELFTEST = 'ERR:' + (e instanceof Error ? e.message : String(e));
  }
}
