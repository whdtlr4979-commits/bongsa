import { it, expect } from 'vitest';
import { parseDateRange, parseSingleDate } from '../../src/domain/dates';

it('같은 해 안의 기간', () => {
  expect(parseDateRange('2026년 3월 11일~3월 13일', 2026)).toMatchObject({ start: '2026-03-11', end: '2026-03-13' });
});
it('하루 + 시각', () => {
  expect(parseDateRange('2026 년 9 월 19일(13:00-17:00)', 2026)).toEqual({ start: '2026-09-19', end: '2026-09-19', timeText: '13:00-17:00' });
});
it('부터 ~ 까지', () => {
  expect(parseDateRange('2026 년 3 월 16 일부터 2026 년 7 월 21 일까지', 2026)).toMatchObject({ start: '2026-03-16', end: '2026-07-21' });
});
it('하루', () => {
  expect(parseDateRange('2026년 3월 4일', 2026)).toMatchObject({ start: '2026-03-04', end: '2026-03-04' });
});
it('점 구분', () => {
  expect(parseDateRange('2026. 5. 2.', 2026)).toMatchObject({ start: '2026-05-02', end: '2026-05-02' });
});
it('연도 생략은 학년도로 채움', () => {
  expect(parseDateRange('4월 1일', 2026)).toMatchObject({ start: '2026-04-01' });
});
it('날짜가 없으면 null', () => {
  expect(parseDateRange('', 2026)).toEqual({ start: null, end: null, timeText: '' });
});
it('단일 날짜', () => {
  expect(parseSingleDate('2026 년 8 월 14 일')).toBe('2026-08-14');
  expect(parseSingleDate('없음')).toBeNull();
});
