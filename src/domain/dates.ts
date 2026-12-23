const pad = (n: number) => String(n).padStart(2, '0');

function valid(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

// "2026년 3월 4일", "2026. 3. 4.", "3월 4일" (연도 생략 가능)
const DATE_RE = /(?:(\d{4})\s*[년.\-/]\s*)?(\d{1,2})\s*[월.\-/]\s*(\d{1,2})\s*일?/g;

function findDates(text: string, fallbackYear: number): { date: string; index: number; end: number }[] {
  const out: { date: string; index: number; end: number }[] = [];
  let lastYear = fallbackYear;
  for (const m of text.matchAll(DATE_RE)) {
    const y = m[1] ? Number(m[1]) : lastYear;
    lastYear = y;
    const date = valid(y, Number(m[2]), Number(m[3]));
    if (date) out.push({ date, index: m.index!, end: m.index! + m[0].length });
  }
  return out;
}

export function parseDateRange(text: string, fallbackYear: number): { start: string | null; end: string | null; timeText: string } {
  const time = text.match(/(\d{1,2}\s*:\s*\d{2})\s*[-~∼〜]\s*(\d{1,2}\s*:\s*\d{2})/);
  const timeText = time ? `${time[1].replace(/\s/g, '')}-${time[2].replace(/\s/g, '')}` : '';
  const withoutTime = time ? text.replace(time[0], ' ') : text;
  const dates = findDates(withoutTime, fallbackYear);
  if (dates.length === 0) return { start: null, end: null, timeText };
  const start = dates[0].date;
  const end = dates.length > 1 ? dates[dates.length - 1].date : start;
  return { start, end: end < start ? start : end, timeText };
}

export function parseSingleDate(text: string): string | null {
  const m = text.match(/(\d{4})\s*[년.\-/]\s*(\d{1,2})\s*[월.\-/]\s*(\d{1,2})/);
  return m ? valid(Number(m[1]), Number(m[2]), Number(m[3])) : null;
}

/** ISO 시각이 now와 같은 날(이 컴퓨터 날짜 기준)인지. NEW 표시에 쓴다. */
export function isSameLocalDay(iso: string, now: Date): boolean {
  const d = new Date(iso);
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
}
