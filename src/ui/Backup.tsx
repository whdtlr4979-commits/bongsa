import { useState } from 'preact/hooks';
import type { SchoolYear } from '../model/types';
import { exportBackup, importBackup } from '../export/backup';
import { download } from '../export/excel';

const today = () => { const d = new Date(); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`; };
export const needsBackup = (y: SchoolYear) => !!y.lastChangeAt && (!y.lastBackupAt || y.lastChangeAt > y.lastBackupAt);

/** 백업 파일을 골라 불러오는 입력. 첫 화면과 설정 탭에서 함께 쓴다. */
export function BackupImport({ onImported }: { onImported: (year: number) => void }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [progress, setProgress] = useState<[number, number] | null>(null);
  async function pick(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    let last: [number, number] | null = null;
    setMsg(null); setProgress(null);
    try {
      const r = await importBackup(file, (d, t) => { last = [d, t]; setProgress(last); });
      setMsg({ ok: true, text: `${r.year}학년도 확인서 ${r.certs}건을 불러왔습니다.` });
      onImported(r.year);
    } catch (err) {
      const at = last as [number, number] | null;
      setMsg({ ok: false, text: (err as Error).message + (at && at[0] < at[1] ? ` (${at[0]}/${at[1]}에서 멈췄습니다. 다시 불러오면 처음부터 다시 합니다.)` : '') });
    }
  }
  return (
    <div class="backup-import">
      <label class="file">백업 불러오기<input type="file" accept=".json,application/json" aria-label="백업 파일" onChange={pick} /></label>
      {progress && <p class="muted">보낸 항목 <span data-testid="backup-progress">{progress[0]}/{progress[1]}</span></p>}
      {msg && <p class={msg.ok ? 'ok' : 'error'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
    </div>
  );
}

export function BackupPanel({ year, shared = false, onChange, onImported }: { year: SchoolYear; shared?: boolean; onChange: () => void; onImported: (year: number) => void }) {
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      download(await exportBackup(year.year), `봉사활동_백업_${year.year}학년도_${today()}.json`, 'application/json');
    } finally { setBusy(false); onChange(); }
  }
  return (
    <section class="panel">
      <h2>백업</h2>
      {shared
        ? <p>함께 쓰는 기록은 설치한 선생님 구글 드라이브에 있습니다. 백업 파일로 받아 둘 수 있고, 혼자 쓰던 백업을 불러오면 그 학년도 함께 쓰는 기록이 백업 내용으로 바뀝니다. 백업 파일에는 학생 이름이 들어 있으니 학교 밖으로 보내지 마세요.</p>
        : <p>기록은 이 컴퓨터의 브라우저에만 있습니다. 브라우저 기록을 지우거나 컴퓨터를 바꾸기 전에 백업 파일을 USB 등에 저장해 두세요. 백업 파일에는 학생 이름이 들어 있으니 학교 밖으로 보내지 마세요.</p>}
      <p class="muted">{year.lastBackupAt ? `마지막 백업: ${new Date(year.lastBackupAt).toLocaleString('ko-KR')}` : '아직 백업한 적이 없습니다.'}</p>
      <div class="actions">
        <button class="primary" disabled={busy} onClick={save}>백업 저장</button>
        <BackupImport onImported={onImported} />
      </div>
    </section>
  );
}
