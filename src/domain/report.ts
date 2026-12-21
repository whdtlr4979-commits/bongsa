import type { Certificate, CertHeader } from '../model/types';

export interface ReportField { label: string; value: string | null; differs: boolean }

const CATEGORY = { 교육과정내: '정규교육과정 내', 교육과정외: '정규교육과정 외' } as const;
const period = (h: CertHeader) => (!h.startDate ? null : h.endDate && h.endDate !== h.startDate ? `${h.startDate} ~ ${h.endDate}` : h.startDate);
const text = (s: string) => s.trim() || null;

const FIELDS: [string, (h: CertHeader) => string | null][] = [
  ['단체봉사 구분', (h) => (h.category ? CATEGORY[h.category] : null)],
  ['봉사 영역', (h) => h.area],
  ['기간', period],
  ['시각', (h) => text(h.timeText)],
  ['봉사활동 기관', (h) => text(h.org)],
  ['기관 연락처', (h) => text(h.contact)],
  ['활동 장소', (h) => text(h.place)],
  ['활동 내용', (h) => text(h.content)],
  ['확인 일자', (h) => h.confirmDate],
  ['기재된 총인원', (h) => (h.declaredTotal === null ? null : `${h.declaredTotal}명`)],
];

/** 확인서 항목(빈 값은 null). 같은 활동의 다른 확인서(siblings)와 값이 다르면 differs. */
export function reportFields(c: Certificate, siblings: Certificate[]): ReportField[] {
  return FIELDS.map(([label, get]) => {
    const value = get(c.header);
    return { label, value, differs: siblings.some((s) => s.id !== c.id && get(s.header) !== value) };
  });
}
