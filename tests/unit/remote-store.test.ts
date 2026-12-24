import { describe, it, expect, beforeEach } from 'vitest';
import { loadAppsScript, type AppsScript } from '../gas/load';
import { createRemoteStore, execUrl } from '../../src/store/remote';
import { CodeError, ConflictError, RemoteError, LockedError } from '../../src/store/types';
import { cert } from './fixtures';

const ID = 'AKfycbx_abcdefghijklmnopqrstu';
const MESSAGE = '기록 창구에 연결하지 못했습니다. 웹 앱 배포 설정(접근 권한: 모든 사용자)을 확인해 주세요.';
let gas: AppsScript;
const seen: { url: string; init: RequestInit }[] = [];
const viaGas: typeof fetch = async (url, init) => {
  seen.push({ url: String(url), init: init! });
  return new Response(gas.doPost({ postData: { contents: String(init!.body) } }).getContent());
};
const client = (code: string | null) => createRemoteStore(ID, () => code, viaGas);

beforeEach(async () => { gas = loadAppsScript(); gas.설치(); seen.length = 0; await client(null).setCode(null, 'abc123'); });

describe('remote store', () => {
  it('정해진 주소로 text/plain JSON을 보낸다', async () => {
    await client('abc123').check();
    expect(execUrl(ID)).toBe(`https://script.google.com/macros/s/${ID}/exec`);
    const last = seen.at(-1)!;
    expect(last.url).toBe(execUrl(ID));
    expect(last.init.method).toBe('POST');
    expect(last.init.redirect).toBe('follow');
    expect(new Headers(last.init.headers).get('Content-Type')).toBe('text/plain;charset=utf-8');
    expect(JSON.parse(String(last.init.body))).toEqual({ code: 'abc123', action: 'check' });
  });
  it('학년 전체처럼 학생이 아주 많은 확인서도 함께 쓰기로 저장하고 다시 읽는다', async () => {
    const s = client('abc123');
    const rows: [string, number][] = Array.from({ length: 500 }, (_, i) => [`2${String(1 + Math.floor(i / 30)).padStart(2, '0')}${String(1 + (i % 30)).padStart(2, '0')}`, 2]);
    const base = cert({ rows });
    const c = await s.saveCert({ ...base, participants: base.participants.map((p, i) => ({ ...p, box: { page: 0, x0: 350.285 + i, y0: 878.6449999999999, x1: 513.3149999999999, y1: 902.1049999999999 } })) });
    expect(JSON.stringify(c).length).toBeGreaterThan(50000);
    const [back] = await s.listCerts(2026);
    expect(back).toEqual(c);
    expect(back.participants).toHaveLength(500);
  });
  it('학년도·확인서를 저장하고 목록으로 돌려받고, 쪽 이미지는 바이트 그대로 오간다', async () => {
    const s = client('abc123');
    expect(s.kind).toBe('shared');
    const y = { year: 2026, roster: { students: [{ id: '10101', name: '학생001' }], sourceFile: 'r.xlsx', importedAt: '2026-03-02T00:00:00.000Z' }, lastChangeAt: null, lastBackupAt: null };
    await s.saveYear(y);
    expect(await s.getYear(2026)).toEqual(y);
    expect(await s.getYear(2025)).toBeUndefined();
    const pid = await s.savePage(new Blob([new Uint8Array([0xff, 0xd8, 0, 200])], { type: 'image/jpeg' }), 12, 34);
    const c = await s.saveCert({ ...cert({ rows: [['10101', 2]] }), pageIds: [pid] });
    expect(c.version).toBe(1);
    expect(await s.listCerts(2026)).toEqual([c]);
    expect(await s.getCert(c.id)).toEqual(c);
    expect(await s.getCert('nope')).toBeUndefined();
    const p = await s.getPage(pid);
    expect([p.width, p.height, p.blob.type]).toEqual([12, 34, 'image/jpeg']);
    expect(new Uint8Array(await p.blob.arrayBuffer())).toEqual(new Uint8Array([0xff, 0xd8, 0, 200]));
    await s.deleteCert(c);
    expect(await s.listCerts(2026)).toEqual([]);
  });
  it('두 선생님이 같은 확인서를 열고 차례로 저장하면 뒤 사람은 ConflictError', async () => {
    const a = client('abc123'), b = client('abc123');
    const first = await a.saveCert(cert({ rows: [['10101', 2]] }));
    const forA = (await a.getCert(first.id))!, forB = (await b.getCert(first.id))!;
    await a.saveCert({ ...forA, status: 'done' });
    await expect(b.saveCert({ ...forB, status: 'review' })).rejects.toBeInstanceOf(ConflictError);
    await expect(b.deleteCert(forB)).rejects.toThrow('다른 선생님이 먼저 이 확인서를 고쳤습니다.');
  });
  it('틀린 코드는 CodeError, 잠기면 LockedError', async () => {
    await expect(client('zzz999').listYears()).rejects.toBeInstanceOf(CodeError);
    await expect(client(null).check()).rejects.toBeInstanceOf(CodeError);
    for (let i = 0; i < 30; i++) await client('zzz999').check().catch(() => {});
    await expect(client('abc123').check()).rejects.toBeInstanceOf(LockedError);
  });
  it('코드를 바꾸면 옛 코드는 CodeError', async () => {
    await client('abc123').setCode('abc123', 'qwe456');
    await expect(client('abc123').check()).rejects.toBeInstanceOf(CodeError);
    await client('qwe456').check();
    await expect(client('qwe456').setCode('qwe456', 'shrt')).rejects.toThrow('5자');
  });
  it('JSON이 아닌 답(로그인 화면 등)이나 네트워크 오류는 RemoteError와 안내 문구', async () => {
    const html = createRemoteStore(ID, () => 'abc123', async () => new Response('<!DOCTYPE html><html>로그인</html>'));
    await expect(html.check()).rejects.toBeInstanceOf(RemoteError);
    await expect(html.listYears()).rejects.toThrow(MESSAGE);
    const down = createRemoteStore(ID, () => 'abc123', async () => { throw new TypeError('Failed to fetch'); });
    await expect(down.listYears()).rejects.toThrow(MESSAGE);
    const denied = createRemoteStore(ID, () => 'abc123', async () => new Response('{"ok":true}', { status: 403 }));
    await expect(denied.listYears()).rejects.toThrow(MESSAGE);
  });
  it('replaceYear는 학년도를 비우고 명렬표·확인서·쪽을 하나씩 보내며 진행을 알린다', async () => {
    const s = client('abc123');
    const old = await s.saveCert(cert({ rows: [['10101', 1]] }));
    const y = { year: 2026, roster: null, lastChangeAt: null, lastBackupAt: null };
    const certs = [{ ...cert({ rows: [['10101', 2]] }), pageIds: ['p1'], version: 7 }, { ...cert({ rows: [] }), pageIds: ['p2', 'p3'] }];
    const pages = ['p1', 'p2', 'p3'].map((id) => ({ id, width: 1, height: 2, blob: new Blob([new Uint8Array([1])], { type: 'image/jpeg' }) }));
    const progress: [number, number][] = [];
    await s.replaceYear(y, certs, pages, (d, t) => progress.push([d, t]));
    expect(progress.at(-1)).toEqual([6, 6]);
    expect(progress.map(([d]) => d)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    const now = await s.listCerts(2026);
    expect(now.map((c) => c.id).sort()).toEqual(certs.map((c) => c.id).sort());
    expect(now.every((c) => c.version === 1)).toBe(true);
    expect(now.some((c) => c.id === old.id)).toBe(false);
    expect((await s.getPage('p3')).width).toBe(1);
  });
});
