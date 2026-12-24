import { createHash, randomUUID } from 'node:crypto';

/** Apps Script가 쓰는 구글 서비스 중 Code.js가 부르는 것만 흉내 낸다. 시트 값은 실제처럼 숫자로 바뀌고, 작은따옴표로 시작하면 글자로 남는다. */
type Cell = string | number;
const signed = (buf: Uint8Array) => Array.from(buf, (b) => (b > 127 ? b - 256 : b));
const unsigned = (bytes: number[]) => Uint8Array.from(bytes, (b) => b & 255);

/** 구글 시트 칸 하나에 넣을 수 있는 글자 수 */
export const CELL_MAX = 50000;
function toCell(v: unknown, keepQuote = false): Cell {
  if (typeof v === 'number') return v;
  const s = v == null ? '' : String(v);
  if (s.length > CELL_MAX) throw new Error(`입력한 텍스트가 한 셀에 넣을 수 있는 최대 글자 수(${CELL_MAX}자)를 초과합니다.`);
  if (s.startsWith("'")) return keepQuote ? s : s.slice(1);
  if (s.startsWith('=')) return '#ERROR!';
  if (s.trim() !== '' && !Number.isNaN(Number(s))) return Number(s);
  return s;
}

type Opts = { keepQuote: boolean };
class FakeSheet {
  rows: Cell[][] = [];
  maxRows = 1000;
  maxCols = 26; // 새 시트는 A~Z 열
  constructor(public name: string, private opts: Opts) {}
  getName() { return this.name; }
  setName(n: string) { this.name = n; return this; }
  getLastRow() { return this.rows.length; }
  getMaxRows() { return this.maxRows; }
  insertRowsAfter(_after: number, n: number) { this.maxRows += n; return this; }
  getMaxColumns() { return this.maxCols; }
  insertColumnsAfter(_after: number, n: number) { this.maxCols += n; return this; }
  appendRow(values: unknown[]) {
    this.rows.push(values.map((v) => toCell(v, this.opts.keepQuote)));
    this.maxRows = Math.max(this.maxRows, this.rows.length);
    this.maxCols = Math.max(this.maxCols, values.length); // appendRow는 열을 알아서 늘린다
    return this;
  }
  deleteRow(r: number) { this.deleteRows(r, 1); return this; }
  deleteRows(start: number, n: number) {
    if (start < 1 || start + n - 1 > this.rows.length) throw new Error('범위 밖 행');
    this.rows.splice(start - 1, n);
    this.maxRows -= n;
    return this;
  }
  getDataRange() {
    const rows = this.rows;
    return { getValues: () => rows.map((r) => [...r]) };
  }
  getRange(r: number, c: number, nr = 1, nc = 1) {
    if (r < 1 || c !== 1 || r + nr - 1 > this.maxRows || c + nc - 1 > this.maxCols) throw new Error('범위가 시트 크기를 넘습니다');
    return {
      setValues: (values: unknown[][]) => {
        if (values.length !== nr || values.some((v) => v.length !== nc)) throw new Error('값 크기가 범위와 다릅니다');
        values.forEach((v, i) => {
          while (this.rows.length < r + i) this.rows.push([]);
          this.rows[r - 1 + i] = v.map((x) => toCell(x, this.opts.keepQuote));
        });
      },
    };
  }
}

class FakeSpreadsheet {
  sheets: FakeSheet[];
  constructor(public id: string, public name: string, private opts: Opts) { this.sheets = [new FakeSheet('시트1', opts)]; }
  getId() { return this.id; }
  getSheets() { return this.sheets; }
  getSheetByName(n: string) { return this.sheets.find((s) => s.name === n) ?? null; }
  insertSheet(n: string) { const s = new FakeSheet(n, this.opts); this.sheets.push(s); return s; }
}

class FakeBlob {
  constructor(public bytes: number[], public contentType: string, public name: string) {}
  getBytes() { return [...this.bytes]; }
  getName() { return this.name; }
  getContentType() { return this.contentType; }
}

