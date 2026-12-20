import * as XLSX from 'xlsx';

/** 엑셀(.xlsx/.xls) 또는 CSV 파일의 첫 시트를 문자열 2차원 배열로 읽는다. */
export async function readSheetRows(file: File): Promise<string[][]> {
  const buf = await file.arrayBuffer();
  let wb: XLSX.WorkBook;
  if (/\.csv$/i.test(file.name)) {
    // 한국어 윈도우 엑셀이 만든 CSV는 EUC-KR인 경우가 많다.
    let text: string;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); }
    catch { text = new TextDecoder('euc-kr').decode(buf); }
    wb = XLSX.read(text.replace(/^\uFEFF/, ''), { type: 'string', raw: true });
  } else {
    wb = XLSX.read(buf, { type: 'array' });
  }
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: false, defval: '' });
  return rows.map((r) => r.map((c) => String(c ?? '')));
}
