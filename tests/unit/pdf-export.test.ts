import { describe, it, expect } from 'vitest';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { jpegPagesToPdf, originalPdfName, certLabel } from '../../src/export/pdf';

// PIL로 만든 작은 JPEG 두 장(세로 40×56, 가로 56×40). 학생 정보 없음.
const J1 = Uint8Array.from(Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAA4ACgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDmaKKK8g/RAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKAP/9k=', 'base64'));
const J2 = Uint8Array.from(Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAoADgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDgKKKK/RDkCiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooA//9k=', 'base64'));
const A4W = 595.28;

describe('jpegPagesToPdf', () => {
  it('쪽마다 한 장씩, A4 너비에 그림 비율대로 PDF를 만든다', async () => {
    const bytes = jpegPagesToPdf([{ jpeg: J1, width: 40, height: 56 }, { jpeg: J2, width: 56, height: 40 }]);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-');
    const doc = await getDocument({ data: bytes.slice() }).promise;
    expect(doc.numPages).toBe(2);
    const p1 = (await doc.getPage(1)).getViewport({ scale: 1 });
    const p2 = (await doc.getPage(2)).getViewport({ scale: 1 });
    expect(p1.width).toBeCloseTo(A4W, 1);
    expect(p1.height).toBeCloseTo(A4W * 56 / 40, 1);
    expect(p2.width).toBeCloseTo(A4W, 1);
    expect(p2.height).toBeCloseTo(A4W * 40 / 56, 1);
    // 각 쪽에 그림이 하나씩 그려진다
    for (const n of [1, 2]) {
      const ops = await (await doc.getPage(n)).getOperatorList();
      expect(ops.fnArray.filter((f: number) => f === OPS.paintImageXObject).length).toBe(1);
    }
  });

  it('목차(xref)의 자리가 각 객체의 시작을 정확히 가리킨다', () => {
    const bytes = jpegPagesToPdf([{ jpeg: J1, width: 40, height: 56 }, { jpeg: J2, width: 56, height: 40 }]);
    const text = new TextDecoder('latin1').decode(bytes);
    const start = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)![1]);
    expect(text.slice(start, start + 4)).toBe('xref');
    const [, first, count] = /^xref\n(\d+) (\d+)\n/.exec(text.slice(start))!.map(Number);
    expect(first).toBe(0);
    const rows = text.slice(start).split('\n').slice(2, 2 + count);
    rows.slice(1).forEach((row, i) => {
      expect(row).toMatch(/^\d{10} 00000 n $/);
      const off = Number(row.slice(0, 10));
      expect(text.slice(off, off + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`);
    });
  });

  it('쪽이 없으면 만들지 않는다', () => {
    expect(() => jpegPagesToPdf([])).toThrow();
  });
});

describe('originalPdfName', () => {
  it('시작일·내용·반으로 이름을 짓고 파일 이름에 못 쓰는 글자는 바꾼다', () => {
    expect(originalPdfName('2026-05-02', '학교 주변 / 환경: 정화?', '3반 확인서')).toBe('봉사활동확인서_2026-05-02_학교 주변 _ 환경_ 정화__3반 확인서.pdf');
  });
  it('날짜가 없으면 날짜 없음으로 쓰고 너무 긴 내용은 줄인다', () => {
    const name = originalPdfName(null, '가'.repeat(100), '1반 확인서');
    expect(name).toBe(`봉사활동확인서_날짜없음_${'가'.repeat(40)}_1반 확인서.pdf`);
  });
});

describe('certLabel', () => {
  it('한 학년이면 반만, 반 순서대로 이어 쓴다', () => {
    expect(certLabel(['10401', '10301', '10302'])).toBe('3반·4반 확인서');
  });
  it('여러 학년이면 학년까지 쓴다', () => {
    expect(certLabel(['20101', '10301'])).toBe('1학년 3반·2학년 1반 확인서');
  });
  it('학생이 없으면 확인서', () => {
    expect(certLabel([])).toBe('확인서');
  });
});
