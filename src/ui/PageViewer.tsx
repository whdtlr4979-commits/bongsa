import { useEffect, useRef, useState } from 'preact/hooks';
import type { Box } from '../model/types';
import { getStore } from '../store/current';

type Zoom = 'fit' | 1 | 2;

/** 원본 쪽 이미지. 선택한 행의 글자 위치(box)를 노랗게 강조한다. */
export function PageViewer({ pageIds, page, onPage, highlight }: { pageIds: string[]; page: number; onPage: (p: number) => void; highlight?: Box }) {
  const [img, setImg] = useState<{ url: string; width: number; height: number } | null>(null);
  const [zoom, setZoom] = useState<Zoom>('fit');
  const [error, setError] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let url = '';
    setError(false);
    getStore().getPage(pageIds[page]).then((p) => { url = URL.createObjectURL(p.blob); setImg({ url, width: p.width, height: p.height }); }).catch(() => setError(true));
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [pageIds[page]]);

  // 강조한 위치가 보이도록 스크롤한다.
  useEffect(() => {
    if (!highlight || highlight.page !== page || !img || !scroller.current) return;
    const el = scroller.current.querySelector('.hl') as HTMLElement | null;
    el?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
  }, [highlight, page, img, zoom]);

  // 끌어서 이동
  const drag = useRef<{ x: number; y: number; l: number; t: number } | null>(null);
  const onDown = (e: PointerEvent) => { const s = scroller.current!; drag.current = { x: e.clientX, y: e.clientY, l: s.scrollLeft, t: s.scrollTop }; };
  const onMove = (e: PointerEvent) => { const d = drag.current; if (!d) return; const s = scroller.current!; s.scrollLeft = d.l - (e.clientX - d.x); s.scrollTop = d.t - (e.clientY - d.y); };
  const onUp = () => { drag.current = null; };

  const width = zoom === 'fit' ? '100%' : `${(img?.width ?? 0) * zoom}px`;
  const hl = highlight && highlight.page === page && img ? highlight : null;
  return (
    <div class="viewer">
      <div class="viewer-bar">
        <button onClick={() => onPage(page - 1)} disabled={page <= 0}>이전 쪽</button>
        <span>{page + 1} / {pageIds.length}쪽</span>
        <button onClick={() => onPage(page + 1)} disabled={page >= pageIds.length - 1}>다음 쪽</button>
        <span class="spacer" />
        {(['fit', 1, 2] as Zoom[]).map((z) => <button class={zoom === z ? 'on' : ''} aria-pressed={zoom === z} onClick={() => setZoom(z)}>{z === 'fit' ? '맞춤' : `${z * 100}%`}</button>)}
      </div>
      <div class="viewer-scroll" ref={scroller} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp}>
        {error && <p class="error">원본 이미지를 불러오지 못했습니다.</p>}
        {img && (
          <div class="sheet" style={{ width }}>
            <img src={img.url} alt={`원본 ${page + 1}쪽`} draggable={false} />
            {hl && (
              <div class="hl" style={{
                left: `${(hl.x0 / img.width) * 100}%`, top: `${(hl.y0 / img.height) * 100}%`,
                width: `${((hl.x1 - hl.x0) / img.width) * 100}%`, height: `${((hl.y1 - hl.y0) / img.height) * 100}%`,
              }} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
