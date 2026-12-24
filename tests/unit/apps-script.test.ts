import { describe, it, expect, beforeEach } from 'vitest';
import { loadAppsScript, type AppsScript } from '../gas/load';
import { cert } from './fixtures';

let gas: AppsScript;
/** vm 문맥에서 만든 객체를 이 문맥 객체로 바꿔 비교한다. */
const call = (req: unknown) => JSON.parse(JSON.stringify(gas.handle(req)));
const as = (code: string) => (action: string, args?: unknown) => call({ code, action, args });

beforeEach(() => { gas = loadAppsScript(); gas.설치(); });

describe('접속 코드', () => {
  it('설치 뒤 코드가 없으면 setup, 5자 미만은 bad, 5자는 된다', () => {
    expect(call({ action: 'check' })).toMatchObject({ ok: false, error: 'setup' });
    expect(call({ action: 'setCode', args: { new: 'abc1' } })).toMatchObject({ ok: false, error: 'bad', message: '접속 코드는 5자 이상이어야 합니다.' });
    expect(call({ action: 'setCode', args: { new: 'abc12' } })).toEqual({ ok: true, data: null });
    expect(as('abc12')('check')).toEqual({ ok: true, data: null });
  });
  it('맞는 코드만 통과하고, 원문은 어디에도 저장하지 않는다', () => {
    call({ action: 'setCode', args: { new: 'abc123' } });
    expect(as('abc123')('check')).toEqual({ ok: true, data: null });
    expect(as('zzz999')('check')).toMatchObject({ ok: false, error: 'code', message: '접속 코드가 맞지 않습니다.' });
    const stored = JSON.stringify([...gas.fakes.props.entries()]);
    expect(stored).not.toContain('abc123');
    expect(gas.fakes.props.get('CODE_HASH')).toBeTruthy();
  });
  it('코드를 바꾸려면 지금 코드가 맞아야 하고, 바꾸면 옛 코드는 안 된다', () => {
    call({ action: 'setCode', args: { new: 'abc123' } });
    expect(call({ action: 'setCode', args: { old: 'wrong', new: 'qwe123' } })).toMatchObject({ ok: false, error: 'code' });
    expect(call({ action: 'setCode', args: { new: 'qwe123' } })).toMatchObject({ ok: false, error: 'code' });
    expect(call({ action: 'setCode', args: { old: 'abc123', new: 'qwe123' } })).toEqual({ ok: true, data: null });
    expect(as('abc123')('check')).toMatchObject({ ok: false, error: 'code' });
    expect(as('qwe123')('check')).toEqual({ ok: true, data: null });
  });
  it('틀릴 때마다 2초 늦게 답하고, 30번 넘게 틀리면 10분 동안 맞는 코드도 막는다', () => {
    call({ action: 'setCode', args: { new: 'abc123' } });
    for (let i = 0; i < 30; i++) expect(as('wrong1')('check').error).toBe('code');
    expect(gas.fakes.sleeps).toEqual(Array(30).fill(2000));
    expect(as('wrong1')('check')).toMatchObject({ ok: false, error: 'locked', message: '잠시 뒤 다시 시도해 주세요.' });
    expect(as('abc123')('check')).toMatchObject({ ok: false, error: 'locked' });
    gas.fakes.clock.now += 9 * 60_000;
    expect(as('abc123')('check').error).toBe('locked');
    gas.fakes.clock.now += 60_001;
    expect(as('abc123')('check')).toEqual({ ok: true, data: null });
  });
});

