import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import { buildWorkbook, exportFileName } from '../../src/export/excel';
import { summarize } from '../../src/domain/aggregate';
import type { Roster } from '../../src/model/types';
import { cert } from './fixtures';

const roster: Roster = { students: [{ id: '10101', name: '학생001' }, { id: '10102', name: '학생002' }], sourceFile: 'r.xlsx', importedAt: '' };

describe('buildWorkbook', () => {
  const certs = [
    cert({ rows: [['10101', 2], ['10102', 1]], header: { content: '환경 정화', place: '운동장', org: '학교', area: '환경보호' } }),
    cert({ rows: [['10101', 4]], header: { category: '교육과정외', content: '캠페인' } }),
    cert({ status: 'review', rows: [['10101', 10]] }),
  ];
  const sums = summarize(roster, certs);
  const read = (u: Uint8Array) => XLSX.read(u, { type: 'array' });
  const rows = (wb: XLSX.WorkBook, name: string) => XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1 });

  it('두 시트와 머리글', () => {
    const wb = read(buildWorkbook(sums, certs, roster));
    expect(wb.SheetNames).toEqual(['학생별 합계', '활동 내역']);
    expect(rows(wb, '학생별 합계')[0]).toEqual(['학번', '이름', '건수', '합계 시간', '교육과정 내', '교육과정 외']);
    expect(rows(wb, '활동 내역')[0]).toEqual(['학번', '이름', '시작일', '종료일', '활동 내용', '장소', '기관', '영역', '구분', '인정시간']);
  });
  it('합계 시트 값이 summarize와 같다(검토 중 제외)', () => {
    const wb = read(buildWorkbook(sums, certs, roster));
    expect(rows(wb, '학생별 합계').slice(1)).toEqual(sums.map((s) => [s.id, s.name, s.count, s.hours, s.hoursIn, s.hoursOut]));
    expect(rows(wb, '학생별 합계')[1]).toEqual(['10101', '학생001', 2, 6, 2, 4]);
  });
  it('활동 내역은 넘겨받은 학생만, 확인 완료분만', () => {
    const wb = read(buildWorkbook(sums.filter((s) => s.id === '10101'), certs, roster));
    const act = rows(wb, '활동 내역').slice(1);
    expect(act).toHaveLength(2);
    expect(act[0]).toEqual(['10101', '학생001', '2026-04-01', '2026-04-01', '환경 정화', '운동장', '학교', '환경보호', '교육과정 내', 2]);
    expect(act[1][8]).toBe('교육과정 외');
    expect(rows(wb, '학생별 합계')).toHaveLength(2);
  });
  it('파일 이름', () => {
    expect(exportFileName(2026, new Date(2026, 11, 3))).toBe('봉사활동_2026학년도_20261203.xlsx');
  });
});
