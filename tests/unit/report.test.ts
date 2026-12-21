import { describe, it, expect } from 'vitest';
import { reportFields } from '../../src/domain/report';
import { cert } from './fixtures';

describe('reportFields', () => {
  it('확인서 항목을 정해진 순서로, 빈 값은 null', () => {
    const c = cert({ header: { category: '교육과정외', area: '환경보호', startDate: '2026-04-01', endDate: '2026-04-02', timeText: '13:00~15:00', org: '', contact: '', place: '운동장', content: '정화', confirmDate: '2026-04-03', declaredTotal: 25 }, rows: [] });
    expect(reportFields(c, [c]).map((f) => [f.label, f.value])).toEqual([
      ['단체봉사 구분', '정규교육과정 외'], ['봉사 영역', '환경보호'], ['기간', '2026-04-01 ~ 2026-04-02'], ['시각', '13:00~15:00'],
      ['봉사활동 기관', null], ['기관 연락처', null], ['활동 장소', '운동장'], ['활동 내용', '정화'], ['확인 일자', '2026-04-03'], ['기재된 총인원', '25명'],
    ]);
  });
  it('같은 활동의 다른 확인서와 값이 다르면 differs', () => {
    const a = cert({ header: { org: '시청', place: '운동장' }, rows: [] });
    const b = cert({ header: { org: '구청', place: '운동장' }, rows: [] });
    const f = reportFields(a, [a, b]);
    expect(f.find((x) => x.label === '봉사활동 기관')).toMatchObject({ value: '시청', differs: true });
    expect(f.find((x) => x.label === '활동 장소')!.differs).toBe(false);
  });
  it('하루짜리 기간은 날짜 하나, 날짜가 없으면 null', () => {
    expect(reportFields(cert({ header: { startDate: '2026-04-01', endDate: '2026-04-01' }, rows: [] }), []).find((x) => x.label === '기간')!.value).toBe('2026-04-01');
    expect(reportFields(cert({ header: { startDate: null, endDate: null }, rows: [] }), []).find((x) => x.label === '기간')!.value).toBeNull();
  });
});
