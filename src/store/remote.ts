import type { Certificate, SchoolYear } from '../model/types';
import { toBase64, fromBase64 } from './base64';
import { CodeError, ConflictError, LockedError, RemoteError, type Store } from './types';

export const execUrl = (id: string) => `https://script.google.com/macros/s/${id}/exec`;

export type RemoteStore = Store & {
  /** 접속 코드가 맞는지 확인한다. 틀리면 CodeError, 잠겼으면 LockedError. */
  check(): Promise<void>;
  setCode(old: string | null, next: string): Promise<void>;
};

type Reply = { ok: true; data: unknown } | { ok: false; error: string; message?: string };

/** 함께 쓰는 기록 창구(Apps Script 웹 앱)에 저장하는 Store. */
export function createRemoteStore(deploymentId: string, getCode: () => string | null, fetchFn: typeof fetch = (...a) => fetch(...a)): RemoteStore {
  const url = execUrl(deploymentId);

  async function call<T>(action: string, args?: unknown): Promise<T> {
    let reply: Reply;
    try {
      const res = await fetchFn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ code: getCode() ?? undefined, action, args }),
        redirect: 'follow',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      reply = JSON.parse(await res.text());
      if (typeof reply?.ok !== 'boolean') throw new Error('형식');
    } catch {
      throw new RemoteError();
    }
    if (reply.ok) return reply.data as T;
    if (reply.error === 'code') throw new CodeError();
    if (reply.error === 'locked') throw new LockedError();
    if (reply.error === 'conflict') throw new ConflictError();
    throw new RemoteError(reply.message || undefined);
  }

  const listYears = () => call<SchoolYear[]>('listYears');
  const saveYear = (y: SchoolYear) => call<void>('saveYear', y).then(() => {});
  const saveCert = (c: Certificate) => call<Certificate>('saveCert', c);
  const savePage = async (blob: Blob, width: number, height: number, id: string = crypto.randomUUID()) =>
    call<string>('savePage', { id, width, height, base64: toBase64(new Uint8Array(await blob.arrayBuffer())) });

  return {
    kind: 'shared',
    check: () => call<void>('check').then(() => {}),
    setCode: (old, next) => call<void>('setCode', { old: old ?? undefined, new: next }).then(() => {}),
    listYears,
    getYear: async (year) => (await listYears()).find((y) => y.year === year),
    saveYear,
    listCerts: (year) => call<Certificate[]>('listCerts', year),
    getCert: async (id) => (await call<Certificate | null>('getCert', id)) ?? undefined,
    saveCert,
    deleteCert: (c) => call<void>('deleteCert', { id: c.id, version: c.version ?? 0 }).then(() => {}),
    savePage,
    getPage: async (id) => {
      const p = await call<{ width: number; height: number; base64: string }>('getPage', id);
      return { width: p.width, height: p.height, blob: new Blob([fromBase64(p.base64)], { type: 'image/jpeg' }) };
    },
    async replaceYear(y, certs, pages, onProgress) {
      const total = 1 + certs.length + pages.length;
      let done = 0;
      const step = () => onProgress?.(++done, total);
      await call<void>('clearYear', y.year);
      onProgress?.(0, total);
      await saveYear(y); step();
      for (const c of certs) { await saveCert({ ...c, version: undefined }); step(); }
      for (const p of pages) { await savePage(p.blob, p.width, p.height, p.id); step(); }
    },
  };
}
