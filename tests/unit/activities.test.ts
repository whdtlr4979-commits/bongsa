import { describe, it, expect } from 'vitest';
import { groupActivities } from '../../src/domain/activities';
import type { Roster } from '../../src/model/types';
import { cert } from './fixtures';

const roster: Roster = { sourceFile: 'r.xlsx', importedAt: '', students: [
  { id: '10101', name: '학생001' }, { id: '10102', name: '학생002' }, { id: '10301', name: '학생003' }, { id: '20101', name: '학생004' },
] };
const day = (content: string, startDate = '2026-04-01') => ({ content, startDate, endDate: startDate });

describe('groupActivities', () => {
  it('반마다 따로 낸 확인서를 활동 하나로, 반별로 묶는다', () => {
    const a = cert({ header: { ...day('환경 정화'), place: '운동장' }, rows: [['10101', 2], ['10102', 2]] });
    const b = cert({ header: { ...day('환경  정화 '), place: '운동장' }, rows: [['10301', 3]] });
    const [g, ...rest] = groupActivities([a, b], roster);
    expect(rest).toEqual([]);
    expect(g).toMatchObject({ content: '환경 정화', startDate: '2026-04-01', count: 3, hours: 7, pending: false, places: ['운동장'] });
    expect(g.certIds).toEqual([a.id, b.id]);
    expect(g.classes.map((c) => [c.grade, c.cls, c.count, c.hours, c.certIds])).toEqual([[1, 1, 2, 4, [a.id]], [1, 3, 1, 3, [b.id]]]);
    expect(g.classes[0].rows.map((r) => [r.studentId, r.name, r.hours])).toEqual([['10101', '학생001', 2], ['10102', '학생002', 2]]);
  });
  it('날짜나 내용이 다르면 다른 활동, 시작일순', () => {
    const gs = groupActivities([cert({ header: day('캠페인', '2026-05-01'), rows: [['10101', 1]] }), cert({ header: day('캠페인'), rows: [['10101', 1]] }), cert({ header: day('정화'), rows: [['10101', 1]] })], roster);
    expect(gs.map((g) => [g.startDate, g.content])).toEqual([['2026-04-01', '정화'], ['2026-04-01', '캠페인'], ['2026-05-01', '캠페인']]);
  });
  it('검토 중 확인서의 학생은 보이되 합계에서 빠진다', () => {
    const [g] = groupActivities([cert({ header: day('정화'), rows: [['10101', 2]] }), cert({ status: 'review', header: day('정화'), rows: [['10301', 5]] })], roster);
    expect(g).toMatchObject({ pending: true, count: 1, hours: 2 });
    const c3 = g.classes.find((c) => c.cls === 3)!;
    expect(c3).toMatchObject({ pending: true, count: 0, hours: 0 });
    expect(c3.rows[0]).toMatchObject({ studentId: '10301', pending: true, hours: 5 });
  });
  it('명렬표 밖 학번과 빈 학번은 빼고, 빈 시간은 null로 두되 0으로 더한다', () => {
    const [g] = groupActivities([cert({ header: day('정화'), rows: [['30101', 2], ['', 1], ['10101', null], ['10102', 3]] })], roster);
    expect(g.classes.flatMap((c) => c.rows.map((r) => [r.studentId, r.hours]))).toEqual([['10101', null], ['10102', 3]]);
    expect(g).toMatchObject({ count: 2, hours: 3 });
  });
  it('같은 활동의 두 확인서에 같은 학생이면 인원은 한 번, 확인서 안 중복은 큰 시간 하나', () => {
    const [g] = groupActivities([cert({ header: day('정화'), rows: [['10101', 2], ['10101', 4]] }), cert({ header: day('정화'), rows: [['10101', 1]] })], roster);
    expect(g.count).toBe(1);
    expect(g.hours).toBe(5);
    expect(g.classes[0].rows.map((r) => r.hours)).toEqual([4, 1]);
    expect(g.classes[0].count).toBe(1);
  });
  it('명렬표가 없으면 학번으로만, 내용이 비면 "내용 없음"', () => {
    const [g] = groupActivities([cert({ header: day(''), rows: [['20101', 2]] })], null);
    expect(g.content).toBe('내용 없음');
    expect(g.classes[0]).toMatchObject({ grade: 2, cls: 1 });
    expect(g.classes[0].rows[0]).toMatchObject({ studentId: '20101', name: '' });
  });
});

describe('오늘 추가한 확인서(NEW)', () => {
  const now = new Date(2026, 11, 23, 9, 0); // 이 컴퓨터 시각으로 12월 23일 아침
  const at = (d: Date) => d.toISOString();
  it('오늘(이 컴퓨터 날짜) 올린 확인서가 하나라도 있으면 그 활동은 새것', () => {
    const old = { ...cert({ header: day('정화'), rows: [['10101', 2]] }), createdAt: at(new Date(2026, 11, 22, 23, 59)) };
    const fresh = { ...cert({ header: day('정화'), rows: [['10301', 2]] }), createdAt: at(new Date(2026, 11, 23, 0, 1)) };
    const other = { ...cert({ header: day('캠페인'), rows: [['10102', 1]] }), createdAt: at(new Date(2026, 11, 22, 12, 0)) };
    const gs = groupActivities([old, fresh, other], roster, now);
    expect(gs.find((g) => g.content === '정화')!.addedToday).toBe(true);
    expect(gs.find((g) => g.content === '캠페인')!.addedToday).toBe(false);
  });
  it('직접 입력한 확인서도 오늘 만들었으면 새것', () => {
    const manual = { ...cert({ header: day('정화'), rows: [['10101', 2]] }), manual: true, createdAt: at(new Date(2026, 11, 23, 8, 0)) };
    expect(groupActivities([manual], roster, now)[0].addedToday).toBe(true);
    const oldManual = { ...cert({ header: day('캠페인'), rows: [['10101', 2]] }), manual: true, createdAt: at(new Date(2026, 11, 21, 8, 0)) };
    expect(groupActivities([oldManual], roster, now)[0].addedToday).toBe(false);
  });
});
