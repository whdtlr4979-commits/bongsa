import { openDB, deleteDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Certificate, SchoolYear } from '../model/types';
import { PAGE_MISSING, type PageRecord, type Store } from './types';
interface Schema extends DBSchema {
  years: { key: number; value: SchoolYear };
  certs: { key: string; value: Certificate; indexes: { year: number } };
  pages: { key: string; value: PageRecord };
}

const NAME = 'volunteer-hours';
let dbp: Promise<IDBPDatabase<Schema>> | null = null;

function db() {
  dbp ??= openDB<Schema>(NAME, 1, {
    upgrade(d) {
      d.createObjectStore('years', { keyPath: 'year' });
      d.createObjectStore('certs', { keyPath: 'id' }).createIndex('year', 'year');
      d.createObjectStore('pages', { keyPath: 'id' });
    },
  });
  return dbp;
}

export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export async function listYears(): Promise<SchoolYear[]> { return (await db()).getAll('years'); }
export async function getYear(year: number): Promise<SchoolYear | undefined> { return (await db()).get('years', year); }
export async function saveYear(y: SchoolYear): Promise<void> { await (await db()).put('years', y); }

async function touch(year: number) {
  const y = await getYear(year);
  if (y) await saveYear({ ...y, lastChangeAt: new Date().toISOString() });
}

export async function listCerts(year: number): Promise<Certificate[]> { return (await db()).getAllFromIndex('certs', 'year', year); }
export async function getCert(id: string): Promise<Certificate | undefined> { return (await db()).get('certs', id); }
export async function saveCert(c: Certificate): Promise<void> {
  await (await db()).put('certs', c);
  await touch(c.year);
}
export async function deleteCert(id: string): Promise<void> {
  const d = await db();
  const c = await d.get('certs', id);
  if (!c) return;
  const tx = d.transaction(['certs', 'pages'], 'readwrite');
  await Promise.all([tx.objectStore('certs').delete(id), ...c.pageIds.map((p) => tx.objectStore('pages').delete(p)), tx.done]);
  await touch(c.year);
}

export async function savePage(blob: Blob, width: number, height: number, id = newId()): Promise<string> {
  await (await db()).put('pages', { id, blob, width, height });
  return id;
}
export async function getPage(id: string): Promise<{ blob: Blob; width: number; height: number }> {
  const p = await (await db()).get('pages', id);
  if (!p) throw new Error(PAGE_MISSING);
  return { blob: p.blob, width: p.width, height: p.height };
}

/** 한 학년도를 통째로 바꾼다: 그 학년도의 확인서와 원본 이미지를 지우고 넘겨받은 것으로 채운다. */
export async function replaceYear(y: SchoolYear, certs: Certificate[], pages: PageRecord[]): Promise<void> {
  const d = await db();
  const old = await d.getAllFromIndex('certs', 'year', y.year);
  const tx = d.transaction(['years', 'certs', 'pages'], 'readwrite');
  const cs = tx.objectStore('certs'), ps = tx.objectStore('pages');
  await Promise.all([
    ...old.map((c) => cs.delete(c.id)), ...old.flatMap((c) => c.pageIds.map((p) => ps.delete(p))),
    tx.objectStore('years').put(y), ...certs.map((c) => cs.put(c)), ...pages.map((p) => ps.put(p)), tx.done,
  ]);
}

/** 이 컴퓨터(IndexedDB) 저장소. 혼자 쓰므로 판 충돌은 확인하지 않고 판만 올린다. */
export const localStore: Store = {
  kind: 'local',
  listYears, getYear, saveYear, listCerts, getCert, savePage, getPage,
  async saveCert(c) {
    const saved = { ...c, version: (c.version ?? 0) + 1 };
    await saveCert(saved);
    return saved;
  },
  async deleteCert(c) { await deleteCert(c.id); },
  async replaceYear(y, certs, pages, onProgress) {
    await replaceYear(y, certs, pages);
    const total = 1 + certs.length + pages.length;
    onProgress?.(total, total);
  },
};

/** 시험 전용: DB를 지우고 새로 연다. */
export async function _resetForTests(): Promise<void> {
  if (dbp) (await dbp).close();
  dbp = null;
  await deleteDB(NAME);
}
