import type { Certificate, CertHeader, Participant, StudentId } from '../model/types';
import { isValidIdShape } from '../domain/ids';
import type { Ocr, OcrResult, OcrWord } from '../ocr/engine';
import { renderPdf, toViewJpeg } from '../pdf/render';
import { parseHeader } from './header';
import { extractParticipants, flagRows, keepRosterClasses } from './participants';

export type Progress = { page: number; pages: number; stage: 'render' | 'ocr' };
export type Draft = Omit<Certificate, 'id' | 'pageIds' | 'createdAt' | 'updatedAt'>;

const compact = (s: string) => s.replace(/\s+/g, '');
const FOOTER_DATE = /\d{4}\s*년\s*\d{1,2}\s*월\s*\d{1,2}\s*일/;

function medianHeight(words: OcrWord[]): number {
  const hs = words.map((w) => w.bbox.y1 - w.bbox.y0).sort((a, b) => a - b);
  return hs.length ? hs[hs.length >> 1] : 0;
}

function downscale(c: HTMLCanvasElement, f: number): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = Math.round(c.width * f); out.height = Math.round(c.height * f);
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(c, 0, 0, out.width, out.height);
  return out;
}

function upscale(c: HTMLCanvasElement, f: number): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = c.width * f; out.height = c.height * f;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(c, 0, 0, out.width, out.height);
  return out;
}

/** 같은 높이의 단어를 왼쪽→오른쪽으로 이어 한 줄로 만든다(OCR은 표 칸마다 줄을 따로 돌려준다). */
export function wordsToRows(words: OcrWord[]): { text: string; y0: number; y1: number }[] {
  const h = medianHeight(words) || 1;
  const sorted = [...words].sort((a, b) => (a.bbox.y0 + a.bbox.y1) - (b.bbox.y0 + b.bbox.y1));
  const rows: { yc: number; items: OcrWord[] }[] = [];
  for (const w of sorted) {
    const yc = (w.bbox.y0 + w.bbox.y1) / 2;
    const last = rows[rows.length - 1];
    if (last && Math.abs(yc - last.yc) <= h * 0.6) { last.items.push(w); last.yc = (last.yc * (last.items.length - 1) + yc) / last.items.length; }
    else rows.push({ yc, items: [w] });
  }
  return rows.map((r) => {
    const items = r.items.sort((a, b) => a.bbox.x0 - b.bbox.x0);
    // 글자 사이가 좁으면 붙이고(한국어는 음절마다 단어로 나오는 경우가 많다) 넓으면 띄운다.
    let text = '';
    items.forEach((w, i) => { text += (i > 0 && w.bbox.x0 - items[i - 1].bbox.x1 > h * 0.35 ? ' ' : '') + w.text; });
    return { text, y0: Math.min(...items.map((w) => w.bbox.y0)), y1: Math.max(...items.map((w) => w.bbox.y1)) };
  });
}

/** 작은 글씨(단어 높이 중앙값 20px 미만)면 2배로 키워 다시 읽고 좌표를 원래 크기로 되돌린다. */
async function recognizePage(ocr: Ocr, c: HTMLCanvasElement, psm = 4): Promise<OcrResult> {
  const r = await ocr.recognize(c, { psm });
  if (r.words.length === 0 || medianHeight(r.words) >= 20) return r;
  const big = await ocr.recognize(upscale(c, 2), { psm });
  const half = (b: OcrWord['bbox']) => ({ x0: b.x0 / 2, y0: b.y0 / 2, x1: b.x1 / 2, y1: b.y1 / 2 });
  return { text: big.text, words: big.words.map((w) => ({ ...w, bbox: half(w.bbox) })), lines: big.lines.map((l) => ({ ...l, bbox: half(l.bbox) })) };
}

/** 1쪽을 윗부분 / 명단 / 아래(확인 문구·날짜)로 나누는 세로 위치. */
function sections(r: OcrResult, height: number) {
  const rows = wordsToRows(r.words);
  const splitRow = rows.find((l) => /참여자명단|활동참여자|참여자/.test(compact(l.text)));
  const splitY = splitRow ? splitRow.y1 : height * 0.4;
  const footerRow = rows.find((l) => l.y0 > splitY && /위학생|틀림없|확인합니다/.test(compact(l.text)));
  const footerY = footerRow ? footerRow.y0 : Infinity;
  return { rows, splitY, footerY };
}

/**
 * 명단 읽기 설정들. 스캔마다 잘 맞는 해상도·분할 방식이 달라서(실제 샘플에서 학번 31~51개로 차이),
 * 차례로 시도해 가장 많이 맞게 읽힌 결과를 고른다. 기재된 총인원을 다 찾으면 멈춘다.
 */
const ROSTER_VARIANTS = [
  { scale: 0.5, psm: 4 },   // 150dpi
  { scale: 2 / 3, psm: 4 }, // 200dpi
  { scale: 0.5, psm: 6 },   // 150dpi, 한 덩어리로 보기
];

