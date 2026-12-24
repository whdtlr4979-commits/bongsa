import type { OcrWord } from '../ocr/engine';
import type { Box, Participant, StudentId } from '../model/types';
import { composeId, isValidIdShape, suggestIds } from '../domain/ids';
import { parseHours } from '../domain/hours';

interface Tok { text: string; clean: string; bbox: OcrWord['bbox']; xc: number; yc: number }
type PageWords = { page: number; words: OcrWord[] };

const cleanText = (t: string) => t.replace(/[|\[\]{}()'"`,:;!ㅣ]/g, '').trim();
const isIdToken = (t: Tok) => /^\d{5}$/.test(t.clean);
const isSmallInt = (t: Tok) => /^\d{1,2}$/.test(t.clean);
const hoursOf = (t: Tok) => parseHours(t.clean);
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };

function toks(words: OcrWord[]): Tok[] {
  return words
    .map((w) => ({ text: w.text, clean: cleanText(w.text), bbox: w.bbox, xc: (w.bbox.x0 + w.bbox.x1) / 2, yc: (w.bbox.y0 + w.bbox.y1) / 2 }))
    .filter((t) => t.clean !== '');
}

/** 세로 중심이 가까운 단어끼리 줄로 묶는다(줄 안은 왼쪽→오른쪽). */
function groupRows(ts: Tok[]): Tok[][] {
  const h = median(ts.map((t) => t.bbox.y1 - t.bbox.y0)) || 1;
  const sorted = [...ts].sort((a, b) => a.yc - b.yc);
  const rows: { yc: number; items: Tok[] }[] = [];
  for (const t of sorted) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(t.yc - last.yc) <= h * 0.6) { last.items.push(t); last.yc = (last.yc * (last.items.length - 1) + t.yc) / last.items.length; }
    else rows.push({ yc: t.yc, items: [t] });
  }
  return rows.map((r) => r.items.sort((a, b) => a.xc - b.xc));
}

const isHeaderRow = (row: Tok[]) => row.some((t) => /학번|학년|성명|인정시간/.test(t.clean));
const boxOf = (page: number, ts: Tok[]): Box => ({
  page,
  x0: Math.min(...ts.map((t) => t.bbox.x0)), y0: Math.min(...ts.map((t) => t.bbox.y0)),
  x1: Math.max(...ts.map((t) => t.bbox.x1)), y1: Math.max(...ts.map((t) => t.bbox.y1)),
});
const raw = (studentId: string, hours: number | null, box: Box, suggestions: StudentId[] = []): Participant =>
  ({ studentId, hours, flag: 'ok', suggestions, box });

/** 모양 2·3: 학번 토큰마다 다음 학번 전까지 오른쪽에서 시간을 찾는다. */
function readIdRows(page: number, rows: Tok[][]): Participant[] {
  const out: Participant[] = [];
  for (const row of rows) {
    if (isHeaderRow(row)) continue;
    row.forEach((t, i) => {
      if (!isIdToken(t)) return;
      let hours: number | null = null;
      for (let j = i + 1; j < row.length && !isIdToken(row[j]); j++) {
        const h = hoursOf(row[j]);
        if (h !== null) { hours = h; break; }
      }
      out.push(raw(t.clean, hours, boxOf(page, [t])));
    });
  }
  return out;
}

