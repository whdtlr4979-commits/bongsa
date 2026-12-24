import { describe, it, expect } from 'vitest';
import { extractParticipants, flagRows, keepRosterClasses, scaleBox } from '../../src/extract/participants';
import type { OcrWord } from '../../src/ocr/engine';

/** 높이 20, 너비 = 글자수×12 인 단어 상자 */
const w = (text: string, x0: number, y0: number): OcrWord => ({ text, conf: 90, bbox: { x0, y0, x1: x0 + text.length * 12, y1: y0 + 20 } });
/** 한 줄의 단어들을 x 간격 100으로 배치 */
const row = (y: number, texts: string[], startX = 0, gap = 100) => texts.map((t, i) => w(t, startX + i * gap, y));
const page = (words: OcrWord[]) => [{ page: 0, words }];

describe('모양 2 (학번·성명·시간 3단)', () => {
  it('학번마다 오른쪽 시간을 붙인다', () => {
    const known = new Set(['10114', '10806', '30113']);
    const r = extractParticipants(page(row(0, ['10114', '학생001', '2', '10806', '학생002', '2', '30113', '학생003', '2'])), known);
    expect(r.map((p) => [p.studentId, p.hours, p.flag])).toEqual([
      ['10114', 2, 'ok'], ['10806', 2, 'ok'], ['30113', 2, 'ok'],
    ]);
  });
  it('머리글 줄은 무시하고 여러 줄을 위→아래 순서로', () => {
    const known = new Set(['10114', '10116']);
    const words = [...row(0, ['학번', '성명', '인정시간']), ...row(40, ['10114', '학생001', '2']), ...row(80, ['10116', '학생002', '2'])];
    expect(extractParticipants(page(words), known).map((p) => p.studentId)).toEqual(['10114', '10116']);
  });
  it('명렬표에 없는 학번은 unknown-id + 후보', () => {
    const r = extractParticipants(page(row(0, ['10115', '학생001', '2', '10806', '학생002', '2', '30113', 'x', '2'])), new Set(['10114', '10806', '30113']));
    expect(r[0]).toMatchObject({ studentId: '10115', flag: 'unknown-id', suggestions: ['10114'] });
  });
  it('시간이 없으면 no-hours', () => {
    const r = extractParticipants(page(row(0, ['10114', '10806', '30113'])), new Set(['10114', '10806', '30113']));
    expect(r.map((p) => p.flag)).toEqual(['no-hours', 'no-hours', 'no-hours']);
  });
  it('같은 학번이 두 번 나오면 두 번째가 duplicate', () => {
    const known = new Set(['10114', '10806', '30113']);
    const words = [...row(0, ['10114', 'a', '2', '10806', 'b', '2', '30113', 'c', '2']), ...row(40, ['10114', 'a', '2'])];
    expect(extractParticipants(page(words), known).map((p) => p.flag)).toEqual(['ok', 'ok', 'ok', 'duplicate']);
  });
  it('학번 상자를 box로 남긴다', () => {
    const r = extractParticipants(page(row(0, ['10114', 'a', '2', '10806', 'b', '2', '30113', 'c', '2'])), new Set(['10114']));
    expect(r[0].box).toEqual({ page: 0, x0: 0, y0: 0, x1: 60, y1: 20 });
  });
});

