import { useMemo, useState } from 'preact/hooks';
import type { Certificate, SchoolYear } from '../model/types';
import { summarize, pendingCount, addedTodayIds, type StudentSummary } from '../domain/aggregate';
import { splitId } from '../domain/ids';
import { StudentDetail, Stats } from './StudentDetail';

type Sort = 'id' | 'hours-desc' | 'hours-asc';
export const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function Students({ year, certs, openId, onOpen, onOpenCert, onPending, onExport }: {
  year: SchoolYear; certs: Certificate[];
  /** 고른 학생(App이 브라우저 방문 기록과 함께 기억한다) */
  openId: string | null; onOpen: (id: string | null) => void;
  onOpenCert: (id: string) => void; onPending: () => void;
  onExport?: (rows: StudentSummary[]) => void;
}) {
  const [grade, setGrade] = useState('all');
  const [cls, setCls] = useState('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('id');
  // 오른쪽에 원문을 펼친 확인서
  const [viewing, setViewing] = useState<string | null>(null);

  const all = useMemo(() => summarize(year.roster, certs), [year.roster, certs]);
  const pending = pendingCount(certs);
  // 오늘 추가한 확인서에 든 학생(목록의 NEW)
  const fresh = useMemo(() => addedTodayIds(certs), [certs]);
  const grades = [...new Set(all.map((s) => splitId(s.id).grade))].sort();
  const classes = [...new Set(all.filter((s) => grade === 'all' || splitId(s.id).grade === Number(grade)).map((s) => splitId(s.id).cls))].sort((a, b) => a - b);

  const q = query.trim();
  const picked = all
    .filter((s) => (grade === 'all' || splitId(s.id).grade === Number(grade)) && (cls === 'all' || splitId(s.id).cls === Number(cls)))
    .filter((s) => !q || s.id.includes(q) || s.name.includes(q));
  const shown = [...picked].sort((a, b) => (sort === 'hours-desc' ? b.hours - a.hours : sort === 'hours-asc' ? a.hours - b.hours : 0) || a.id.localeCompare(b.id));
  const byId = [...picked].sort((a, b) => a.id.localeCompare(b.id));
  const max = Math.max(1, ...shown.map((s) => s.hours));
  const total = picked.reduce((n, s) => n + s.hours, 0);
  const scope = [grade !== 'all' && `${grade}학년`, cls !== 'all' && `${cls}반`].filter(Boolean).join(' ') || '전체 학생';

  const chip = (label: string, on: boolean, pick: () => void) => <button type="button" class="cls" aria-pressed={on} onClick={pick}>{label}</button>;
  const open = openId ? all.find((x) => x.id === openId) : undefined;
  // 고른 학생이 든 확인 완료 확인서일 때만 원문을 펼친다
  const shownCert = open && viewing
    ? certs.find((c) => c.id === viewing && c.status === 'done' && c.participants.some((p) => p.studentId === open.id))
    : undefined;

  return (
    <div class="split">
      <aside class="side" aria-label="학생 목록">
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
            <input type="search" aria-label="이름이나 학번 검색" placeholder="이름 또는 학번" value={query} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
          </div>
        </div>
        <div class="list-head"><b>{scope}</b><span class="tnum">{picked.length}명</span></div>
        <div class="list">
          {byId.length === 0 && <p class="list-empty">{all.length === 0 ? '명렬표를 올리면 학생이 보입니다.' : '찾는 학생이 없습니다.'}</p>}
          {byId.map((s) => (
            <button type="button" class="stu" aria-current={openId === s.id} onClick={() => onOpen(s.id)}>
              <span class="no">{s.id}</span>
              <span class="nm">{s.name}</span>
              {fresh.has(s.id) && <><span class="badge new" aria-hidden="true" title="오늘 추가한 확인서에 든 학생입니다">NEW</span><span class="sr">오늘 추가</span></>}
              <span class={s.hours === 0 ? 'ct zero' : 'ct'}>{fmt(s.hours)}시간</span>
            </button>
          ))}
        </div>
      </aside>
      <div class={shownCert ? 'split-main wide' : 'split-main'}>
        {pending > 0 && (
          <div class="stale" role="status">
            <span>검토 중인 확인서 {pending}건은 아직 합계에 들어가지 않았습니다.</span>
            <button type="button" class="compact" onClick={onPending}>확인서 목록에서 검토</button>
          </div>
        )}
        {open ? <StudentDetail student={open} certs={certs} onBack={() => onOpen(null)} onOpenCert={onOpenCert} viewing={shownCert} onView={setViewing} /> : (
          <>
            <div class="head">
              <div class="head-txt">
                <p class="sub">{year.year}학년도 · {scope}</p>
                <h1>학생별 보기</h1>
              </div>
              {onExport && <div class="head-nav"><button onClick={() => onExport(shown)}>엑셀로 내보내기</button></div>}
            </div>
            <Stats items={[['학생', fmt(picked.length), '명'], ['합계', fmt(total), '시간'], ['한 명 평균', picked.length ? fmt(Math.round((total / picked.length) * 10) / 10) : '0', '시간'], ['검토 중 확인서', String(pending), '건']]} />
            <section class="panel">
              <div class="panel-head">
                <h2>학생별 봉사시간</h2>
                <label class="inline">정렬<select class="compact" aria-label="정렬" value={sort} onChange={(e) => setSort((e.target as HTMLSelectElement).value as Sort)}>
                  <option value="id">학번순</option><option value="hours-desc">시간 많은순</option><option value="hours-asc">시간 적은순</option>
                </select></label>
              </div>
              {!year.roster && <p class="notice">명렬표가 없어 이름이 표시되지 않습니다. 설정 탭에서 명렬표를 올려 주세요.</p>}
              {all.length === 0
                ? <p class="empty">아직 학생이 없습니다. 설정 탭에서 명렬표를 올리면 학생 목록이 생깁니다.</p>
                : (
                  <div class="scroll">
                    <table class="list students" aria-label="학생별 봉사시간">
                      <thead><tr><th>학번</th><th>이름</th><th class="num">건수</th><th class="num">합계 시간</th><th class="bar-col"><span class="sr">막대</span></th><th class="num">교육과정 내</th><th class="num">교육과정 외</th></tr></thead>
                      <tbody>
                        {shown.map((s) => (
                          <tr class={s.hours === 0 ? 'zero' : ''} tabIndex={0} onClick={() => onOpen(s.id)} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(s.id); }}>
                            <td class="num-left">{s.id}</td>
                            <td>{s.name}</td>
                            <td class="num">{s.count}</td>
                            <td class="num strong">{fmt(s.hours)}</td>
                            <td class="bar-col"><span class="bar" style={{ width: `${(s.hours / max) * 100}%` }} /></td>
                            <td class="num">{fmt(s.hoursIn)}</td>
                            <td class="num">{fmt(s.hoursOut)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
