import { useEffect, useId, useState } from 'preact/hooks';
import type { Certificate } from '../model/types';
import { PageViewer } from './PageViewer';
import { OriginalOutput } from './OriginalOutput';

/** 오른쪽 원문: 쪽을 넘겨 보고, 인쇄하거나 PDF로 저장하고, 고칠 일이 있으면 검토 화면으로 간다. */
export function OriginalViewer({ cert, title, fileName, onClose, onOpenCert }: {
  cert: Certificate; title: string; fileName: string; onClose: () => void; onOpenCert: (id: string) => void;
}) {
  const [page, setPage] = useState(0);
  const titleId = useId();
  useEffect(() => { setPage(0); }, [cert.id]);
  return (
    <section class="act-viewer" aria-labelledby={titleId}>
      <div class="act-viewer-head">
        <h2 id={titleId}>{title}</h2>
        {cert.status !== 'done' && <span class="badge todo">검토 중</span>}
        <span class="spacer" />
        <button type="button" class="compact quiet" onClick={onClose}>닫기</button>
        <div class="act-viewer-tools">
          <OriginalOutput pageIds={cert.pageIds} fileName={fileName} />
          <button type="button" class="compact" onClick={() => onOpenCert(cert.id)}>검토 화면에서 열기</button>
        </div>
      </div>
      <PageViewer pageIds={cert.pageIds} page={page} onPage={(p) => setPage(Math.max(0, Math.min(cert.pageIds.length - 1, p)))} />
    </section>
  );
}
