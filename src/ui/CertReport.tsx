import { useEffect, useState } from 'preact/hooks';
import type { Certificate } from '../model/types';
import { reportFields } from '../domain/report';
import { getStore } from '../store/current';

/** 활동별 보기 오른쪽: 고른 확인서의 항목과 원본 첫 쪽. 확인서가 여러 장이면 단추로 바꿔 본다. */
export function CertReport({ scope, current, siblings, label, onPick, onOpenCert }: {
  scope: Certificate[]; current: Certificate; siblings: Certificate[]; label: (c: Certificate) => string;
  onPick: (id: string) => void; onOpenCert: (id: string) => void;
}) {
  return (
    <section class="panel report" aria-labelledby="report-title">
      <div class="panel-head">
        <h2 id="report-title">확인서 내용</h2>
        {current.status !== 'done' && <span class="badge todo">검토 중</span>}
      </div>
      {scope.length > 1 && (
        <div class="cert-picks" role="group" aria-label="확인서 고르기">
          {scope.map((c) => <button type="button" class="compact" aria-pressed={c.id === current.id} onClick={() => onPick(c.id)}>{label(c)}</button>)}
        </div>
      )}
      <dl class="report-fields">
        {reportFields(current, siblings).map((f) => (
          <div class="rf">
            <dt>{f.label}</dt>
            <dd>{f.value ?? <span class="muted">없음</span>}{f.differs && <span class="chip orange">반마다 다름</span>}</dd>
          </div>
        ))}
      </dl>
      <Thumb cert={current} onOpen={() => onOpenCert(current.id)} />
    </section>
  );
}

function Thumb({ cert, onOpen }: { cert: Certificate; onOpen: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const first = cert.pageIds[0];
  useEffect(() => {
    if (!first) return;
    let u = '';
    let alive = true;
    setUrl(null); setError(false);
    getStore().getPage(first).then((p) => { if (!alive) return; u = URL.createObjectURL(p.blob); setUrl(u); }).catch(() => alive && setError(true));
    return () => { alive = false; if (u) URL.revokeObjectURL(u); };
  }, [first]);
  if (!first) return <p class="notice thumb-note">직접 입력한 확인서라 원본 그림이 없습니다.</p>;
  return (
    <figure class="thumb">
      {url ? <img src={url} alt="확인서 원본 첫 쪽" onClick={onOpen} /> : <p class="notice thumb-note">{error ? '원본 이미지를 찾을 수 없습니다.' : '원본을 불러오는 중…'}</p>}
      <figcaption><button type="button" class="compact" onClick={onOpen}>원본 보기{cert.pageIds.length > 1 ? ` (${cert.pageIds.length}쪽)` : ''}</button></figcaption>
    </figure>
  );
}
