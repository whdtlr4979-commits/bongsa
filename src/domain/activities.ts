import type { Certificate, Roster } from '../model/types';
import { splitId } from './ids';

export interface ActivityRow { studentId: string; name: string; hours: number | null; certId: string; pending: boolean }
export interface ClassGroup { grade: number; cls: number; rows: ActivityRow[]; count: number; hours: number; certIds: string[]; pending: boolean }
export interface ActivityGroup {
  key: string; content: string; startDate: string | null; endDate: string | null; places: string[];
  certIds: string[]; pending: boolean; classes: ClassGroup[]; count: number; hours: number;
  /** 오늘(이 컴퓨터 날짜) PDF로 올린 확인서가 들어 있다(활동 목록의 NEW) */
  uploadedToday: boolean;
}

const sameLocalDay = (iso: string, now: Date) => {
  const d = new Date(iso);
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
};

/** 묶는 기준: 시작일 + 공백을 뺀 활동 내용(중복 의심과 같은 기준). */
export const activityKey = (c: Certificate) => `${c.header.startDate ?? ''}|${c.header.content.replace(/\s+/g, '')}`;

/** 확인서 안의 학생 행: 빈 학번·명렬표 밖 학번은 빼고, 같은 학번이면 큰 시간 하나. */
function rowsOf(c: Certificate, names: Map<string, string> | null): ActivityRow[] {
  const m = new Map<string, ActivityRow>();
  for (const p of c.participants) {
    const id = p.studentId.trim();
    if (!id || (names && !names.has(id))) continue;
    const prev = m.get(id);
    if (prev && (prev.hours ?? 0) >= (p.hours ?? 0)) continue;
    m.set(id, { studentId: id, name: names?.get(id) ?? '', hours: p.hours, certId: c.id, pending: c.status !== 'done' });
  }
  return [...m.values()];
}

/** 확인서들을 활동별로, 그 안에서 반별로 묶는다. 합계(인원·시간)는 확인 완료 확인서만 센다. */
export function groupActivities(certs: Certificate[], roster: Roster | null, now = new Date()): ActivityGroup[] {
  const names = roster ? new Map(roster.students.map((s) => [s.id, s.name])) : null;
  const byKey = new Map<string, Certificate[]>();
  for (const c of [...certs].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const k = activityKey(c);
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k)!.push(c);
  }
  const sum = (rows: ActivityRow[]) => rows.reduce((n, r) => n + (r.pending ? 0 : r.hours ?? 0), 0);
  const heads = (rows: ActivityRow[]) => new Set(rows.filter((r) => !r.pending).map((r) => r.studentId)).size;

  const out: ActivityGroup[] = [];
  for (const [key, group] of byKey) {
    const rows = group.flatMap((c) => rowsOf(c, names)).sort((a, b) => a.studentId.localeCompare(b.studentId));
    const classes = new Map<string, ClassGroup>();
    for (const r of rows) {
      const { grade, cls } = splitId(r.studentId);
      const k = `${grade}|${String(cls).padStart(2, '0')}`;
      if (!classes.has(k)) classes.set(k, { grade, cls, rows: [], count: 0, hours: 0, certIds: [], pending: false });
      const g = classes.get(k)!;
      g.rows.push(r);
      if (!g.certIds.includes(r.certId)) g.certIds.push(r.certId);
      if (r.pending) g.pending = true;
    }
    for (const g of classes.values()) { g.count = heads(g.rows); g.hours = sum(g.rows); }
    const first = group[0].header;
    const ends = group.map((c) => c.header.endDate ?? c.header.startDate).filter((d): d is string => !!d).sort();
    out.push({
      key,
      content: first.content.trim() || '내용 없음',
      startDate: first.startDate,
      endDate: ends.at(-1) ?? null,
      places: [...new Set(group.map((c) => c.header.place.trim()).filter(Boolean))],
      certIds: group.map((c) => c.id),
      pending: group.some((c) => c.status !== 'done'),
      classes: [...classes.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, g]) => g),
      count: heads(rows),
      hours: sum(rows),
      uploadedToday: group.some((c) => !c.manual && sameLocalDay(c.createdAt, now)),
    });
  }
  return out.sort((a, b) => (a.startDate ?? '').localeCompare(b.startDate ?? '') || a.content.localeCompare(b.content));
}
