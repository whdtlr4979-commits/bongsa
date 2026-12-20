import { describe, it, expect } from 'vitest';
import { parseHeader } from '../../src/extract/header';

describe('parseHeader — 깨끗한 줄', () => {
  const lines = [
    '단체봉사 구분 정규교육과정 내 봉사활동 ( ) / 정규교육과정 외의 봉사활동 (O)',
    '인적 사항 OO고등학교 1학년 1반 학생001 외 51명(총 52명)',
    '봉사활동 기간 2026년 3월 11일~3월 13일',
    '봉사활동 기관 OO고등학교 기관 연락처 063-000-0000',
    '봉사 영역 이웃돕기활동( ) 환경보호활동( ) 캠페인활동( ○ )',
    '활동 장소 OO고등학교',
    '활동 내용 수학의 날 체험 부스 기획 및 운영',
    '2026년 3월 18일',
  ];
  it('모든 항목을 읽는다', () => {
    expect(parseHeader(lines, 2026)).toEqual({
      header: {
        category: '교육과정외', area: '캠페인', startDate: '2026-03-11', endDate: '2026-03-13', timeText: '',
        org: 'OO고등학교', contact: '063-000-0000', place: 'OO고등학교', content: '수학의 날 체험 부스 기획 및 운영',
        confirmDate: '2026-03-18', declaredTotal: 52,
      },
      uncertain: [],
    });
  });
  it('검은 동그라미도 선택으로 본다', () => {
    const r = parseHeader(['단체봉사 구분 정규교육과정 내 봉사활동( ) / 정규교육과정 외의 봉사활동( ● )'], 2026);
    expect(r.header.category).toBe('교육과정외');
  });
  it('둘 다 비면 null + uncertain', () => {
    const r = parseHeader(['단체봉사 구분 정규교육과정 내 봉사활동( ) / 정규교육과정 외의 봉사활동( )'], 2026);
    expect(r.header.category).toBeNull();
    expect(r.uncertain).toContain('category');
  });
  it('총 인원', () => {
    expect(parseHeader(['인적 사항 OO고 1 학년 8 반 성명 : 학생001 외 10 명(총 11 명)'], 2026).header.declaredTotal).toBe(11);
    expect(parseHeader(['인적 사항 OO고 1학년 9반 성명 : 학생001 외 9명'], 2026).header.declaredTotal).toBe(10);
  });
});

describe('parseHeader — 실제 스캔에서 본 OCR 잡음', () => {
  it('칸 이름이 틀려도 내용 모양으로 찾는다', () => {
    const r = parseHeader([
      '학교교육계획에 의한 단체봉사활동 실시 확인서',
      '단체봉사 구분 ㅣ 정규교육과정 내 봉사활동(^ ) / 정규교육과정 외의 봉사활동( @ )',
      'CAF 사항 _ ㅣOO고등학교 1학년 1반 학생001 외 9명(총 109)',
      '봉사활동 기관 _ㅇ 2026년 9%  19일(13:00-17:00)',
      '봉사활동 기관 OO고등학교            . 기관 연락처 ㆍ 063)000-0000',
      '봉사 영역 _ ㅣ 이웃돕기활동( @ ) 환경보호활동。^ )  AHABS( )',
      '활동 장소 _ , OO고등학교 본관',
      'BEE _ .효편지 읽기, 간식 챙겨드리기',
    ], 2026);
    expect(r.header).toMatchObject({
      category: '교육과정외', area: '이웃돕기', declaredTotal: 10,
      startDate: '2026-09-19', endDate: '2026-09-19', timeText: '13:00-17:00',
      org: 'OO고등학교', contact: '063)000-0000', place: 'OO고등학교 본관', content: '효편지 읽기, 간식 챙겨드리기',
    });
    expect(r.uncertain).toContain('content'); // 칸 이름 없이 순서로 찾은 값
    expect(r.uncertain).toContain('confirmDate');
  });
  it('© 와 ^ 는 빈 칸, 0 은 선택', () => {
    const r = parseHeader(['| . 단체봉사 구분 | 정규교육과정 내 봉사활동( ©) /정규교육과정 외의 봉사활동(0) |'], 2026);
    expect(r.header.category).toBe('교육과정외');
  });
  it('○ 가 "<)" 로 읽혀 괄호가 하나 더 생겨도 맞게 센다', () => {
    const r = parseHeader([
      '단체 봉사 구분 |정규교육과정 내 봉 사 활 동(_ )/ 정규교육과정 외의 봉사활동(<) )',
      '봉사영역 _ ㅣ이 웃돕기활 동(_ ) 환경보호활동( ) 캠페인활 동 (<))',
    ], 2026);
    expect(r.header.category).toBe('교육과정외');
    expect(r.header.area).toBe('캠페인');
    expect(r.uncertain).not.toContain('category');
    expect(r.uncertain).not.toContain('area');
  });
  it('여는 괄호가 다른 글자로 읽혀도 선택지 이름 위치로 판정한다', () => {
    const r = parseHeader(['봉사 영역 이 웃 돕 기 활 동(、 ) 환경 보 호활동” ) 캠페 인 활 동( <) )'], 2026);
    expect(r.header.area).toBe('캠페인');
    expect(r.uncertain).not.toContain('area');
  });
  it('괄호가 하나만 읽혔으면 값은 쓰되 uncertain', () => {
    const r = parseHeader(['단체봉사 구분 ㅣ 정규교육과정 내 봉사활동( O ) / 정규교육과정 외의 BABE('], 2026);
    expect(r.header.category).toBe('교육과정내');
    expect(r.uncertain).toContain('category');
  });
  it('없는 줄은 uncertain', () => {
    const r = parseHeader(['활동 내용 | 봉사활동 소양교육'], 2026);
    expect(r.header.content).toBe('봉사활동 소양교육');
    expect(r.uncertain).toEqual(expect.arrayContaining(['place', 'area', 'startDate', 'org']));
  });
});
