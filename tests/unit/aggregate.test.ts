import { describe, it, expect } from 'vitest';
import { summarize, activitiesOf, crossDuplicates, pendingCount, addedTodayIds } from '../../src/domain/aggregate';
import type { Roster } from '../../src/model/types';
import { cert } from './fixtures';

const roster: Roster = { sourceFile: 'r.xlsx', importedAt: '', students: [{ id: '10101', name: '학생001' }, { id: '10102', name: '학생002' }] };

describe('summarize', () => {
  it('완료 확인서만 합계에 넣고, 검토 중은 pendingCount로 센다', () => {
    const certs = [cert({ rows: [['10101', 2]] }), cert({ rows: [['10101', 3]] }), cert({ status: 'review', rows: [['10101', 10]] })];
    expect(summarize(roster, certs).find((s) => s.id === '10101')!.hours).toBe(5);
    expect(pendingCount(certs)).toBe(1);
  });
  it('교육과정 내/외 소계', () => {
    const certs = [cert({ rows: [['10101', 2]], header: { category: '교육과정내' } }), cert({ rows: [['10101', 4]], header: { category: '교육과정외' } })];
    expect(summarize(roster, certs)[0]).toMatchObject({ hours: 6, hoursIn: 2, hoursOut: 4, count: 2 });
  });
  it('한 확인서에 같은 학번이 두 번이면 큰 시간으로 한 번만', () => {
    expect(summarize(roster, [cert({ rows: [['10101', 2], ['10101', 4]] })])[0]).toMatchObject({ hours: 4, count: 1 });
  });
  it('명렬표에 없는 학번은 보이지 않는다(저장하지 않는 정보)', () => {
    const s = summarize(roster, [cert({ rows: [['30101', 2], ['10101', 1]] })]);
    expect(s.map((x) => x.id)).toEqual(['10101', '10102']);
    expect(s[0]).toMatchObject({ count: 1, hours: 1 });
  });
  it('활동 없는 명렬표 학생도 0으로, 학번순', () => {
    const s = summarize(roster, []);
    expect(s.map((x) => [x.id, x.count, x.hours])).toEqual([['10101', 0, 0], ['10102', 0, 0]]);
  });
  it('시간이 빈 행은 0으로 세고, 학번이 빈 행은 무시', () => {
    expect(summarize(roster, [cert({ rows: [['10101', null], ['', 2]] })])[0]).toMatchObject({ count: 1, hours: 0 });
    expect(summarize(roster, [cert({ rows: [['', 2]] })]).length).toBe(2);
  });
  it('명렬표가 없으면 빈 목록', () => {
    expect(summarize(null, [cert({ rows: [['10101', 2]] })])).toEqual([]);
  });
});

describe('activitiesOf', () => {
  it('완료된 것만, 시작일순', () => {
    const a = cert({ rows: [['10101', 2]], header: { startDate: '2026-05-01' } });
    const b = cert({ rows: [['10101', 3]], header: { startDate: '2026-03-01' } });
    const c = cert({ status: 'review', rows: [['10101', 1]] });
    expect(activitiesOf('10101', [a, b, c]).map((x) => [x.certId, x.hours])).toEqual([[b.id, 3], [a.id, 2]]);
  });
});

describe('crossDuplicates', () => {
  it('같은 날짜·같은 내용이 다른 확인서 두 장에 있으면 둘 다 표시', () => {
    const a = cert({ rows: [['10101', 2]], header: { startDate: '2026-05-01', content: '환경 정화' } });
    const b = cert({ rows: [['10101', 2]], header: { startDate: '2026-05-01', content: '환경정화' } });
    const c = cert({ rows: [['10101', 2]], header: { startDate: '2026-05-02', content: '환경정화' } });
    const d = crossDuplicates([a, b, c]);
    expect(d.has(`10101|${a.id}`)).toBe(true);
    expect(d.has(`10101|${b.id}`)).toBe(true);
    expect(d.has(`10101|${c.id}`)).toBe(false);
  });
});

describe('addedTodayIds', () => {
  const now = new Date(2026, 11, 23, 9, 0); // 이 컴퓨터 시각으로 12월 23일 아침
  const at = (d: Date) => d.toISOString();
  it('오늘 추가한 확인서(검토 중·직접 입력 포함)에 든 학번만 모은다', () => {
    const today = { ...cert({ status: 'review', rows: [[' 10101 ', 2], ['', 1]] }), createdAt: at(new Date(2026, 11, 23, 0, 5)) };
    const manual = { ...cert({ rows: [['10103', 1]] }), manual: true, createdAt: at(new Date(2026, 11, 23, 8, 0)) };
    const yesterday = { ...cert({ rows: [['10102', 2]] }), createdAt: at(new Date(2026, 11, 22, 23, 59)) };
    expect([...addedTodayIds([today, manual, yesterday], now)].sort()).toEqual(['10101', '10103']);
  });
});
