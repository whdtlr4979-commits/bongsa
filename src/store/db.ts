import { openDB, deleteDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Certificate, SchoolYear } from '../model/types';

interface PageRecord { id: string; blob: Blob; width: number; height: number }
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
  if (!p) throw new Error('원본 이미지를 찾을 수 없습니다.');
  return { blob: p.blob, width: p.width, height: p.height };
}

/** 시험 전용: DB를 지우고 새로 연다. */
export async function _resetForTests(): Promise<void> {
  if (dbp) (await dbp).close();
  dbp = null;
  await deleteDB(NAME);
}
