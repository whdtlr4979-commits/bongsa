import { splitId, isValidIdShape } from '../domain/ids';

/** 원본 쪽 그림(JPEG)을 그대로 넣어 PDF를 만든다. 바깥 라이브러리·서비스 없이 브라우저 안에서 끝난다. */

export interface JpegPage { jpeg: Uint8Array; width: number; height: number }

const A4_WIDTH = 595.28; // pt

/** JPEG 머리(SOF)에서 실제 픽셀 크기와 색 성분 수를 읽는다. 못 읽으면 null. */
function jpegInfo(b: Uint8Array): { width: number; height: number; components: number } | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const marker = b[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const len = (b[i + 2] << 8) | b[i + 3];
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) return { height: (b[i + 5] << 8) | b[i + 6], width: (b[i + 7] << 8) | b[i + 8], components: b[i + 9] };
    i += 2 + len;
  }
  return null;
}

const num = (n: number) => (Math.round(n * 100) / 100).toString();

export function jpegPagesToPdf(pages: JpegPage[]): Uint8Array<ArrayBuffer> {
  if (pages.length === 0) throw new Error('원본 쪽이 없습니다.');
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let size = 0;
  const push = (part: Uint8Array | string) => { const u = typeof part === 'string' ? enc.encode(part) : part; chunks.push(u); size += u.length; };
  const obj = (n: number, body: string) => { offsets[n] = size; push(`${n} 0 obj\n${body}\nendobj\n`); };

  // 1: 목록, 2: 쪽 묶음, 그 뒤로 쪽마다 [쪽, 그림, 그리기] 3개씩
  const pageNo = (i: number) => 3 + i * 3;
  push('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // 그림(이진 자료)이 들어 있다는 표시
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${pageNo(i)} 0 R`).join(' ')}] >>`);
  pages.forEach((p, i) => {
    const info = jpegInfo(p.jpeg);
    const w = info?.width ?? p.width;
    const h = info?.height ?? p.height;
    const cs = info?.components === 1 ? '/DeviceGray' : info?.components === 4 ? '/DeviceCMYK' : '/DeviceRGB';
    const pw = A4_WIDTH;
    const ph = A4_WIDTH * (h / w);
    const n = pageNo(i);
    obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(pw)} ${num(ph)}] /Resources << /XObject << /Im0 ${n + 1} 0 R >> >> /Contents ${n + 2} 0 R >>`);
    offsets[n + 1] = size;
    push(`${n + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace ${cs} /BitsPerComponent 8 /Filter /DCTDecode${info?.components === 4 ? ' /Decode [1 0 1 0 1 0 1 0]' : ''} /Length ${p.jpeg.length} >>\nstream\n`);
    push(p.jpeg);
    push('\nendstream\nendobj\n');
    const draw = `q ${num(pw)} 0 0 ${num(ph)} 0 0 cm /Im0 Do Q`;
    obj(n + 2, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  });

  const count = 3 + pages.length * 3;
  const xref = size;
  let table = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let n = 1; n < count; n++) table += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
  push(`${table}trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

/** 내려받을 PDF 이름: 봉사활동확인서_시작일_내용_반.pdf (파일 이름에 못 쓰는 글자는 _로) */
export function originalPdfName(startDate: string | null, content: string, label: string): string {
  const clean = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim();
  const body = Array.from(clean(content) || '내용없음').slice(0, 40).join('');
  return `봉사활동확인서_${startDate ?? '날짜없음'}_${body}_${clean(label)}.pdf`;
}

/** 확인서에 든 학생들의 반으로 이름 붙이기: 「3반·4반 확인서」, 학년이 여럿이면 「1학년 3반·2학년 1반 확인서」 */
export function certLabel(studentIds: string[]): string {
  const keys = new Map<string, { grade: number; cls: number }>();
  for (const id of studentIds.filter(isValidIdShape)) {
    const { grade, cls } = splitId(id);
    keys.set(`${grade}|${String(cls).padStart(2, '0')}`, { grade, cls });
  }
  const list = [...keys.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v);
  if (list.length === 0) return '확인서';
  const manyGrades = new Set(list.map((c) => c.grade)).size > 1;
  return list.map((c) => (manyGrades ? `${c.grade}학년 ${c.cls}반` : `${c.cls}반`)).join('·') + ' 확인서';
}
