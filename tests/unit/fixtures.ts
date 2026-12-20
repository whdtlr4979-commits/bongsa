import type { Certificate, CertHeader, Participant } from '../../src/model/types';
import { emptyHeader } from '../../src/model/types';

let n = 0;
export function cert(p: { status?: 'review' | 'done'; header?: Partial<CertHeader>; rows: [string, number | null][] }): Certificate {
  n++;
  return {
    id: `c${n}`, year: 2026, fileName: `f${n}.pdf`, pageIds: [], manual: false,
    createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
    status: p.status ?? 'done',
    header: { ...emptyHeader(), startDate: '2026-04-01', endDate: '2026-04-01', content: `활동${n}`, category: '교육과정내', ...p.header },
    participants: p.rows.map(([studentId, hours]): Participant => ({ studentId, hours, flag: 'ok', suggestions: [] })),
  };
}
