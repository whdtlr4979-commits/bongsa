import { createOcr, type Ocr } from './engine';

let shared: Promise<Ocr> | null = null;
/** OCR 엔진은 한 번만 만들어 계속 쓴다(만드는 데 몇 초 걸림). */
export function getOcr(): Promise<Ocr> {
  shared ??= createOcr().catch((e) => { shared = null; throw e; });
  return shared;
}
