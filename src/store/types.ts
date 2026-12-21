import type { Certificate, SchoolYear } from '../model/types';

export interface PageData { blob: Blob; width: number; height: number }
export interface PageRecord extends PageData { id: string }

/** 기록을 어디에 두든(이 컴퓨터 / 함께 쓰는 기록 창구) 화면은 이 모양으로만 저장·불러오기를 한다. */
export interface Store {
  kind: 'local' | 'shared';
  listYears(): Promise<SchoolYear[]>;
  getYear(year: number): Promise<SchoolYear | undefined>;
  saveYear(y: SchoolYear): Promise<void>;
  listCerts(year: number): Promise<Certificate[]>;
  getCert(id: string): Promise<Certificate | undefined>;
  /** 저장된 판(version)을 담아 돌려준다. */
  saveCert(c: Certificate): Promise<Certificate>;
  /** c.version으로 판을 확인한다. */
  deleteCert(c: Certificate): Promise<void>;
  savePage(blob: Blob, width: number, height: number, id?: string): Promise<string>;
  getPage(id: string): Promise<PageData>;
  replaceYear(y: SchoolYear, certs: Certificate[], pages: PageRecord[], onProgress?: (done: number, total: number) => void): Promise<void>;
}

export class ConflictError extends Error {
  constructor(message = '다른 선생님이 먼저 이 확인서를 고쳤습니다.') { super(message); this.name = 'ConflictError'; }
}
export class CodeError extends Error {
  constructor(message = '접속 코드가 맞지 않습니다.') { super(message); this.name = 'CodeError'; }
}
export class LockedError extends Error {
  constructor(message = '잠시 뒤 다시 시도해 주세요.') { super(message); this.name = 'LockedError'; }
}
/** 원래 없는 쪽 이미지(이 컴퓨터·기록 창구 같은 문구) */
export const PAGE_MISSING = '원본 이미지를 찾을 수 없습니다.';
export const REMOTE_MESSAGE = '기록 창구에 연결하지 못했습니다. 웹 앱 배포 설정(접근 권한: 모든 사용자)을 확인해 주세요.';
export class RemoteError extends Error {
  constructor(message = REMOTE_MESSAGE) { super(message); this.name = 'RemoteError'; }
}
