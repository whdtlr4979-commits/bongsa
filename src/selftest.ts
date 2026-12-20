// 자동 시험용 진입점(?selftest=...). 실제 사용 화면에서는 쓰이지 않는다.
import { createOcr } from './ocr/engine';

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
    }
  } catch (e) {
    window.__SELFTEST = 'ERR:' + (e instanceof Error ? e.message : String(e));
  }
}
