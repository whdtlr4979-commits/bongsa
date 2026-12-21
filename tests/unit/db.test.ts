import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { localStore as db, _resetForTests } from '../../src/store/db';
import { cert } from './fixtures';

beforeEach(async () => { await _resetForTests(); });

describe('db', () => {
  it('학년도를 저장하고 불러온다', async () => {
    await db.saveYear({ year: 2026, roster: null, lastChangeAt: null, lastBackupAt: null });
    expect((await db.listYears()).map((y) => y.year)).toEqual([2026]);
    expect(await db.getYear(2025)).toBeUndefined();
  });
  it('확인서 저장·불러오기, 저장하면 lastChangeAt 갱신', async () => {
    await db.saveYear({ year: 2026, roster: null, lastChangeAt: null, lastBackupAt: null });
    const c = cert({ rows: [['10101', 2]] });
    const saved = await db.saveCert(c);
    expect(await db.listCerts(2026)).toEqual([saved]);
    expect(await db.listCerts(2025)).toEqual([]);
    expect((await db.getYear(2026))!.lastChangeAt).not.toBeNull();
  });
  it('saveCert는 판(version)을 1, 2로 올린 확인서를 돌려준다', async () => {
    const c = cert({ rows: [['10101', 2]] });
    const v1 = await db.saveCert(c);
    expect(v1.version).toBe(1);
    expect(c.version).toBeUndefined();
    const v2 = await db.saveCert(v1);
    expect(v2.version).toBe(2);
    expect((await db.getCert(c.id))!.version).toBe(2);
  });
  it('확인서를 지우면 쪽 이미지도 지운다', async () => {
    await db.saveYear({ year: 2026, roster: null, lastChangeAt: null, lastBackupAt: null });
    const pageId = await db.savePage(new Blob(['x'], { type: 'image/jpeg' }), 10, 20);
    expect((await db.getPage(pageId)).width).toBe(10);
    const c = await db.saveCert({ ...cert({ rows: [] }), pageIds: [pageId] });
    await db.deleteCert(c);
    await expect(db.getPage(pageId)).rejects.toThrow();
    expect(await db.listCerts(2026)).toEqual([]);
  });
  it('kind는 local', () => { expect(db.kind).toBe('local'); });
});
