import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import { detectMapping, parseRosterRows } from '../../src/roster/parseRoster';
import { readSheetRows } from '../../src/roster/readSheet';

describe('detectMapping', () => {
  it('1행 머리글 학번·성명', () => {
    expect(detectMapping([['학번', '성명'], ['10101', '학생001']])).toEqual({ headerRow: 0, id: 0, name: 1 });
  });
  it('제목 줄 뒤 학년·반·번호·성명', () => {
    const rows = [['2026학년도 학생 명렬표'], [''], ['OO고등학교', ''], ['학년', '반', '번호', '성명'], ['1', '1', '14', '학생001']];
    expect(detectMapping(rows)).toEqual({ headerRow: 3, grade: 0, cls: 1, no: 2, name: 3 });
  });
  it('머리글이 없으면 null', () => {
    expect(detectMapping([['10101', '학생001']])).toBeNull();
  });
});

describe('parseRosterRows', () => {
  it('학번 열', () => {
    const rows = [['학번', '성명'], ['10101', '학생001'], ['10102', '학생002']];
    expect(parseRosterRows(rows, detectMapping(rows)!)).toEqual({
      students: [{ id: '10101', name: '학생001' }, { id: '10102', name: '학생002' }], skipped: [],
    });
  });
  it('학년·반·번호 열을 합치고 01 같은 칸도 받는다', () => {
    const rows = [['제목'], ['학년', '반', '번호', '이름'], ['1', '1', '14', '학생001'], ['1', '01', '05', '학생002']];
    expect(parseRosterRows(rows, detectMapping(rows)!).students).toEqual([
      { id: '10114', name: '학생001' }, { id: '10105', name: '학생002' },
    ]);
  });
  it('형식이 틀린 줄·빈 줄·중복은 건너뛴다(줄 번호 기록)', () => {
    const rows = [['학번', '성명'], ['1011', '학생001'], ['', ''], ['10102', '학생002'], ['10102', '학생003'], ['10103', '']];
    const r = parseRosterRows(rows, detectMapping(rows)!);
    expect(r.students).toEqual([{ id: '10102', name: '학생002' }]);
    expect(r.skipped).toEqual([1, 4, 5]);
  });
});

describe('readSheetRows', () => {
  it('xlsx 첫 시트를 문자열 행으로 읽는다', async () => {
    const ws = XLSX.utils.aoa_to_sheet([['학번', '성명'], [10101, '학생001']]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
    const rows = await readSheetRows(new File([buf], 'r.xlsx'));
    expect(rows).toEqual([['학번', '성명'], ['10101', '학생001']]);
  });
  it('csv도 읽는다', async () => {
    const rows = await readSheetRows(new File(['학번,성명\n10101,학생001\n'], 'r.csv'));
    expect(rows[1]).toEqual(['10101', '학생001']);
  });
});
