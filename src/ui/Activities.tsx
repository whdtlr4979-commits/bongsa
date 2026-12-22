import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Certificate, SchoolYear } from '../model/types';
import { groupActivities, type ActivityGroup, type ClassGroup } from '../domain/activities';
import { Stats } from './StudentDetail';
import { PageViewer } from './PageViewer';
import { getStore } from '../store/current';
import { jpegPagesToPdf, originalPdfName } from '../export/pdf';
import { printImages } from '../export/print';
import { download } from '../export/excel';

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const period = (g: ActivityGroup) => (!g.startDate ? '날짜 없음' : g.endDate && g.endDate !== g.startDate ? `${g.startDate} ~ ${g.endDate}` : g.startDate);

/** 활동별 보기: 왼쪽에서 활동(같은 날·같은 내용의 확인서 묶음)을 고르면 참여 학생을 반별로 보여 준다. */
export function Activities({ year, certs, onOpenCert, onOpenStudent }: {
  year: SchoolYear; certs: Certificate[]; onOpenCert: (id: string) => void; onOpenStudent: (id: string) => void;
}) {
  // 명렬표 학생이 한 명도 없는 활동(0명)은 목록에 두지 않는다
  const groups = useMemo(() => groupActivities(certs, year.roster).filter((g) => g.classes.length > 0), [certs, year.roster]);
  const [query, setQuery] = useState('');
  const [grade, setGrade] = useState('all');
  const [cls, setCls] = useState('all');
  const [openKey, setOpenKey] = useState<string | null>(null);
  // 오른쪽에 원문을 펼친 확인서
  const [viewing, setViewing] = useState<string | null>(null);
  const all = groups.flatMap((g) => g.classes);
  const grades = [...new Set(all.map((c) => c.grade))].sort((a, b) => a - b);
  const classes = [...new Set(all.filter((c) => grade === 'all' || c.grade === Number(grade)).map((c) => c.cls))].sort((a, b) => a - b);
  // 고른 학년·반에 맞는 반 카드만
  const fits = (c: ClassGroup) => (grade === 'all' || c.grade === Number(grade)) && (cls === 'all' || c.cls === Number(cls));
  const q = query.replace(/\s+/g, '');
  const shown = groups.filter((g) => (!q || g.content.replace(/\s+/g, '').includes(q)) && g.classes.some(fits));
  const open = shown.find((g) => g.key === openKey);
  const chip = (label: string, on: boolean, pick: () => void) => <button type="button" class="cls" aria-pressed={on} onClick={pick}>{label}</button>;

  return (
    <div class="split">
      <aside class="side" aria-label="활동 목록">
        <div class="side-sec">
          {grades.length > 1 && <>
            <p class="side-title">학년</p>
            <div class="classes">
              {chip('전체', grade === 'all', () => { setGrade('all'); setCls('all'); })}
              {grades.map((g) => chip(`${g}학년`, grade === String(g), () => { setGrade(String(g)); setCls('all'); }))}
            </div>
          </>}
          <p class="side-title">반</p>
          <div class="classes">
            {chip('전체', cls === 'all', () => setCls('all'))}
            {classes.map((c) => chip(`${c}반`, cls === String(c), () => setCls(String(c))))}
          </div>
          <div class="search">
            <input type="search" aria-label="활동 검색" placeholder="활동 내용" value={query} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
          </div>
        </div>
        <div class="list-head"><b>활동</b><span class="tnum">{shown.length}개</span></div>
        <div class="list">
          {shown.length === 0 && <p class="list-empty">{groups.length === 0 ? '확인서를 올리면 활동이 보입니다.' : '고른 반이나 검색어에 맞는 활동이 없습니다.'}</p>}
          {shown.map((g) => {
            const mine = g.classes.filter(fits);
            const count = cls === 'all' && grade === 'all' ? g.count : mine.reduce((n, c) => n + c.count, 0);
            return (
              <button type="button" class="stu" aria-current={g.key === openKey} onClick={() => setOpenKey(g.key)}>
                <span class="no">{g.startDate ? g.startDate.slice(5) : '날짜 없음'}</span>
                <span class="nm">{g.content}</span>
                {mine.some((c) => c.pending) ? <span class="badge todo">검토 중</span> : <span class="ct">{count}명</span>}
              </button>
            );
          })}
        </div>
      </aside>
      <div class="split-main wide">
        {open ? <ActivityDetail g={open} cards={open.classes.filter(fits)} certs={certs} viewing={viewing} onView={setViewing} onOpenCert={onOpenCert} onOpenStudent={onOpenStudent} /> : (
          <>
            <div class="head"><div class="head-txt"><p class="sub">{year.year}학년도</p><h1>활동별 보기</h1></div></div>
            <Stats items={[['활동', String(groups.length), '개'], ['확인서', String(groups.reduce((n, g) => n + g.certIds.length, 0)), '장'], ['검토 중 활동', String(groups.filter((g) => g.pending).length), '개'], ['총 인정시간', fmt(groups.reduce((n, g) => n + g.hours, 0)), '시간']]} />
            <section class="panel"><p class="empty">{groups.length === 0 ? '아직 확인서가 없습니다. 확인서 올리기 탭에서 PDF를 올려 주세요.' : '왼쪽에서 활동을 고르면 참여한 학생을 반별로 볼 수 있습니다.'}</p></section>
          </>
        )}
      </div>
    </div>
  );
}

