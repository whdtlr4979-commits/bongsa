/** 5자리 학번: 학년(1) + 반(2) + 번호(2). 예: 10114 */
export type StudentId = string;
export interface Student { id: StudentId; name: string }
export interface Roster { students: Student[]; sourceFile: string; importedAt: string }
export type Category = '교육과정내' | '교육과정외' | null;
export type Area = '이웃돕기' | '환경보호' | '캠페인' | null;
export interface CertHeader {
  category: Category;
  area: Area;
  startDate: string | null;
  endDate: string | null;
  timeText: string;
  org: string;
  contact: string;
  place: string;
  content: string;
  confirmDate: string | null;
  declaredTotal: number | null;
}
export type RowFlag = 'ok' | 'unknown-id' | 'no-hours' | 'duplicate';
export interface Box { page: number; x0: number; y0: number; x1: number; y1: number }
export interface Participant {
  studentId: string;
  hours: number | null;
  flag: RowFlag;
  suggestions: StudentId[];
  box?: Box;
}
export interface Certificate {
  id: string;
  year: number;
  fileName: string;
  pageIds: string[];
  header: CertHeader;
  participants: Participant[];
  status: 'review' | 'done';
  manual: boolean;
  /** OCR이 확신하지 못한 윗부분 항목(검토 화면에서 노랗게 표시). 고치면 빠진다. */
  uncertain?: (keyof CertHeader)[];
  /** 명렬표에 없어 저장하지 않은 학생 수(이름·학번은 저장하지 않는다). */
  excludedCount?: number;
  /** 저장할 때마다 1씩 오르는 판. 함께 쓰기에서 동시 고치기를 알아챈다. */
  version?: number;
  createdAt: string;
  updatedAt: string;
}
export interface SchoolYear { year: number; roster: Roster | null; lastChangeAt: string | null; lastBackupAt: string | null }

export const emptyHeader = (): CertHeader => ({
  category: null, area: null, startDate: null, endDate: null, timeText: '',
  org: '', contact: '', place: '', content: '', confirmDate: null, declaredTotal: null,
});