describe('기록', () => {
  beforeEach(() => { call({ action: 'setCode', args: { new: 'abc123' } }); });
  const ok = (action: string, args?: unknown) => {
    const r = as('abc123')(action, args);
    if (!r.ok) throw new Error(`${action}: ${r.error} ${r.message}`);
    return r.data;
  };
  const roster = (n: number) => ({ students: Array.from({ length: n }, (_, i) => ({ id: `1010${i + 1}`, name: `학생00${i + 1}` })), sourceFile: '명렬표.xlsx', importedAt: '2026-03-02T09:00:00.000Z' });

  it('학년도와 명렬표를 저장하면 그대로 돌아오고, 다시 저장하면 명렬표를 통째로 바꾼다', () => {
    const y = { year: 2026, roster: roster(3), lastChangeAt: null, lastBackupAt: null };
    ok('saveYear', y);
    ok('saveYear', { year: 2025, roster: null, lastChangeAt: null, lastBackupAt: '2025-12-01T00:00:00.000Z' });
    const years = ok('listYears');
    expect(years.find((v: { year: number }) => v.year === 2026)).toEqual(y);
    expect(years.find((v: { year: number }) => v.year === 2025)).toEqual({ year: 2025, roster: null, lastChangeAt: null, lastBackupAt: '2025-12-01T00:00:00.000Z' });
    ok('saveYear', { ...y, roster: roster(2) });
    expect(ok('listYears').find((v: { year: number }) => v.year === 2026).roster.students).toHaveLength(2);
  });
  it('확인서 판: 새로 1, 다시 2, 낡은 판으로 저장·삭제하면 conflict', () => {
    ok('saveYear', { year: 2026, roster: null, lastChangeAt: null, lastBackupAt: null });
    const c = cert({ rows: [['10101', 2]] });
    const v1 = ok('saveCert', c);
    expect(v1.version).toBe(1);
    const v2 = ok('saveCert', v1);
    expect(v2.version).toBe(2);
    expect(as('abc123')('saveCert', v1)).toMatchObject({ ok: false, error: 'conflict', message: '다른 선생님이 먼저 이 확인서를 고쳤습니다.' });
    expect(as('abc123')('deleteCert', { id: c.id, version: 1 })).toMatchObject({ ok: false, error: 'conflict' });
    expect(ok('getCert', c.id)).toEqual(v2);
    expect(ok('listCerts', 2026)).toEqual([v2]);
    expect(ok('listYears')[0].lastChangeAt).not.toBeNull();
  });
  it('확인서를 지우면 행이 사라지고 그 쪽 이미지는 휴지통으로 간다', () => {
    ok('savePage', { id: 'p1', width: 10, height: 20, base64: 'AQID' });
    const c = ok('saveCert', { ...cert({ rows: [] }), pageIds: ['p1'] });
    ok('deleteCert', { id: c.id, version: c.version });
    expect(ok('listCerts', 2026)).toEqual([]);
    expect(ok('getCert', c.id)).toBeNull();
    expect(gas.fakes.files.find((f) => f.getName() === 'p1.jpg')!.isTrashed()).toBe(true);
    expect(as('abc123')('getPage', 'p1').ok).toBe(false);
  });
  it('지워진 확인서를 다른 사람이 저장하거나 지우면 conflict', () => {
    const c = ok('saveCert', cert({ rows: [] }));
    ok('deleteCert', { id: c.id, version: 1 });
    expect(as('abc123')('saveCert', c).error).toBe('conflict');
    expect(as('abc123')('deleteCert', { id: c.id, version: 1 }).error).toBe('conflict');
  });
  it('쪽 이미지는 바이트와 크기가 그대로 돌아온다', () => {
    expect(ok('savePage', { id: 'p9', width: 1240, height: 1754, base64: '/9j/AAEC' })).toBe('p9');
    expect(ok('getPage', 'p9')).toEqual({ width: 1240, height: 1754, base64: '/9j/AAEC' });
  });
  it('clearYear는 그 학년도 확인서와 쪽만 지운다', () => {
    ok('savePage', { id: 'a', width: 1, height: 1, base64: 'AQ==' });
    ok('savePage', { id: 'b', width: 1, height: 1, base64: 'Ag==' });
    const c26 = ok('saveCert', { ...cert({ rows: [] }), pageIds: ['a'] });
    const c25 = ok('saveCert', { ...cert({ rows: [] }), year: 2025, pageIds: ['b'] });
    ok('clearYear', 2026);
    expect(ok('listCerts', 2026)).toEqual([]);
    expect(ok('listCerts', 2025)).toEqual([c25]);
    expect(as('abc123')('getPage', 'a').ok).toBe(false);
    expect(ok('getPage', 'b').base64).toBe('Ag==');
    expect(c26.id).not.toBe(c25.id);
  });
  // 학년 전체처럼 학생이 많은 확인서: JSON이 칸 하나(5만 자)를 넘는다
  const big = (n: number, base = cert({ rows: [] })) => ({
    ...base, pageIds: ['p1', 'p2'],
    participants: Array.from({ length: n }, (_, i) => ({
      studentId: `2${String(1 + Math.floor(i / 30)).padStart(2, '0')}${String(1 + (i % 30)).padStart(2, '0')}`, hours: 2, flag: 'ok', suggestions: [],
      box: { page: i % 2, x0: 350.285 + i, y0: 878.6449999999999 + i, x1: 513.3149999999999, y1: 902.1049999999999 },
    })),
  });
  it('칸 하나를 넘는 긴 확인서도 여러 칸에 나눠 저장하고 그대로 읽는다', () => {
    const c = big(600);
    expect(JSON.stringify(c).length).toBeGreaterThan(90000);
    const saved = ok('saveCert', c);
    expect(saved.participants).toHaveLength(600);
    const got = ok('getCert', c.id);
    expect(got).toEqual(saved);
    expect(ok('listCerts', 2026)).toEqual([saved]);
    // 고쳐 저장해도 된다
    const again = ok('saveCert', { ...got, status: 'done' });
    expect(ok('getCert', c.id)).toEqual(again);
  });
  it('긴 확인서를 짧게 고치면 남던 칸을 비운다', () => {
    const saved = ok('saveCert', big(600));
    const short = ok('saveCert', { ...saved, participants: saved.participants.slice(0, 3) });
    expect(ok('getCert', saved.id)).toEqual(short);
    expect(ok('getCert', saved.id).participants).toHaveLength(3);
  });
  it('짧던 확인서를 시트 열 수(26열)보다 길게 고쳐도 저장한다', () => {
    const saved = ok('saveCert', cert({ rows: [] }));
    const huge = ok('saveCert', big(7000, saved));
    expect(JSON.stringify(huge).length).toBeGreaterThan(45000 * 22);
    expect(ok('getCert', saved.id)).toEqual(huge);
  });
  it('긴 확인서가 있어도 다른 학년도 비우기가 된다', () => {
    const long25 = ok('saveCert', { ...big(600), year: 2025 });
    ok('saveCert', cert({ rows: [] }));
    ok('clearYear', 2026);
    expect(ok('listCerts', 2025)).toEqual([long25]);
    expect(ok('listCerts', 2026)).toEqual([]);
  });
  it('수식이나 숫자처럼 보이는 글자도 글자 그대로 저장한다', () => {
    const c = ok('saveCert', { ...cert({ rows: [] }), fileName: '=SUM(A1)' });
    expect(ok('getCert', c.id).fileName).toBe('=SUM(A1)');
    const y = { year: 2026, roster: { students: [{ id: '10101', name: '=1+1' }], sourceFile: '0123', importedAt: '2026-03-02T09:00:00.000Z' }, lastChangeAt: null, lastBackupAt: null };
    ok('saveYear', y);
    expect(ok('listYears')[0]).toEqual(y);
  });
});

