import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import * as db from '../../src/store/db';
import { cert } from './fixtures';

beforeEach(async () => { await db._resetForTests(); });

describe('db', () => {
  it('학년도를 저장하고 불러온다', async () => {
    await db.saveYear({ year: 2026, roster: null, lastChangeAt: null, lastBackupAt: null });
    expect((await db.listYears()).map((y) => y.year)).toEqual([2026]);
    expect(await db.getYear(2025)).toBeUndefined();
  });
  it('확인서 저장·불러오기, 저장하면 lastChangeAt 갱신', async () => {
    await db.saveYear({ year: 2026, roster: null, lastChangeAt: null, lastBackupAt: null });
    const c = cert({ rows: [['10101', 2]] });
    await db.saveCert(c);
    expect(await db.listCerts(2026)).toEqual([c]);
    expect(await db.listCerts(2025)).toEqual([]);
    expect((await db.getYear(2026))!.lastChangeAt).not.toBeNull();
  });
  it('확인서를 지우면 쪽 이미지도 지운다', async () => {
    await db.saveYear({ year: 2026, roster: null, lastChangeAt: null, lastBackupAt: null });
    const pageId = await db.savePage(new Blob(['x'], { type: 'image/jpeg' }), 10, 20);
    expect((await db.getPage(pageId)).width).toBe(10);
    const c = { ...cert({ rows: [] }), pageIds: [pageId] };
    await db.saveCert(c);
    await db.deleteCert(c.id);
    await expect(db.getPage(pageId)).rejects.toThrow();
    expect(await db.listCerts(2026)).toEqual([]);
  });
});
