import * as XLSX from 'xlsx';
import type { Certificate, Roster } from '../model/types';
import { activitiesOf, type StudentSummary } from '../domain/aggregate';

const CATEGORY = { 교육과정내: '교육과정 내', 교육과정외: '교육과정 외' } as const;

/** 넘겨받은 학생(현재 필터 적용분)만, 확인 완료 확인서만 담은 엑셀 파일. */
export function buildWorkbook(summaries: StudentSummary[], certs: Certificate[], _roster: Roster | null): Uint8Array<ArrayBuffer> {
  const totals: (string | number)[][] = [['학번', '이름', '건수', '합계 시간', '교육과정 내', '교육과정 외']];
  const acts: (string | number)[][] = [['학번', '이름', '시작일', '종료일', '활동 내용', '장소', '기관', '영역', '구분', '인정시간']];
  for (const s of summaries) {
    totals.push([s.id, s.name, s.count, s.hours, s.hoursIn, s.hoursOut]);
    for (const a of activitiesOf(s.id, certs)) {
      const h = a.header;
      acts.push([s.id, s.name, h.startDate ?? '', h.endDate ?? h.startDate ?? '', h.content, h.place, h.org, h.area ?? '', h.category ? CATEGORY[h.category] : '', a.hours]);
    }
  }
  const wb = XLSX.utils.book_new();
  const t = XLSX.utils.aoa_to_sheet(totals);
  t['!cols'] = [{ wch: 8 }, { wch: 10 }, { wch: 6 }, { wch: 10 }, { wch: 11 }, { wch: 11 }];
  const d = XLSX.utils.aoa_to_sheet(acts);
  d['!cols'] = [{ wch: 8 }, { wch: 10 }, { wch: 11 }, { wch: 11 }, { wch: 28 }, { wch: 16 }, { wch: 16 }, { wch: 9 }, { wch: 11 }, { wch: 8 }];
  XLSX.utils.book_append_sheet(wb, t, '학생별 합계');
  XLSX.utils.book_append_sheet(wb, d, '활동 내역');
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
}

export function exportFileName(year: number, now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `봉사활동_${year}학년도_${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}.xlsx`;
}

/** 브라우저에서 파일로 내려받게 한다. */
export function download(data: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