describe('doPost', () => {
  it('JSON 본문을 받아 JSON 텍스트로 답한다', () => {
    gas.handle({ action: 'setCode', args: { new: 'abc123' } });
    const out = gas.doPost({ postData: { contents: JSON.stringify({ code: 'abc123', action: 'check' }) } });
    expect(out.getMimeType()).toBe(gas.fakes.JSON_MIME);
    expect(JSON.parse(out.getContent())).toEqual({ ok: true, data: null });
  });
  it('JSON이 아니거나 모르는 동작이면 bad', () => {
    expect(JSON.parse(gas.doPost({ postData: { contents: '<html>' } }).getContent())).toMatchObject({ ok: false, error: 'bad' });
    gas.handle({ action: 'setCode', args: { new: 'abc123' } });
    expect(JSON.parse(gas.doPost({ postData: { contents: JSON.stringify({ code: 'abc123', action: 'dropAll' }) } }).getContent())).toMatchObject({ ok: false, error: 'bad' });
  });
  it('설치 전이면 setup', () => {
    const fresh = loadAppsScript();
    fresh.handle({ action: 'setCode', args: { new: 'abc123' } });
    expect(JSON.parse(JSON.stringify(fresh.handle({ code: 'abc123', action: 'listYears' })))).toMatchObject({ ok: false, error: 'setup' });
  });
  it('설치를 두 번 해도 시트와 폴더를 하나만 만든다', () => {
    gas.설치();
    expect(gas.fakes.spreadsheets.size).toBe(1);
    expect(gas.fakes.folders.size).toBe(1);
  });
});

describe('긴 확인서를 자른 조각이 작은따옴표로 시작해도', () => {
  for (const keepQuote of [false, true]) {
    it(`글자를 잃지 않는다(시트가 작은따옴표를 ${keepQuote ? '남김' : '뗌'})`, () => {
      const g = loadAppsScript();
      g.fakes.keepQuote = keepQuote;
      g.설치();
      g.handle({ action: 'setCode', args: { new: 'abc123' } });
      const c = (action: string, args?: unknown) => JSON.parse(JSON.stringify(g.handle({ code: 'abc123', action, args })));
      const base = cert({ rows: [] });
      // JSON의 45000번째 글자(첫 조각이 끝나는 곳)부터 작은따옴표가 오도록 파일 이름을 맞춘다
      const at = JSON.stringify({ ...base, fileName: 'X' }).indexOf('"X"') + 1;
      const fileName = 'a'.repeat(45000 - at) + "''''" + 'b'.repeat(20);
      const saved = c('saveCert', { ...base, fileName });
      expect(saved.ok).toBe(true);
      expect(c('getCert', base.id).data.fileName).toBe(fileName);
    });
  }
});

describe('시트가 작은따옴표를 값에 남기더라도', () => {
  it('확인서·명렬표를 그대로 읽는다', () => {
    const kept = loadAppsScript();
    // 실제 시트 동작을 확인할 수 없으므로, 작은따옴표가 값에 남는 시트에서도 읽을 수 있어야 한다.
    kept.fakes.keepQuote = true;
    kept.설치();
    const c = (action: string, args?: unknown) => JSON.parse(JSON.stringify(kept.handle({ code: 'abc123', action, args })));
    kept.handle({ action: 'setCode', args: { new: 'abc123' } });
    const y = { year: 2026, roster: { students: [{ id: '10101', name: '학생001' }], sourceFile: 'r.xlsx', importedAt: '2026-03-02T09:00:00.000Z' }, lastChangeAt: null, lastBackupAt: null };
    expect(c('saveYear', y).ok).toBe(true);
    expect(c('listYears').data).toEqual([y]);
    const saved = c('saveCert', cert({ rows: [['10101', 2]] })).data;
    expect(c('listCerts', 2026).data).toEqual([saved]);
    expect(c('saveCert', saved).data.version).toBe(2);
  });
});
