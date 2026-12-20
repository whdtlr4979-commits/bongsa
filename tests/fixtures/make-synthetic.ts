// 가짜 학교·가짜 이름으로 확인서 스캔본(이미지만 든 PDF)과 명렬표 엑셀을 만든다. 실제 학생 정보는 쓰지 않는다.
import type { Browser } from '@playwright/test';
import { PDFDocument, degrees } from 'pdf-lib';
import * as XLSX from 'xlsx';

export interface FakeStudent { id: string; name: string; hours: number }
export interface FakeHeader {
  category: '교육과정내' | '교육과정외';
  area: '이웃돕기' | '환경보호' | '캠페인';
  period: string; // 예: '2026년 5월 2일'
  content: string;
  place: string;
}
export const defaultHeader: FakeHeader = {
  category: '교육과정외', area: '캠페인', period: '2026년 5월 2일', content: '학교 주변 환경 정화 캠페인', place: '가상고등학교',
};

export function fakeStudents(grade: number, cls: number, count: number, hours: number, start = 1): FakeStudent[] {
  return Array.from({ length: count }, (_, i) => {
    const no = start + i;
    return { id: `${grade}${String(cls).padStart(2, '0')}${String(no).padStart(2, '0')}`, name: `학생${String(grade * 1000 + cls * 50 + no).padStart(3, '0')}`, hours };
  });
}

const mark = (on: boolean) => (on ? '○' : '&nbsp;&nbsp;');

function formHtml(kind: 1 | 2, students: FakeStudent[], h: FakeHeader, rosterNote = false): string {
  const first = students[0];
  const person = first ? `가상고등학교 ${first.id[0]}학년 ${Number(first.id.slice(1, 3))}반 ${first.name} 외 ${students.length - 1}명(총 ${students.length}명)` : '가상고등학교 1학년 전체';
  const cells: string[] = [];
  let rows = '';
  if (kind === 1) {
    const per = 2;
    const n = Math.max(18, Math.ceil(students.length / per));
    for (let r = 0; r < n; r++) {
      rows += '<tr>';
      for (let c = 0; c < per; c++) {
        const s = students[c * n + r];
        rows += s ? `<td>${s.id[0]}</td><td>${Number(s.id.slice(1, 3))}</td><td>${Number(s.id.slice(3))}</td><td>${s.name}</td><td>${s.hours}시간</td>` : '<td></td><td></td><td></td><td></td><td></td>';
      }
      rows += '</tr>';
    }
    cells.push('<tr>' + '<th>학년</th><th>반</th><th>번호</th><th>성명</th><th>인정시간</th>'.repeat(2) + '</tr>');
  } else {
    const per = 3;
    const n = Math.max(18, Math.ceil(students.length / per));
    for (let r = 0; r < n; r++) {
      rows += '<tr>';
      for (let c = 0; c < per; c++) {
        const s = students[c * n + r];
        rows += s ? `<td>${s.id}</td><td>${s.name}</td><td>${s.hours}</td>` : '<td></td><td></td><td></td>';
      }
      rows += '</tr>';
    }
    cells.push('<tr>' + '<th>학번</th><th>성명</th><th>인정시간</th>'.repeat(3) + '</tr>');
  }
  if (rosterNote) rows = `<tr><td colspan="10" style="text-align:center;letter-spacing:3em">후면 참고</td></tr>` + '<tr><td colspan="10">&nbsp;</td></tr>'.repeat(10);
  return `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;width:1240px;height:1754px;background:#fff;font-family:'WenQuanYi Zen Hei',sans-serif;font-size:24px;color:#000}
    .wrap{padding:110px 100px}
    h1{font-size:34px;text-align:center;margin:0 0 18px}
    table{border-collapse:collapse;width:100%}
    td,th{border:2px solid #000;padding:6px 8px;height:34px;text-align:center}
    .hd th{width:200px;background:#eee}.hd td{text-align:left}
    .sign{text-align:center;margin-top:30px;line-height:2}
  </style><div class="wrap">
  <h1>학교교육계획에 의한 단체봉사활동 실시 확인서</h1>
  <table class="hd">
   <tr><th>단체봉사 구분</th><td colspan="3">정규교육과정 내 봉사활동( ${mark(h.category === '교육과정내')} ) / 정규교육과정 외의 봉사활동( ${mark(h.category === '교육과정외')} )</td></tr>
   <tr><th>인적 사항</th><td colspan="3">${person}</td></tr>
   <tr><th>봉사활동 기간</th><td colspan="3">${h.period}</td></tr>
   <tr><th>봉사활동 기관</th><td>가상고등학교</td><th>기관 연락처</th><td>063)000-0000</td></tr>
   <tr><th>봉사 영역</th><td colspan="3">이웃돕기활동( ${mark(h.area === '이웃돕기')} ) 환경보호활동( ${mark(h.area === '환경보호')} ) 캠페인활동( ${mark(h.area === '캠페인')} )</td></tr>
   <tr><th>활동 장소</th><td colspan="3">${h.place}</td></tr>
   <tr><th>활동 내용</th><td colspan="3">${h.content}</td></tr>
  </table>
  <table style="margin-top:-2px"><tr><th colspan="${kind === 1 ? 10 : 9}">봉사활동 참여자 명단</th></tr>${cells.join('')}${rows}</table>
  <div class="sign">위 학생들은 위와 같이 단체봉사활동에 참여하였으며 이 기재내용은 사실과 틀림없음을 확인합니다.<br>2026 년 5 월 10 일<br>확 인 자 : 직위 교감 성명 가상인 (인)</div>
  </div>`;
}

async function screenshot(browser: Browser, html: string): Promise<Buffer> {
  const page = await browser.newPage({ viewport: { width: 1240, height: 1754 } });
  await page.setContent(html);
  const png = await page.screenshot({ type: 'png' });
  await page.close();
  return png;
}

/** 확인서 스캔본 PDF(A4, 150dpi 이미지). rotate=90이면 /Rotate 90 쪽에 내용을 돌려 넣어 화면에서는 똑바로 보이게 한다. */
export async function makeSyntheticPdf(
  browser: Browser, kind: 1 | 2, students: FakeStudent[],
  opts: { header?: FakeHeader; rotate?: 0 | 90; extraPages?: FakeStudent[][]; rosterNote?: boolean } = {},
): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const pages = [formHtml(kind, students, opts.header ?? defaultHeader, opts.rosterNote), ...(opts.extraPages ?? []).map((s) => formHtml(kind, s, opts.header ?? defaultHeader))];
  for (const html of pages) {
    const img = await doc.embedPng(await screenshot(browser, html));
    if (opts.rotate === 90) {
      const page = doc.addPage([842, 595]);
      page.setRotation(degrees(90));
      page.drawImage(img, { x: 842, y: 0, width: 595, height: 842, rotate: degrees(90) });
    } else {
      const page = doc.addPage([595, 842]);
      page.drawImage(img, { x: 0, y: 0, width: 595, height: 842 });
    }
  }
  return Buffer.from(await doc.save());
}

export function makeSyntheticRosterXlsx(students: { id: string; name: string }[]): Buffer {
  const ws = XLSX.utils.aoa_to_sheet([['2026학년도 학생 명렬표(가상)'], [], ['학번', '성명'], ...students.map((s) => [s.id, s.name])]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  return Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
}
