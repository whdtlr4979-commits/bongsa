import { getStore } from '../store/current';
import { toBase64, fromBase64 } from '../store/base64';
import { PAGE_MISSING } from '../store/types';
import type { Certificate, SchoolYear } from '../model/types';

const FORMAT = 'volunteer-hours-backup';
interface BackupPage { id: string; width: number; height: number; jpegBase64: string }
interface Backup { format: typeof FORMAT; version: 1; year: number; roster: SchoolYear['roster']; certs: Certificate[]; pages: BackupPage[] }

/** 한 학년도의 명렬표·확인서·원본 이미지를 JSON 하나로 묶는다. 만든 뒤 lastBackupAt을 기록한다. */
export async function exportBackup(year: number): Promise<Blob> {
  const y = await getStore().getYear(year);
  if (!y) throw new Error(`${year}학년도 기록이 없습니다.`);
  const certs = await getStore().listCerts(year);
  const pages: BackupPage[] = [];
  for (const c of certs) for (const id of c.pageIds) {
    // 원래 없는 쪽만 건너뛴다. 연결이 끊긴 것은 빠진 백업이 되지 않도록 그대로 알린다.
    const p = await getStore().getPage(id).catch((e: unknown) => { if (e instanceof Error && e.message === PAGE_MISSING) return null; throw e; });
    if (p) pages.push({ id, width: p.width, height: p.height, jpegBase64: toBase64(new Uint8Array(await p.blob.arrayBuffer())) });
  }
  const data: Backup = { format: FORMAT, version: 1, year, roster: y.roster, certs, pages };
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  await getStore().saveYear({ ...y, lastBackupAt: new Date().toISOString() });
  return blob;
}

/** 백업 파일로 그 학년도를 통째로 바꾼다. 같은 학년도가 있으면 먼저 묻는다. 함께 쓸 때는 하나씩 보내며 진행을 알린다. */
export async function importBackup(file: File, onProgress?: (done: number, total: number) => void): Promise<{ year: number; certs: number }> {
  let data: Backup;
  try { data = JSON.parse(await file.text()); } catch { throw new Error('백업 파일이 아닙니다.'); }
  if (data?.format !== FORMAT || data.version !== 1 || typeof data.year !== 'number' || !Array.isArray(data.certs) || !Array.isArray(data.pages)) {
    throw new Error('백업 파일이 아닙니다.');
  }
  const ask = getStore().kind === 'shared'
    ? `${data.year}학년도 함께 쓰는 기록을 백업 내용으로 바꿀까요? 다른 선생님들의 기록도 모두 바뀝니다.`
    : `${data.year}학년도 기록을 백업 내용으로 바꿀까요?`;
  if (await getStore().getYear(data.year) && !confirm(ask)) throw new Error('불러오기를 취소했습니다.');
  const now = new Date().toISOString();
  await getStore().replaceYear(
    { year: data.year, roster: data.roster ?? null, lastChangeAt: now, lastBackupAt: now },
    data.certs,
    data.pages.map((p) => ({ id: p.id, width: p.width, height: p.height, blob: new Blob([fromBase64(p.jpegBase64)], { type: 'image/jpeg' }) })),
    onProgress,
  );
  return { year: data.year, certs: data.certs.length };
}
