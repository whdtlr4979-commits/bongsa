import { useState } from 'preact/hooks';
import type { SchoolYear } from '../model/types';
import { readSheetRows } from '../roster/readSheet';
import { detectMapping, parseRosterRows, type ColumnMapping } from '../roster/parseRoster';
import { getStore } from '../store/current';

type Pending = { file: File; rows: string[][] };

export function Settings({ year, onChange, extra }: { year: SchoolYear; onChange: () => void; extra?: preact.ComponentChildren }) {
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({ headerRow: 0, name: 1, id: 0 });

  async function apply(file: File, rows: string[][], m: ColumnMapping) {
    const { students, skipped } = parseRosterRows(rows, m);
    if (students.length === 0) { setMessage('학생을 한 명도 찾지 못했습니다. 열을 다시 골라 주세요.'); return; }
    await getStore().saveYear({ ...year, roster: { students, sourceFile: file.name, importedAt: new Date().toISOString() }, lastChangeAt: new Date().toISOString() });
    setPending(null);
    setMessage(`학생 ${students.length}명을 불러왔습니다${skipped.length ? `(건너뛴 줄 ${skipped.length}개)` : ''}.`);
    onChange();
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setMessage(null);
    try {
      const rows = await readSheetRows(file);
      const m = detectMapping(rows);
      if (m) await apply(file, rows, m);
      else { setPending({ file, rows }); setMapping({ headerRow: 0, name: 1, id: 0 }); }
    } catch {
      setMessage('엑셀 파일을 읽지 못했습니다. .xlsx, .xls, .csv 파일인지 확인해 주세요.');
    }
  }

  const cols = pending ? Math.max(...pending.rows.slice(0, 10).map((r) => r.length)) : 0;
  const colSelect = (label: string, key: 'id' | 'grade' | 'cls' | 'no' | 'name') => (
    <label>
      {label}
      <select value={mapping[key] ?? ''} onChange={(e) => { const v = (e.target as HTMLSelectElement).value; setMapping({ ...mapping, [key]: v === '' ? undefined : Number(v) }); }}>
        <option value="">없음</option>
        {Array.from({ length: cols }, (_, i) => <option value={i}>{i + 1}열</option>)}
      </select>
    </label>
  );

  return (
    <>
    <section class="panel">
      <h2>명렬표</h2>
      {year.roster
        ? <p>현재 명렬표: {year.roster.sourceFile} (학생 {year.roster.students.length}명). 다시 올리면 바뀌며, 저장된 확인서는 학번으로 그대로 연결됩니다.</p>
        : <p>학번과 이름이 든 명렬표 엑셀을 올려 주세요. 확인서에서는 학번만 읽고 이름은 명렬표에서 가져옵니다.</p>}
      <label class="file">
        명렬표 파일
        <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => { const i = e.target as HTMLInputElement; onFile(i.files?.[0]); i.value = ''; }} />
      </label>
      {message && <p class="notice" role="status">{message}</p>}
      {pending && (
        <div class="mapping">
          <p>머리글을 자동으로 찾지 못했습니다. 아래 미리보기를 보고 열을 골라 주세요. 학번 열이 없으면 학년·반·번호 열을 고릅니다.</p>
          <div class="scroll"><table class="preview"><tbody>
            {pending.rows.slice(0, 10).map((r, i) => <tr><th>{i + 1}줄</th>{Array.from({ length: cols }, (_, c) => <td>{r[c] ?? ''}</td>)}</tr>)}
          </tbody></table></div>
          <div class="row">
            <label>머리글 줄
              <select value={mapping.headerRow} onChange={(e) => setMapping({ ...mapping, headerRow: Number((e.target as HTMLSelectElement).value) })}>
                {Array.from({ length: Math.min(10, pending.rows.length) }, (_, i) => <option value={i}>{i + 1}줄</option>)}
              </select>
            </label>
            {colSelect('학번', 'id')}{colSelect('학년', 'grade')}{colSelect('반', 'cls')}{colSelect('번호', 'no')}{colSelect('이름', 'name')}
          </div>
          <button class="primary" onClick={() => apply(pending.file, pending.rows, mapping)}>이 열로 불러오기</button>
        </div>
      )}
    </section>
    {extra}
    </>
  );
}
