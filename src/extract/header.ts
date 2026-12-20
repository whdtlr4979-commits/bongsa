import type { Area, Category, CertHeader } from '../model/types';
import { emptyHeader } from '../model/types';
import { parseDateRange, parseSingleDate } from '../domain/dates';

const CATEGORY_OPTIONS: Exclude<Category, null>[] = ['교육과정내', '교육과정외'];
const AREA_OPTIONS: Exclude<Area, null>[] = ['이웃돕기', '환경보호', '캠페인'];

// OCR이 체크 표시(○ ● O)를 읽는 여러 모양. ^ © " 같은 것은 빈 칸에서 나온 잡음이다.
const SELECTED_MARK = /[O0oQ○●◯◎@ㅇVv✓]/;
const PHONE = /0\d{1,2}\s*[)\-.]?\s*\d{3,4}\s*-\s*\d{4}/;
const HAS_DATE = /(\d{4}\s*[년.]\s*)?\d{1,2}\s*[월%.]\s*\d{1,2}\s*일?/;
const JUNK_EDGE_START = /^[\s|ㅣ_.,、』」「:;ㆍ·\-—~'"`!]+/;
const JUNK_EDGE_END = /[\s|ㅣ_.,、』」「:;ㆍ·\-—~'"`!]+$/;

const clean = (s: string) => s.replace(JUNK_EDGE_START, '').replace(JUNK_EDGE_END, '').replace(/\s{2,}/g, ' ');
/** 칸 이름 글자 사이 공백을 허용하는 정규식. */
const label = (word: string) => new RegExp(word.split('').join('\\s*'));
const afterLabel = (line: string, word: string) => {
  const m = line.match(label(word));
  return m ? line.slice(m.index! + m[0].length) : line;
};
const hangulCount = (s: string) => (s.match(/[가-힣]/g) ?? []).length;

/** 괄호 체크 칸을 순서대로 읽는다. 반환: 선택된 칸 번호(없거나 여럿이면 null), 읽은 칸 수. */
function readChecks(text: string): { selected: number[]; count: number } {
  const parts = text.split(/[)）]/);
  const segments = parts.slice(0, -1);
  const selected: number[] = [];
  segments.forEach((seg, i) => {
    const opener = Math.max(seg.lastIndexOf('('), seg.lastIndexOf('（'), seg.lastIndexOf('。'), seg.lastIndexOf('「'));
    const inside = opener >= 0 ? seg.slice(opener + 1) : seg.slice(-3);
    if (SELECTED_MARK.test(inside)) selected.push(i);
  });
  return { selected, count: segments.length };
}

function pickOption<T>(text: string, options: T[]): { value: T | null; sure: boolean } {
  const { selected, count } = readChecks(text);
  if (selected.length !== 1 || selected[0] >= options.length) return { value: null, sure: false };
  return { value: options[selected[0]], sure: count === options.length };
}

function parseDeclaredTotal(line: string): number | null {
  const total = line.match(/총\s*(\d{1,3})\s*명/);
  if (total) return Number(total[1]);
  const others = line.match(/외\s*(\d{1,3})\s*명/);
  return others ? Number(others[1]) + 1 : null;
}

/**
 * 확인서 윗부분 OCR 줄들을 해석한다.
 * 칸 이름은 OCR에서 자주 틀리므로, 내용 모양(체크 괄호·인원·전화번호·날짜)으로 먼저 찾고
 * 장소·내용은 칸 이름으로, 그래도 남은 줄은 순서대로 장소→내용에 넣는다(이때는 uncertain).
 */
export function parseHeader(lines: string[], year: number): { header: CertHeader; uncertain: (keyof CertHeader)[] } {
  const h = emptyHeader();
  const unsure = new Set<keyof CertHeader>();
  const found = new Set<keyof CertHeader>();
  const leftovers: string[] = [];
  let sawArea = false;

  for (const raw of lines) {
    const line = raw.trim();
    const compact = line.replace(/\s+/g, '');
    if (hangulCount(line) + (line.match(/\d/g) ?? []).length < 2) continue;
    if (/확인서/.test(compact)) continue;

    if (/정규|교육과정/.test(compact) && !found.has('category')) {
      const r = pickOption(afterLabel(line, '구분'), CATEGORY_OPTIONS);
      h.category = r.value; found.add('category');
      if (!r.sure) unsure.add('category');
    } else if (/이웃|환경보호|캠페인|돕기/.test(compact) && !found.has('area')) {
      const r = pickOption(afterLabel(line, '영역'), AREA_OPTIONS);
      h.area = r.value; found.add('area'); sawArea = true;
      if (!r.sure) unsure.add('area');
    } else if (/외\d+명|총\d+|\d학년/.test(compact) && !found.has('declaredTotal')) {
      h.declaredTotal = parseDeclaredTotal(line); found.add('declaredTotal');
    } else if ((/연락처/.test(compact) || PHONE.test(line)) && !found.has('org')) {
      const body = afterLabel(line, '봉사활동기관');
      const split = body.split(/기\s*관\s*연\s*락\s*처|연\s*락\s*처/);
      h.org = clean(split[0]);
      const phone = (split[1] ?? body).match(PHONE);
      h.contact = phone ? phone[0].replace(/\s+/g, '') : '';
      found.add('org');
    } else if (HAS_DATE.test(line.replace(/(\d)\s*%/g, '$1월')) && !/장소|내용/.test(compact)) {
      const fixed = line.replace(/(\d)\s*%/g, '$1월');
      if (!found.has('startDate')) {
        const r = parseDateRange(afterLabel(fixed, '기간'), year);
        h.startDate = r.start; h.endDate = r.end; h.timeText = r.timeText;
        found.add('startDate');
      } else {
        const d = parseSingleDate(fixed);
        if (d) { h.confirmDate = d; found.add('confirmDate'); }
      }
    } else if (/장소/.test(compact) && !found.has('place')) {
      h.place = clean(afterLabel(line, '장소')); found.add('place');
    } else if (/내용/.test(compact) && !found.has('content')) {
      h.content = clean(afterLabel(line, '내용')); found.add('content');
    } else if (sawArea && hangulCount(line) >= 2) {
      leftovers.push(line);
    }
  }

  // 칸 이름이 깨진 줄: 장소 → 내용 순서로 채운다.
  for (const line of leftovers) {
    const value = clean(line.replace(/^[^가-힣\d]*/, ''));
    const key = !found.has('place') ? 'place' : !found.has('content') ? 'content' : null;
    if (!key) break;
    h[key] = value; found.add(key); unsure.add(key);
  }

  for (const key of ['category', 'area', 'startDate', 'org', 'place', 'content', 'confirmDate', 'declaredTotal'] as const) {
    if (h[key] === null || h[key] === '') unsure.add(key);
  }
  const order: (keyof CertHeader)[] = ['category', 'area', 'startDate', 'org', 'place', 'content', 'confirmDate', 'declaredTotal'];
  return { header: h, uncertain: order.filter((k) => unsure.has(k)) };
}
