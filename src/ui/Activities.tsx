import { useMemo, useState } from 'preact/hooks';
import type { Certificate, SchoolYear } from '../model/types';
import { groupActivities, type ActivityGroup, type ClassGroup } from '../domain/activities';
import { Stats } from './StudentDetail';
import { CertReport } from './CertReport';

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
  const [pickedCert, setPickedCert] = useState<string | null>(null);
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
        {open ? <ActivityDetail g={open} cards={open.classes.filter(fits)} certs={certs} picked={pickedCert} onPick={setPickedCert} onOpenCert={onOpenCert} onOpenStudent={onOpenStudent} /> : (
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

function ActivityDetail({ g, cards, certs, picked, onPick, onOpenCert, onOpenStudent }: {
  g: ActivityGroup; cards: ClassGroup[]; certs: Certificate[]; picked: string | null; onPick: (id: string) => void;
  onOpenCert: (id: string) => void; onOpenStudent: (id: string) => void;
}) {
  const byId = new Map(certs.map((c) => [c.id, c]));
  const siblings = g.certIds.map((id) => byId.get(id)!).filter(Boolean);
  // 오른쪽에 보여 줄 확인서: 고른 반들의 확인서(전체면 모두). 고른 것이 없으면 첫 장
  const inCards = new Set(cards.flatMap((c) => c.certIds));
  const scope = siblings.filter((c) => inCards.has(c.id));
  const current = scope.find((c) => c.id === picked) ?? scope[0];
  const manyGrades = new Set(g.classes.map((c) => c.grade)).size > 1;
  const label = (cert: Certificate) => g.classes.filter((c) => c.certIds.includes(cert.id))
    .map((c) => (manyGrades ? `${c.grade}학년 ${c.cls}반` : `${c.cls}반`)).join('·') + ' 확인서';
  return (
    <>
      <div class="head">
        <div class="head-txt">
          <p class="sub tnum">{period(g)}{g.places.length > 0 && ` · ${g.places.join(', ')}`}</p>
          <h1>{g.content}</h1>
        </div>
      </div>
      {g.pending && <div class="stale" role="status"><span>검토 중인 확인서가 있습니다. 검토 중인 학생은 인원·시간 합계에 들어가지 않습니다.</span></div>}
      <Stats items={[['참여 인원', String(g.count), '명'], ['총 인정시간', fmt(g.hours), '시간'], ['반', String(g.classes.length), '개'], ['확인서', String(g.certIds.length), '장']]} />
      <div class="act-body">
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
                {c.certIds.map((certId, i) => <button type="button" class="compact" onClick={() => onOpenCert(certId)}>원본 보기{c.certIds.length > 1 ? ` ${i + 1}` : ''}</button>)}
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
      {current && <CertReport scope={scope} current={current} siblings={siblings} label={label} onPick={onPick} onOpenCert={onOpenCert} />}
      </div>
    </>
  );
}
