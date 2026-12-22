import { useEffect, useState } from 'preact/hooks';
import { getStore } from '../store/current';
import { jpegPagesToPdf } from '../export/pdf';
import { printImages } from '../export/print';
import { download } from '../export/excel';

/** 원본 인쇄·PDF 저장 버튼. 확인서의 모든 쪽을 받아 와서 인쇄 창을 열거나 PDF로 내려받는다. */
export function OriginalOutput({ pageIds, fileName }: { pageIds: string[]; fileName: string }) {
  const [busy, setBusy] = useState<'print' | 'pdf' | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { setErr(''); }, [pageIds.join(',')]);
  if (pageIds.length === 0) return null;
  const run = async (kind: 'print' | 'pdf') => {
    setBusy(kind); setErr('');
    try {
      // 함께 쓰기에서는 쪽을 받아 오는 데 시간이 조금 걸린다
      const pages = await Promise.all(pageIds.map((id) => getStore().getPage(id)));
      if (kind === 'pdf') {
        const jpegs = await Promise.all(pages.map(async (p) => ({ jpeg: new Uint8Array(await p.blob.arrayBuffer()), width: p.width, height: p.height })));
        download(jpegPagesToPdf(jpegs), fileName, 'application/pdf');
      } else {
        await printImages(pages.map((p) => p.blob), fileName.replace(/\.pdf$/, ''));
      }
    } catch {
      setErr(kind === 'pdf' ? '원문을 PDF로 만들지 못했습니다. 잠시 뒤 다시 눌러 주세요.' : '원문을 인쇄하지 못했습니다. 잠시 뒤 다시 눌러 주세요.');
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <button type="button" class="compact" disabled={busy !== null} aria-busy={busy === 'print'} onClick={() => run('print')}>{busy === 'print' ? '준비 중…' : '인쇄'}</button>
      <button type="button" class="compact" disabled={busy !== null} aria-busy={busy === 'pdf'} onClick={() => run('pdf')}>{busy === 'pdf' ? '만드는 중…' : 'PDF 저장'}</button>
      {err && <p class="error output-err" role="alert">{err}</p>}
    </>
  );
}