/** OCR이 숫자를 글자로 잘못 읽는 흔한 경우. 숫자 열 안에서만 쓴다. */
const LOOKALIKE: Record<string, string> = { a: '4', A: '4', O: '0', o: '0', D: '0', Q: '0', l: '1', I: '1', i: '1', L: '1', '!': '1', S: '5', s: '5', B: '8', Z: '2', z: '2', g: '9', q: '9', b: '6', G: '6', T: '7' };
function asDigits(t: Tok): Tok | null {
  const d = [...t.text.replace(/[\s|\[\]{}()'"`,:;ㅣ]/g, '')].map((ch) => (/\d/.test(ch) ? ch : LOOKALIKE[ch] ?? 'x')).join('');
  return /^\d{1,2}$/.test(d) ? { ...t, clean: d } : null;
}

/** x 중심을 간격으로 묶는다. */
function clusterX(ts: Tok[], gap: number): Tok[][] {
  const sorted = [...ts].sort((a, b) => a.xc - b.xc);
  const out: Tok[][] = [];
  for (const t of sorted) {
    const last = out[out.length - 1];
    if (last && t.xc - last[last.length - 1].xc <= gap) last.push(t); else out.push([t]);
  }
  return out;
}

/** 학년·반·번호 중 읽힌 칸이 같은 명렬표 학번(최대 3개). */
function partialSuggestions(g: number | null, c: number | null, n: number | null, known: Set<StudentId>): StudentId[] {
  return [...known].filter((id) => (g === null || Number(id[0]) === g) && (c === null || Number(id.slice(1, 3)) === c) && (n === null || Number(id.slice(3)) === n)).sort().slice(0, 3);
}

function gridRow(page: number, g: Tok | undefined, c: Tok | undefined, n: Tok | undefined, h: Tok | undefined, known: Set<StudentId>): Participant | null {
  const parts = [g, c, n].filter(Boolean) as Tok[];
  if (parts.length < 2) return null;
  const num = (t?: Tok) => (t && isSmallInt(t) ? Number(t.clean) : null);
  const hours = h ? hoursOf(h) : null;
  const id = g && c && n ? composeId(num(g)!, num(c)!, num(n)!) : null;
  if (id) return raw(id, hours, boxOf(page, parts));
  return raw('', hours, boxOf(page, parts), partialSuggestions(num(g), num(c), num(n), known));
}

/** 모양 1: 숫자 칸을 열(학년·반·번호·시간 ×2단)로 묶어 읽는다. 열을 못 찾으면 줄 안의 순서로 읽는다. */
function readGridRows(page: number, rows: Tok[][], known: Set<StudentId>): Participant[] {
  const dataRows = rows.filter((r) => !isHeaderRow(r));
  const numeric = dataRows.flat().filter((t) => isSmallInt(t) || hoursOf(t) !== null);
  if (numeric.length === 0) return [];
  const h = median(numeric.map((t) => t.bbox.y1 - t.bbox.y0)) || 1;
  const clusters = clusterX(numeric, h);
  const maxCount = Math.max(...clusters.map((c) => c.length));
  const columns = clusters.filter((c) => c.length >= Math.max(1, maxCount * 0.3));
  const out: Participant[] = [];

  if (columns.length > 0 && columns.length % 4 === 0) {
    const roleOf = new Map<Tok, { half: number; role: number }>();
    columns.forEach((col, i) => col.forEach((t) => roleOf.set(t, { half: Math.floor(i / 4), role: i % 4 })));
    const range = columns.map((col) => [Math.min(...col.map((t) => t.xc)) - h, Math.max(...col.map((t) => t.xc)) + h]);
    for (const row of dataRows) {
      for (let half = 0; half < columns.length / 4; half++) {
        const cell = (role: number) => {
          const hit = row.find((t) => { const r = roleOf.get(t); return r && r.half === half && r.role === role; });
          if (hit) return hit;
          // 그 열 자리에 숫자처럼 생긴 글자가 있으면 숫자로 읽는다(틀리면 명렬표 대조에서 빨간색이 된다).
          const [lo, hi] = range[half * 4 + role];
          for (const t of row) if (!roleOf.has(t) && t.xc >= lo && t.xc <= hi) { const d = asDigits(t); if (d) return d; }
          return undefined;
        };
        const p = gridRow(page, cell(0), cell(1), cell(2), cell(3), known);
        if (p) out.push(p);
      }
    }
    return out;
  }

  // 대안: 줄 안에서 (학년 반 번호) … 시간 순서를 찾는다.
  for (const row of dataRows) {
    for (let i = 0; i + 2 < row.length; i++) {
      const [g, c, n] = [row[i], row[i + 1], row[i + 2]];
      if (!isSmallInt(g) || !isSmallInt(c) || !isSmallInt(n)) continue;
      const id = composeId(Number(g.clean), Number(c.clean), Number(n.clean));
      if (!id) continue;
      let hoursTok: Tok | undefined;
      for (let j = i + 3; j < Math.min(row.length, i + 6); j++) if (hoursOf(row[j]) !== null) { hoursTok = row[j]; break; }
      out.push(raw(id, hoursTok ? hoursOf(hoursTok) : null, boxOf(page, [g, c, n])));
      i = hoursTok ? row.indexOf(hoursTok) : i + 2;
    }
  }
  return out;
}

/** OCR 단어 상자에서 참여자 행을 뽑고 명렬표와 대조해 표시한다. */
export function extractParticipants(pages: PageWords[], known: Set<StudentId>): Participant[] {
  const perPage = pages.map((p) => ({ page: p.page, rows: groupRows(toks(p.words)) }));
  const idTokens = perPage.reduce((n, p) => n + p.rows.flat().filter(isIdToken).length, 0);
  const rows = perPage.flatMap((p) => (idTokens >= 2 ? readIdRows(p.page, p.rows) : readGridRows(p.page, p.rows, known)));
  return flagRows(rows, known);
}

/**
 * 명렬표에 없는 반의 학생 행을 빼고 그 수만 돌려준다(명렬표 밖 학생 정보는 저장하지 않는다).
 * 명렬표 반인데 모르는 학번(잘못 읽었을 수 있음)과, 명렬표 후보가 있는 빈 학번은 검토하도록 남긴다.
 */
export function keepRosterClasses(rows: Participant[], known: Set<StudentId>): { rows: Participant[]; excluded: number } {
  if (known.size === 0) return { rows, excluded: 0 };
  const classes = new Set([...known].map((id) => id.slice(0, 3)));
  const kept = rows.filter((r) => {
    const id = r.studentId.trim();
    if (id === '') return r.suggestions.length > 0;
    return known.has(id) || classes.has(id.slice(0, 3));
  });
  return { rows: kept, excluded: rows.length - kept.length };
}

/** 행 상태(flag)와 후보를 다시 계산한다. 검토 화면에서 고칠 때마다 쓴다. */
export function flagRows(rows: Participant[], known: Set<StudentId>): Participant[] {
  const seen = new Set<string>();
  return rows.map((r) => {
    const id = r.studentId.trim();
    if (!known.has(id)) {
      const suggestions = id === '' ? r.suggestions : isValidIdShape(id) || id.length === 5 ? suggestIds(id, known) : [];
      return { ...r, studentId: id, flag: 'unknown-id', suggestions };
    }
    const dup = seen.has(id);
    seen.add(id);
    return { ...r, studentId: id, flag: dup ? 'duplicate' : r.hours === null ? 'no-hours' : 'ok', suggestions: [] };
  });
}

/** 글자 위치(box)를 원본 그림 크기(k배)로 바꾼다. 소수점 아래는 쓸모가 없고 저장만 길어지므로 정수 픽셀로. */
export function scaleBox(b: Box, k: number): Box {
  return { page: b.page, x0: Math.round(b.x0 * k), y0: Math.round(b.y0 * k), x1: Math.round(b.x1 * k), y1: Math.round(b.y1 * k) };
}
