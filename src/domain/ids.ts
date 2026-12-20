import type { StudentId } from '../model/types';

const ID_RE = /^[1-3](0[1-9]|1[0-9])(0[1-9]|[1-4][0-9])$/;

export function composeId(grade: number, cls: number, no: number): StudentId | null {
  if (!Number.isInteger(grade) || !Number.isInteger(cls) || !Number.isInteger(no)) return null;
  const id = `${grade}${String(cls).padStart(2, '0')}${String(no).padStart(2, '0')}`;
  return ID_RE.test(id) ? id : null;
}

export function splitId(id: StudentId): { grade: number; cls: number; no: number } {
  return { grade: Number(id[0]), cls: Number(id.slice(1, 3)), no: Number(id.slice(3, 5)) };
}

export function isValidIdShape(s: string): boolean {
  return ID_RE.test(s);
}

/** 명렬표 학번 중 한 자리만 다른 후보(최대 3개, 학번순). */
export function suggestIds(raw: string, known: Set<StudentId>): StudentId[] {
  if (raw.length !== 5) return [];
  const out: StudentId[] = [];
  for (const id of known) {
    let diff = 0;
    for (let i = 0; i < 5 && diff < 2; i++) if (id[i] !== raw[i]) diff++;
    if (diff === 1) out.push(id);
  }
  return out.sort().slice(0, 3);
}
