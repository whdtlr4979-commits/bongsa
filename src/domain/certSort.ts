import type { Certificate } from '../model/types';

export type CertSort = 'date' | 'file';

const byDate = (a: Certificate, b: Certificate) =>
  (a.header.startDate ?? '').localeCompare(b.header.startDate ?? '') || a.createdAt.localeCompare(b.createdAt);
// 숫자는 크기대로(2반 < 10반), 대소문자·전각 차이는 무시
const names = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' });

/** 확인서 목록 나열. 날짜순은 시작일(같으면 먼저 올린 것), 파일 이름순은 직접 입력한 확인서를 맨 뒤에. */
export function sortCerts(certs: Certificate[], by: CertSort): Certificate[] {
  const list = [...certs];
  if (by === 'date') return list.sort(byDate);
  return list.sort((a, b) => Number(a.manual) - Number(b.manual) || names.compare(a.fileName, b.fileName) || byDate(a, b));
}