class FakeFile {
  trashed = false;
  description = '';
  constructor(public id: string, public blob: FakeBlob, public folderId: string) {}
  getId() { return this.id; }
  getName() { return this.blob.name; }
  getBlob() { return this.blob; }
  setTrashed(t: boolean) { this.trashed = t; return this; }
  isTrashed() { return this.trashed; }
  setDescription(d: string) { this.description = d; return this; }
  getDescription() { return this.description; }
}

const iterator = <T>(items: T[]) => { let i = 0; return { hasNext: () => i < items.length, next: () => items[i++] }; };

export function createFakes() {
  const clock = { now: Date.UTC(2026, 11, 21, 0, 0, 0) };
  const props = new Map<string, string>();
  const cache = new Map<string, { value: string; until: number }>();
  const sleeps: number[] = [];
  const spreadsheets = new Map<string, FakeSpreadsheet>();
  const folders = new Map<string, { id: string; name: string }>();
  const files: FakeFile[] = [];
  const JSON_MIME = 'application/json';
  let locked = false;
  /** 참이면 작은따옴표를 값에 그대로 남기는 시트를 흉내 낸다. */
  const opts: Opts = { keepQuote: false };

  const folder = (id: string) => ({
    getId: () => id,
    createFile: (blob: FakeBlob) => { const f = new FakeFile(randomUUID(), blob, id); files.push(f); return f; },
    getFilesByName: (name: string) => iterator(files.filter((f) => f.folderId === id && f.getName() === name)),
  });

  const globals = {
    __now: () => clock.now,
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => props.get(k) ?? null,
        setProperty: (k: string, v: string) => { props.set(k, String(v)); },
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k: string) => { const e = cache.get(k); return e && e.until > clock.now ? e.value : null; },
        put: (k: string, v: string, ttl = 600) => { cache.set(k, { value: String(v), until: clock.now + ttl * 1000 }); },
      }),
    },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => { if (locked) throw new Error('잠금이 이미 잡혀 있습니다'); locked = true; },
        releaseLock: () => { locked = false; },
      }),
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      computeDigest: (_alg: string, s: string) => signed(createHash('sha256').update(s, 'utf8').digest()),
      base64Encode: (bytes: number[]) => Buffer.from(unsigned(bytes)).toString('base64'),
      base64Decode: (s: string) => signed(Buffer.from(s, 'base64')),
      newBlob: (bytes: number[], type: string, name: string) => new FakeBlob([...bytes], type, name),
      sleep: (ms: number) => { sleeps.push(ms); },
      getUuid: () => randomUUID(),
    },
    SpreadsheetApp: {
      create: (name: string) => { const s = new FakeSpreadsheet(randomUUID(), name, opts); spreadsheets.set(s.id, s); return s; },
      openById: (id: string) => { const s = spreadsheets.get(id); if (!s) throw new Error('없는 시트'); return s; },
    },
    DriveApp: {
      createFolder: (name: string) => { const id = randomUUID(); folders.set(id, { id, name }); return folder(id); },
      getFolderById: (id: string) => { if (!folders.has(id)) throw new Error('없는 폴더'); return folder(id); },
    },
    ContentService: {
      MimeType: { JSON: JSON_MIME, TEXT: 'text/plain' },
      createTextOutput: (content = '') => {
        let mime = 'text/plain';
        const out = { getContent: () => content, getMimeType: () => mime, setMimeType: (m: string) => { mime = m; return out; } };
        return out;
      },
    },
  };
  return {
    get keepQuote() { return opts.keepQuote; },
    set keepQuote(v: boolean) { opts.keepQuote = v; },
    globals, clock, props, sleeps, spreadsheets, folders, files, JSON_MIME, isLocked: () => locked };
}
export type Fakes = ReturnType<typeof createFakes>;