/** 확인서들의 값(빈 값 제외)을 겹치지 않게 이어 쓴다. 없으면 '없음'. */
const joined = (values: (string | null)[]) => [...new Set(values.map((v) => v?.trim()).filter(Boolean))].join(', ') || '없음';

function ActivityDetail({ g, cards, certs, viewing, onView, onOpenCert, onOpenStudent }: {
  g: ActivityGroup; cards: ClassGroup[]; certs: Certificate[]; viewing: string | null; onView: (id: string | null) => void;
  onOpenCert: (id: string) => void; onOpenStudent: (id: string) => void;
}) {
  const byId = new Map(certs.map((c) => [c.id, c]));
  const mine = g.certIds.map((id) => byId.get(id)).filter((c): c is Certificate => !!c);
  const manyGrades = new Set(g.classes.map((c) => c.grade)).size > 1;
  const label = (certId: string) => g.classes.filter((c) => c.certIds.includes(certId))
    .map((c) => (manyGrades ? `${c.grade}학년 ${c.cls}반` : `${c.cls}반`)).join('·') + ' 확인서';
  // 다른 활동의 확인서였거나 지워졌으면 원문 칸을 닫는다
  const shown = viewing && g.certIds.includes(viewing) ? byId.get(viewing) : undefined;
  return (
    <>
      <div class="head">
        <div class="head-txt">
          <p class="sub tnum">{period(g)}{g.places.length > 0 && ` · ${g.places.join(', ')}`}</p>
          <h1>{g.content}</h1>
        </div>
      </div>
      {g.pending && <div class="stale" role="status"><span>검토 중인 확인서가 있습니다. 검토 중인 학생은 인원·시간 합계에 들어가지 않습니다.</span></div>}
      <Stats wide items={[
        ['시작일자', g.startDate ?? '없음', ''],
        ['종료일자', g.endDate ?? '없음', ''],
        ['봉사활동 영역', joined(mine.map((c) => c.header.area)), ''],
        ['봉사활동 기관', joined(mine.map((c) => c.header.org)), ''],
        ['봉사활동 장소', joined(mine.map((c) => c.header.place)), ''],
        ['봉사활동 내용', g.content, ''],
      ]} />
      <div class={shown ? 'act-body with-viewer' : 'act-body'}>
      <div class="act-classes">
      {cards.map((c) => {
        const id = `cls-${g.key}-${c.grade}-${c.cls}`.replace(/[^\w-]/g, '_');
        return (
          <section class="panel" aria-labelledby={id}>
            <div class="panel-head">
              <div class="class-title">
                <h2 id={id}>{c.grade}학년 {c.cls}반</h2>
                <span class="muted tnum">{c.count}명 · {fmt(c.hours)}시간</span>
                {c.pending && <span class="badge todo">검토 중</span>}
              </div>
              <div class="actions">
                {c.certIds.map((certId, i) => (byId.get(certId)?.pageIds.length
                  ? <button type="button" class="compact" aria-pressed={certId === shown?.id} onClick={() => onView(certId)}>원본 보기{c.certIds.length > 1 ? ` ${i + 1}` : ''}</button>
                  : <span class="muted manual-note">직접 입력{c.certIds.length > 1 ? ` ${i + 1}` : ''}</span>))}
              </div>
            </div>
            <table class="list class-table">
              <thead><tr><th>학번</th><th>이름</th><th class="num">인정시간</th></tr></thead>
              <tbody>
                {c.rows.map((r) => (
                  <tr class={r.pending ? 'zero' : ''}>
                    <td class="num-left">{r.studentId}</td>
                    <td>
                      <span class="name-cell">
                        {r.name ? <button type="button" class="compact linkish" onClick={() => onOpenStudent(r.studentId)}>{r.name}</button> : <span class="muted">이름 없음</span>}
                        {r.pending && <span class="badge todo">검토 중</span>}
                      </span>
                    </td>
                    <td class="num">{r.hours === null ? <span class="muted">시간 없음</span> : fmt(r.hours)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
      </div>
      {shown && <OriginalViewer key={shown.id} cert={shown} title={`${label(shown.id)} 원문`}
        fileName={originalPdfName(g.startDate, g.content, label(shown.id))} onClose={() => onView(null)} onOpenCert={onOpenCert} />}
      </div>
    </>
  );
}

/** 오른쪽 원문: 쪽을 넘겨 보고, 인쇄하거나 PDF로 저장하고, 고칠 일이 있으면 검토 화면으로 간다. */
function OriginalViewer({ cert, title, fileName, onClose, onOpenCert }: {
  cert: Certificate; title: string; fileName: string; onClose: () => void; onOpenCert: (id: string) => void;
}) {
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState<'print' | 'pdf' | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { setPage(0); setErr(''); }, [cert.id]);
  const run = async (kind: 'print' | 'pdf') => {
    setBusy(kind); setErr('');
    try {
      // 확인서의 모든 쪽을 받아 온다(함께 쓰기에서는 시간이 조금 걸린다)
      const pages = await Promise.all(cert.pageIds.map((id) => getStore().getPage(id)));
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
    <section class="act-viewer" aria-labelledby="act-viewer-title">
      <div class="act-viewer-head">
        <h2 id="act-viewer-title">{title}</h2>
        {cert.status !== 'done' && <span class="badge todo">검토 중</span>}
        <span class="spacer" />
        <button type="button" class="compact quiet" onClick={onClose}>닫기</button>
        <div class="act-viewer-tools">
          <button type="button" class="compact" disabled={busy !== null} aria-busy={busy === 'print'} onClick={() => run('print')}>{busy === 'print' ? '준비 중…' : '인쇄'}</button>
          <button type="button" class="compact" disabled={busy !== null} aria-busy={busy === 'pdf'} onClick={() => run('pdf')}>{busy === 'pdf' ? '만드는 중…' : 'PDF 저장'}</button>
          <button type="button" class="compact" onClick={() => onOpenCert(cert.id)}>검토 화면에서 열기</button>
        </div>
      </div>
      {err && <p class="error act-viewer-err" role="alert">{err}</p>}
      <PageViewer pageIds={cert.pageIds} page={page} onPage={(p) => setPage(Math.max(0, Math.min(cert.pageIds.length - 1, p)))} />
    </section>
  );
}
