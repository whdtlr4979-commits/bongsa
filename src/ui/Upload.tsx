import { useState } from 'preact/hooks';
import type { SchoolYear } from '../model/types';
import { getOcr } from '../ocr/shared';
import { processPdf } from '../extract/pipeline';
import { getStore, newId } from '../store/current';
import { pdfErrorMessage } from '../pdf/errors';

type Item = { name: string; state: 'wait' | 'busy' | 'done' | 'fail'; detail: string; certId?: string };

export function Upload({ year, onSaved, onReview }: { year: SchoolYear; onSaved: () => void; onReview: (id: string) => void }) {
  const [items, setItems] = useState<Item[]>([]);
  const [running, setRunning] = useState(false);

  if (!year.roster) return <section class="panel"><p class="notice">먼저 명렬표를 올려 주세요. 설정 탭에서 올릴 수 있습니다.</p></section>;
  const known = new Set(year.roster.students.map((s) => s.id));

  async function run(files: File[]) {
    const list: Item[] = files.map((f) => ({ name: f.name, state: 'wait', detail: '대기' }));
    setItems(list);
    setRunning(true);
    const update = (i: number, patch: Partial<Item>) => { list[i] = { ...list[i], ...patch }; setItems([...list]); };
    for (const [i, file] of files.entries()) {
      update(i, { state: 'busy', detail: '읽는 중' });
      try {
        const ocr = await getOcr();
        const r = await processPdf(file, ocr, known, year.year, (p) => update(i, { detail: `읽는 중 (쪽 ${p.page}/${p.pages})` }));
        const id = newId();
        try {
          const pageIds = [];
          for (const img of r.pageImages) pageIds.push(await getStore().savePage(img.blob, img.width, img.height));
          const now = new Date().toISOString();
          await getStore().saveCert({ ...r.draft, id, pageIds, uncertain: r.uncertain, createdAt: now, updatedAt: now });
        } catch (e) {
          update(i, { state: 'fail', detail: `저장 실패: ${pdfErrorMessage(e)}` });
          onSaved();
          continue;
        }
        const check = r.draft.participants.filter((p) => p.flag !== 'ok').length + r.uncertain.length;
        update(i, { state: 'done', certId: id, detail: `완료 (학생 ${r.draft.participants.length}명, 확인 필요 ${check}칸)` });
      } catch (e) {
        update(i, { state: 'fail', detail: `읽기 실패: ${pdfErrorMessage(e)}` });
      }
      onSaved();
    }
    setRunning(false);
  }

  const firstDone = items.find((it) => it.state === 'done');
  return (
    <section class="panel">
      <h2>확인서 올리기</h2>
      <p>스캔한 확인서 PDF를 여러 개 한꺼번에 고를 수 있습니다. PDF 하나를 확인서 한 장으로 읽습니다. 한 장에 몇 초에서 십여 초 걸립니다.</p>
      <label
        class={'drop' + (running ? ' disabled' : '')}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); if (!running) run([...(e.dataTransfer?.files ?? [])].filter((f) => /\.pdf$/i.test(f.name))); }}
      >
        <span>PDF 파일을 여기로 끌어다 놓거나 눌러서 고르세요</span>
        <input type="file" accept="application/pdf,.pdf" multiple disabled={running} aria-label="확인서 PDF 파일"
          onChange={(e) => { const i = e.target as HTMLInputElement; const fs = [...(i.files ?? [])]; i.value = ''; if (fs.length) run(fs); }} />
      </label>
      {items.length > 0 && (
        <table class="list">
          <thead><tr><th>파일</th><th>상태</th></tr></thead>
          <tbody>{items.map((it) => <tr class={it.state}><td>{it.name}</td><td>{it.detail}</td></tr>)}</tbody>
        </table>
      )}
      {!running && firstDone?.certId && <button class="primary" onClick={() => onReview(firstDone.certId!)}>검토 시작</button>}
    </section>
  );
}
