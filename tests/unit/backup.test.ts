import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as db from '../../src/store/db';
import { exportBackup, importBackup } from '../../src/export/backup';
import { cert } from './fixtures';
import { setStore } from '../../src/store/current';
import { RemoteError } from '../../src/store/types';

beforeEach(async () => { await db._resetForTests(); vi.unstubAllGlobals(); });
const asFile = async (b: Blob, name = 'b.json') => new File([await b.arrayBuffer()], name);

describe('backup', () => {
  it('백업 → 지움 → 복원하면 명렬표·확인서·쪽 이미지가 돌아온다', async () => {
    const roster = { students: [{ id: '10101', name: '학생001' }], sourceFile: 'r.xlsx', importedAt: '' };
    await db.saveYear({ year: 2026, roster, lastChangeAt: null, lastBackupAt: null });
    const pid = await db.savePage(new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }), 10, 20);
    const c = { ...cert({ rows: [['10101', 2]] }), pageIds: [pid] };
    await db.saveCert(c);
    const blob = await exportBackup(2026);
    const json = JSON.parse(await blob.text());
    expect(json).toMatchObject({ format: 'volunteer-hours-backup', version: 1, year: 2026 });
    expect(json.pages).toEqual([{ id: pid, width: 10, height: 20, jpegBase64: 'AQID' }]);
    expect((await db.getYear(2026))!.lastBackupAt).not.toBeNull();

    await db._resetForTests();
    expect(await importBackup(await asFile(blob))).toEqual({ year: 2026, certs: 1 });
    expect(await db.listCerts(2026)).toEqual([c]);
    expect((await db.getYear(2026))!.roster).toEqual(roster);
    const p = await db.getPage(pid);
    expect(new Uint8Array(await p.blob.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });
  it('같은 학년도가 있으면 확인 뒤 통째로 바꾼다(남은 확인서 없음)', async () => {
    await db.saveYear({ year: 2026, roster: null, lastChangeAt: null, lastBackupAt: null });
    await db.saveCert(cert({ rows: [['10101', 2]] }));
    const blob = await exportBackup(2026);
    const extra = cert({ rows: [['10102', 1]] });
    await db.saveCert(extra);
    const ask = vi.fn(() => false);
    vi.stubGlobal('confirm', ask);
    await expect(importBackup(await asFile(blob))).rejects.toThrow('취소');
    expect(ask).toHaveBeenCalledWith('2026학년도 기록을 백업 내용으로 바꿀까요?');
    vi.stubGlobal('confirm', () => true);
    await importBackup(await asFile(blob));
    expect((await db.listCerts(2026)).map((c) => c.id)).not.toContain(extra.id);
    expect(await db.listCerts(2026)).toHaveLength(1);
  });
  it('다른 파일은 거부한다', async () => {
    await expect(importBackup(new File(['{"a":1}'], 'x.json'))).rejects.toThrow('백업 파일이 아닙니다');
    await expect(importBackup(new File(['not json'], 'x.json'))).rejects.toThrow('백업 파일이 아닙니다');
  });
  it('원본 이미지를 받다 연결이 끊기면 빠진 백업을 만들지 않고 알린다', async () => {
    await db.saveYear({ year: 2026, roster: null, lastChangeAt: null, lastBackupAt: null });
    const pid = await db.savePage(new Blob([new Uint8Array([1])], { type: 'image/jpeg' }), 1, 1);
    await db.saveCert({ ...cert({ rows: [] }), pageIds: [pid, 'gone'] });
    setStore({ ...db.localStore, getPage: async (id) => { if (id === pid) throw new RemoteError(); return db.localStore.getPage(id); } });
    try {
      await expect(exportBackup(2026)).rejects.toBeInstanceOf(RemoteError);
      expect((await db.getYear(2026))!.lastBackupAt).toBeNull();
    } finally { setStore(db.localStore); }
    // 원래 없는 쪽은 지금처럼 건너뛴다
    const json = JSON.parse(await (await exportBackup(2026)).text());
    expect(json.pages.map((p: { id: string }) => p.id)).toEqual([pid]);
  });
});
