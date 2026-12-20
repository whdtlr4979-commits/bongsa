import type { Student } from '../model/types';
import { composeId, isValidIdShape } from '../domain/ids';

export interface ColumnMapping { headerRow: number; id?: number; grade?: number; cls?: number; no?: number; name: number }

const norm = (s: string) => String(s ?? '').replace(/\s+/g, '');

/** 앞 10줄에서 머리글을 찾는다. 학번 열 또는 학년·반·번호 열 + 이름 열이 있어야 한다. */
export function detectMapping(rows: string[][]): ColumnMapping | null {
  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const cells = (rows[r] ?? []).map(norm);
    const find = (re: RegExp) => { const i = cells.findIndex((c) => re.test(c)); return i < 0 ? undefined : i; };
    const name = find(/^(성명|이름|학생명)$/);
    if (name === undefined) continue;
    const id = find(/^학번$/);
    if (id !== undefined) return { headerRow: r, id, name };
    const grade = find(/^학년$/), cls = find(/^반$/), no = find(/^(번호|번)$/);
    if (grade !== undefined && cls !== undefined && no !== undefined) return { headerRow: r, grade, cls, no, name };
  }
  return null;
}

/** 머리글 아래 줄들을 학생으로 바꾼다. 빈 줄은 조용히 넘기고, 형식이 틀리거나 중복된 줄은 skipped에 줄 번호(0부터)를 넣는다. */
export function parseRosterRows(rows: string[][], m: ColumnMapping): { students: Student[]; skipped: number[] } {
  const students: Student[] = [];
  const skipped: number[] = [];
  const seen = new Set<string>();
  for (let r = m.headerRow + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const cell = (i?: number) => (i === undefined ? '' : norm(row[i]));
    if (row.every((c) => norm(c) === '')) continue;
    const name = String(row[m.name] ?? '').trim();
    let id: string | null = null;
    if (m.id !== undefined) id = isValidIdShape(cell(m.id)) ? cell(m.id) : null;
    else {
      const [g, c, n] = [cell(m.grade), cell(m.cls), cell(m.no)];
      if (/^\d+$/.test(g) && /^\d+$/.test(c) && /^\d+$/.test(n)) id = composeId(Number(g), Number(c), Number(n));
    }
    if (!id || !name || seen.has(id)) { skipped.push(r); continue; }
    seen.add(id);
    students.push({ id, name });
  }
  return { students, skipped };
}