describe('모양 1 (학년·반·번호·성명·시간 2단)', () => {
  it('한 줄에 두 학생', () => {
    const known = new Set(['10907', '21015']);
    const r = extractParticipants(page(row(0, ['1', '9', '7', '학생004', '4', '2', '10', '15', '학생005', '4'])), known);
    expect(r.map((p) => [p.studentId, p.hours, p.flag])).toEqual([['10907', 4, 'ok'], ['21015', 4, 'ok']]);
  });
  it('시간 칸이 "8시간"', () => {
    const words = [...row(0, ['1', '8', '5', '학생006', '8시간']), ...row(0, ['', '', '', '', ''], 500).filter((x) => x.text)];
    expect(extractParticipants(page(words), new Set(['10805']))).toMatchObject([{ studentId: '10805', hours: 8, flag: 'ok' }]);
  });
  it('여러 줄에서 열 위치로 읽고, 학년 칸이 빠진 줄은 반·번호가 같은 후보를 낸다', () => {
    const known = new Set(['10805', '10811', '20811']);
    const words = [
      ...row(0, ['1', '8', '5', '학생006', '8시간']),
      ...row(40, ['[+', '8', '11', '학생007', '8시간']), // 학년 칸이 깨짐
      ...row(80, ['1', '8', '11', 'mW', '8시간']),
    ];
    const r = extractParticipants(page(words), known);
    expect(r[0]).toMatchObject({ studentId: '10805', hours: 8, flag: 'ok' });
    expect(r[1]).toMatchObject({ studentId: '', hours: 8, flag: 'unknown-id', suggestions: ['10811', '20811'] });
    expect(r[2]).toMatchObject({ studentId: '10811', flag: 'ok' });
  });
  it('숫자 칸에서 숫자처럼 생긴 글자(a→4, O→0, l→1)는 그 열의 숫자로 읽는다', () => {
    const known = new Set(['20401', '20402', '20403', '20404', '20410', '20411']);
    const words = [
      ...row(-120, ['2', '4', '1', '학생001', '4']),
      ...row(-80, ['2', '4', '2', '학생002', '4']),
      ...row(-40, ['2', '4', '12', '학생012', '4']),
      ...row(0, ['2', '4', '3', '학생003', '4']),
      ...row(40, ['2', '4', 'a', '학생004', '4']), // 번호 "4"가 "a"로
      ...row(80, ['2', '4', '1O', '학생010', '4']), // "10"이 "1O"로
      ...row(120, ['2', '4', 'l1', '학생011', '4']), // "11"이 "l1"로
    ];
    const r = extractParticipants(page(words), known);
    expect(r.slice(3).map((p) => [p.studentId, p.hours, p.flag])).toEqual([['20403', 4, 'ok'], ['20404', 4, 'ok'], ['20410', 4, 'ok'], ['20411', 4, 'ok']]);
  });
  it('이름 열의 글자는 숫자로 바꾸지 않는다', () => {
    const r = extractParticipants(page([...row(0, ['2', '4', '3', 'a', '4']), ...row(40, ['2', '4', '5', 'O', '4'])]), new Set(['20403', '20405']));
    expect(r.map((p) => [p.studentId, p.hours])).toEqual([['20403', 4], ['20405', 4]]);
  });
  it('여러 쪽은 쪽 순서대로', () => {
    const known = new Set(['10805', '10806']);
    const r = extractParticipants([
      { page: 0, words: row(0, ['1', '8', '5', 'a', '2']) },
      { page: 1, words: row(0, ['1', '8', '6', 'b', '2']) },
    ], known);
    expect(r.map((p) => [p.studentId, p.box?.page])).toEqual([['10805', 0], ['10806', 1]]);
  });
});

describe('flagRows', () => {
  it('학번을 고치면 다시 판정한다', () => {
    const rows = extractParticipants(page(row(0, ['10115', 'a', '2', '10806', 'b', '2', '30113', 'c', '2'])), new Set(['10114', '10806', '30113']));
    rows[0] = { ...rows[0], studentId: '10114' };
    expect(flagRows(rows, new Set(['10114', '10806', '30113']))[0]).toMatchObject({ flag: 'ok', suggestions: [] });
  });
  it('시간이 없는 행이 명렬표에 없으면 unknown-id 우선', () => {
    expect(flagRows([{ studentId: '99999', hours: null, flag: 'ok', suggestions: [] }], new Set())[0].flag).toBe('unknown-id');
  });
});

describe('keepRosterClasses', () => {
  const known = new Set(['10301', '10302', '10303']);
  const p = (studentId: string, suggestions: string[] = []) => ({ studentId, hours: 2, flag: 'ok' as const, suggestions });
  it('명렬표에 없는 반의 학생은 빼고 수만 센다', () => {
    const r = keepRosterClasses(flagRows([p('10301'), p('10405'), p('20301'), p('10302')], known), known);
    expect(r.rows.map((x) => x.studentId)).toEqual(['10301', '10302']);
    expect(r.excluded).toBe(2);
  });
  it('명렬표 반의 모르는 학번(잘못 읽었을 수 있음)과 후보가 있는 빈 학번은 검토하도록 남긴다', () => {
    const r = keepRosterClasses([p('10399'), p('', ['10301']), p('')], known);
    expect(r.rows.map((x) => [x.studentId, x.suggestions])).toEqual([['10399', []], ['', ['10301']]]);
    expect(r.excluded).toBe(1);
  });
  it('명렬표가 비어 있으면 그대로', () => {
    expect(keepRosterClasses([p('10405')], new Set())).toEqual({ rows: [p('10405')], excluded: 0 });
  });
});

describe('scaleBox', () => {
  it('원본 그림 크기에 맞춰 늘리고 정수 픽셀로 반올림한다(저장할 글자 수를 줄인다)', () => {
    expect(scaleBox({ page: 2, x0: 412.1, y0: 1033.7, x1: 603.9, y1: 1061.3 }, 0.85)).toEqual({ page: 2, x0: 350, y0: 879, x1: 513, y1: 902 });
  });
});
