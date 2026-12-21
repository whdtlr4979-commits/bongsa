const ID_RE = /^[A-Za-z0-9_-]{20,}$/;
const EXEC_RE = /^\/(?:a\/macros\/[^/]+|macros)\/s\/([^/]+)\/exec\/?$/;
export const SITE = 'https://whdtlr4979-commits.github.io/bongsa/';

/** 배포 ID 또는 https://script.google.com/…/s/<ID>/exec 주소에서 ID만 꺼낸다. 다른 주소는 받지 않는다. */
export function parseDeploymentId(input: string): string | null {
  const t = input.trim();
  if (ID_RE.test(t)) return t;
  let u: URL;
  try { u = new URL(t); } catch { return null; }
  if (u.protocol !== 'https:' || u.hostname !== 'script.google.com') return null;
  const m = EXEC_RE.exec(u.pathname);
  return m && ID_RE.test(m[1]) ? m[1] : null;
}

/** 이 학교 기록 창구의 배포 ID. 정해 두면 기본 주소로 열 때 바로 이 창구로 함께 쓴다(?solo=1이면 혼자 쓰기). */
export const DEFAULT_DEPLOYMENT: string | null = 'AKfycbxodEu-lWUB6Ow5h3f26zBGpa-ySaqk9xCFCXYiM1iorjwSvuJ1Kf_SavtSzjBJdLTOXA';

/** 다른 선생님께 보낼 링크. 접속 코드는 넣지 않는다. 기본 창구면 기본 주소 그대로다. */
export const sharedLink = (id: string, defaultId: string | null = DEFAULT_DEPLOYMENT): string => (id === defaultId ? SITE : `${SITE}?s=${id}`);

/** 이 주소로 열었을 때 쓸 기록 창구. null이면 혼자 쓰기. 압축 파일(file://) 판은 기본 창구를 쓰지 않는다. */
export function deploymentFromLocation(search: string, protocol = 'https:', defaultId: string | null = DEFAULT_DEPLOYMENT): string | null {
  const q = new URLSearchParams(search);
  if (q.has('solo')) return null;
  const id = q.get('s');
  if (id) return ID_RE.test(id) ? id : null;
  return protocol === 'file:' ? null : defaultId;
}

const key = (id: string) => `volunteer-hours.code.${id}`;
/** persist면 이 컴퓨터(localStorage)에, 아니면 이 탭(sessionStorage)에만 둔다. */
export function rememberCode(id: string, code: string, persist: boolean): void {
  forgetCode(id);
  (persist ? localStorage : sessionStorage).setItem(key(id), code);
}
export function recallCode(id: string): string | null {
  return sessionStorage.getItem(key(id)) ?? localStorage.getItem(key(id));
}
export function forgetCode(id: string): void {
  sessionStorage.removeItem(key(id));
  localStorage.removeItem(key(id));
}
