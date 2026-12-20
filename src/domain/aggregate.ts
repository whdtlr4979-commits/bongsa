import type { Certificate, CertHeader, Roster, StudentId } from '../model/types';

export interface StudentSummary { id: StudentId; name: string; inRoster: boolean; count: number; hours: number; hoursIn: number; hoursOut: number }
export interface Activity { certId: string; header: CertHeader; hours: number }

export const NOT_IN_ROSTER = '(명렬표에 없음)';

/** 확인서 하나에서 학생별 시간(같은 학번이 여러 번이면 큰 값 하나). 학번이 빈 행은 뺀다. */
function hoursByStudent(c: Certificate): Map<StudentId, number> {
  const m = new Map<StudentId, number>();
  for (const p of c.participants) {
    const id = p.studentId.trim();
    if (!id) continue;
    m.set(id, Math.max(m.get(id) ?? 0, p.hours ?? 0));
  }
  return m;
}

const done = (certs: Certificate[]) => certs.filter((c) => c.status === 'done');

export function summarize(roster: Roster | null, certs: Certificate[]): StudentSummary[] {
  const out = new Map<StudentId, StudentSummary>();
  for (const s of roster?.students ?? []) out.set(s.id, { id: s.id, name: s.name, inRoster: true, count: 0, hours: 0, hoursIn: 0, hoursOut: 0 });
  for (const c of done(certs)) {
    for (const [id, h] of hoursByStudent(c)) {
      let s = out.get(id);
      if (!s) { s = { id, name: NOT_IN_ROSTER, inRoster: false, count: 0, hours: 0, hoursIn: 0, hoursOut: 0 }; out.set(id, s); }
      s.count += 1;
      s.hours += h;
      if (c.header.category === '교육과정내') s.hoursIn += h;
      if (c.header.category === '교육과정외') s.hoursOut += h;
    }
  }
  return [...out.values()].sort((a, b) => a.id.localeCompare(b.id));
}

export function activitiesOf(id: StudentId, certs: Certificate[]): Activity[] {
  return done(certs)
    .flatMap((c) => { const h = hoursByStudent(c).get(id); return h === undefined ? [] : [{ certId: c.id, header: c.header, hours: h }]; })
    .sort((a, b) => (a.header.startDate ?? '').localeCompare(b.header.startDate ?? ''));
}

/** 같은 학생·같은 시작일·같은 활동 내용(공백 무시)이 서로 다른 확인서에 있으면 `${학번}|${확인서id}` 키를 모두 돌려준다. */
export function crossDuplicates(certs: Certificate[]): Set<string> {
  const groups = new Map<string, Set<string>>();
  for (const c of done(certs)) {
    const key = `${c.header.startDate ?? ''}|${c.header.content.replace(/\s+/g, '')}`;
    for (const id of hoursByStudent(c).keys()) {
      const k = `${id}|${key}`;
      if (!groups.has(k)) groups.set(k, new Set());
      groups.get(k)!.add(c.id);
    }
  }
  const out = new Set<string>();
  for (const [k, ids] of groups) {
    if (ids.size < 2) continue;
    const studentId = k.split('|')[0];
    for (const certId of ids) out.add(`${studentId}|${certId}`);
  }
  return out;
}

export const pendingCount = (certs: Certificate[]) => certs.filter((c) => c.status === 'review').length;
