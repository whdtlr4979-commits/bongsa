import { getStore } from '../store/current';
import type { Certificate, SchoolYear } from '../model/types';

const FORMAT = 'volunteer-hours-backup';
interface BackupPage { id: string; width: number; height: number; jpegBase64: string }
interface Backup { format: typeof FORMAT; version: 1; year: number; roster: SchoolYear['roster']; certs: Certificate[]; pages: BackupPage[] }

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** 한 학년도의 명렬표·확인서·원본 이미지를 JSON 하나로 묶는다. 만든 뒤 lastBackupAt을 기록한다. */
export async function exportBackup(year: number): Promise<Blob> {
  const y = await getStore().getYear(year);
  if (!y) throw new Error(`${year}학년도 기록이 없습니다.`);
  const certs = await getStore().listCerts(year);
  const pages: BackupPage[] = [];
  for (const c of certs) for (const id of c.pageIds) {
    const p = await getStore().getPage(id).catch(() => null);
    if (p) pages.push({ id, width: p.width, height: p.height, jpegBase64: toBase64(new Uint8Array(await p.blob.arrayBuffer())) });
  }
  const data: Backup = { format: FORMAT, version: 1, year, roster: y.roster, certs, pages };
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  await getStore().saveYear({ ...y, lastBackupAt: new Date().toISOString() });
  return blob;
}

/** 백업 파일로 그 학년도를 통째로 바꾼다. 같은 학년도가 있으면 먼저 묻는다. */
export async function importBackup(file: File): Promise<{ year: number; certs: number }> {
  let data: Backup;
  try { data = JSON.parse(await file.text()); } catch { throw new Error('백업 파일이 아닙니다.'); }
  if (data?.format !== FORMAT || data.version !== 1 || typeof data.year !== 'number' || !Array.isArray(data.certs) || !Array.isArray(data.pages)) {
    throw new Error('백업 파일이 아닙니다.');
  }
  if (await getStore().getYear(data.year) && !confirm(`${data.year}학년도 기록을 백업 내용으로 바꿀까요?`)) throw new Error('불러오기를 취소했습니다.');
  const now = new Date().toISOString();
  await getStore().replaceYear(
    { year: data.year, roster: data.roster ?? null, lastChangeAt: now, lastBackupAt: now },
    data.certs,
    data.pages.map((p) => ({ id: p.id, width: p.width, height: p.height, blob: new Blob([fromBase64(p.jpegBase64)], { type: 'image/jpeg' }) })),
  );
  return { year: data.year, certs: data.certs.length };
}