/** PDF 하나(확인서 한 장)를 읽어 검토 전 초안을 만든다. */
export async function processPdf(
  file: File, ocr: Ocr, known: Set<StudentId>, year: number, onProgress: (p: Progress) => void = () => {},
): Promise<{ draft: Draft; pageImages: { blob: Blob; width: number; height: number }[]; uncertain: (keyof CertHeader)[] }> {
  // 300dpi로 그린 뒤 부드럽게 줄인다: 낮은 dpi로 바로 그리면 스캔 이미지가 거칠게 축소되어 인식이 떨어진다.
  const { canvases: hi } = await renderPdf(await file.arrayBuffer(), 300);
  if (hi.length === 0) throw new Error('쪽이 없는 PDF입니다.');
  const pages = hi.length;
  const pageImages: { blob: Blob; width: number; height: number }[] = [];
  for (let i = 0; i < pages; i++) {
    onProgress({ page: i + 1, pages, stage: 'render' });
    pageImages.push(await toViewJpeg(hi[i]));
  }

  // 윗부분 항목은 첫 설정(150dpi)으로 읽는다.
  onProgress({ page: 1, pages, stage: 'ocr' });
  const base = hi.map((c) => downscale(c, ROSTER_VARIANTS[0].scale));
  const first = await recognizePage(ocr, base[0], ROSTER_VARIANTS[0].psm);
  const sec = sections(first, base[0].height);
  const headerLines = sec.rows.filter((l) => l.y1 <= sec.splitY).map((l) => l.text);
  const dateLine = sec.rows.filter((l) => l.y0 >= sec.footerY && FOOTER_DATE.test(l.text)).pop();
  const { header, uncertain } = parseHeader(dateLine ? [...headerLines, dateLine.text] : headerLines, year);
  // "후면 참고" 양식(학년 전체 명단이 뒤에 붙은 경우)은 명단을 읽지 않는다(선생님 결정).
  const backNote = /후면참고|후면\S?참고/.test(compact(first.text));

  const score = (ps: Participant[]) =>
    ps.filter((p) => (known.size > 0 ? p.flag === 'ok' || p.flag === 'no-hours' : isValidIdShape(p.studentId))).length;
  let best: Participant[] = [];
  let bestScore = -1;
  const tried: Participant[][] = [];
  if (!backNote) {
    for (const [vi, v] of ROSTER_VARIANTS.entries()) {
      const canvases = vi === 0 ? base : hi.map((c) => downscale(c, v.scale));
      const r0 = vi === 0 ? first : await recognizePage(ocr, canvases[0], v.psm);
      const s0 = vi === 0 ? sec : sections(r0, canvases[0].height);
      const rosterPages = [{ page: 0, words: r0.words.filter((w) => w.bbox.y0 > s0.splitY && w.bbox.y1 < s0.footerY) }];
      let ps = extractParticipants(rosterPages, known);
      if (ps.length > 0 && pages > 1) {
        for (let i = 1; i < pages; i++) {
          onProgress({ page: i + 1, pages, stage: 'ocr' });
          rosterPages.push({ page: i, words: (await recognizePage(ocr, canvases[i], v.psm)).words });
        }
        ps = extractParticipants(rosterPages, known);
      }
      const toView = (i: number) => pageImages[i].width / canvases[i].width;
      ps = ps.map((p) => {
        if (!p.box) return p;
        const k = toView(p.box.page);
        return { ...p, box: { page: p.box.page, x0: p.box.x0 * k, y0: p.box.y0 * k, x1: p.box.x1 * k, y1: p.box.y1 * k } };
      });
      tried.push(ps);
      const sc = score(ps);
      if (sc > bestScore) { best = ps; bestScore = sc; }
      if (header.declaredTotal !== null && bestScore >= header.declaredTotal) break;
      if (ps.length === 0 && vi === 0 && pages === 1 && r0.words.length === 0) break;
    }
  }

  // 고른 결과에서 시간이 빈 행은 다른 설정에서 같은 학번으로 읽은 시간으로 채운다.
  const hoursById = new Map<string, number>();
  for (const ps of tried) for (const p of ps) if (p.hours !== null && p.studentId && !hoursById.has(p.studentId)) hoursById.set(p.studentId, p.hours);
  best = flagRows(best.map((p) => (p.hours === null && hoursById.has(p.studentId) ? { ...p, hours: hoursById.get(p.studentId)! } : p)), known);
  // 명렬표에 없는 반 학생은 저장하지 않는다(수만 남긴다).
  const { rows: kept, excluded } = keepRosterClasses(best, known);

  return {
    draft: { year, fileName: file.name, header, participants: kept, status: 'review', manual: false, excludedCount: excluded },
    pageImages,
    uncertain,
  };
}
