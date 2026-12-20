import { describe, it, expect } from 'vitest';
import { composeId, splitId, isValidIdShape, suggestIds } from '../../src/domain/ids';

describe('composeId', () => {
  it('학년·반·번호로 학번을 만든다', () => {
    expect(composeId(1, 1, 14)).toBe('10114');
    expect(composeId(2, 10, 15)).toBe('21015');
  });
  it('범위를 벗어나면 null', () => {
    expect(composeId(4, 1, 1)).toBeNull();
    expect(composeId(1, 0, 3)).toBeNull();
    expect(composeId(1, 1, 0)).toBeNull();
  });
});

describe('splitId / isValidIdShape', () => {
  it('학번을 나눈다', () => expect(splitId('21015')).toEqual({ grade: 2, cls: 10, no: 15 }));
  it('모양 검사', () => {
    expect(isValidIdShape('10114')).toBe(true);
    expect(isValidIdShape('1011')).toBe(false);
    expect(isValidIdShape('40101')).toBe(false);
    expect(isValidIdShape('10014')).toBe(false);
  });
});

describe('suggestIds', () => {
  it('한 자리만 다른 학번을 학번순으로 제안한다', () => {
    expect(suggestIds('10115', new Set(['10114', '10116', '20115']))).toEqual(['10114', '10116', '20115']);
  });
  it('후보가 없으면 빈 배열', () => {
    expect(suggestIds('99999', new Set(['10114']))).toEqual([]);
  });
  it('최대 3개', () => {
    expect(suggestIds('10110', new Set(['10111', '10112', '10113', '10114'])).length).toBe(3);
  });
});
