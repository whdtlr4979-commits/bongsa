import { describe, it, expect } from 'vitest';
import { sortCerts } from '../../src/domain/certSort';
import { cert } from './fixtures';

const make = (fileName: string, startDate: string | null, createdAt: string, manual = false) =>
  ({ ...cert({ header: { startDate, endDate: startDate }, rows: [] }), fileName, createdAt, manual });

describe('sortCerts', () => {
  const a = make('10반.pdf', '2026-05-01', '2026-12-01T00:00:00Z');
  const b = make('2반.pdf', '2026-04-01', '2026-12-02T00:00:00Z');
  const c = make('가 확인서.pdf', '2026-05-01', '2026-11-30T00:00:00Z');
  const m = make('직접 입력', '2026-03-01', '2026-12-03T00:00:00Z', true);
  it('날짜순: 시작일, 같으면 먼저 올린 것부터', () => {
    expect(sortCerts([a, b, c, m], 'date').map((x) => x.fileName)).toEqual(['직접 입력', '2반.pdf', '가 확인서.pdf', '10반.pdf']);
  });
  it('파일 이름순: 숫자는 크기대로(2반 < 10반), 직접 입력은 맨 뒤', () => {
    expect(sortCerts([m, c, a, b], 'file').map((x) => x.fileName)).toEqual(['2반.pdf', '10반.pdf', '가 확인서.pdf', '직접 입력']);
  });
  it('원래 배열은 건드리지 않는다', () => {
    const list = [a, b];
    sortCerts(list, 'file');
    expect(list).toEqual([a, b]);
  });
});
