import { useMemo, useState } from 'preact/hooks';
import type { Certificate, SchoolYear } from '../model/types';
import { summarize, pendingCount, type StudentSummary } from '../domain/aggregate';
import { splitId } from '../domain/ids';
import { StudentDetail } from './StudentDetail';

type Sort = 'id' | 'hours-desc' | 'hours-asc';
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function Students({ year, certs, onOpenCert, onPending, onExport }: {
  year: SchoolYear; certs: Certificate[]; onOpenCert: (id: string) => void; onPending: () => void;
  onExport?: (rows: StudentSummary[]) => void;
}) {
  const [grade, setGrade] = useState('all');
  const [cls, setCls] = useState('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('id');
  const [openId, setOpenId] = useState<string | null>(null);

  const all = useMemo(() => summarize(year.roster, certs), [year.roster, certs]);
  const pending = pendingCount(certs);
  const grades = [...new Set(all.map((s) => splitId(s.id).grade))].sort();
  const classes = [...new Set(all.filter((s) => grade === 'all' || splitId(s.id).grade === Number(grade)).map((s) => splitId(s.id).cls))].sort((a, b) => a - b);

  const q = query.trim();
  const shown = all
    .filter((s) => (grade === 'all' || splitId(s.id).grade === Number(grade)) && (cls === 'all' || splitId(s.id).cls === Number(cls)))
    .filter((s) => !q || s.id.includes(q) || s.name.includes(q))
    .sort((a, b) => (sort === 'hours-desc' ? b.hours - a.hours : sort === 'hours-asc' ? a.hours - b.hours : 0) || a.id.localeCompare(b.id));
  const max = Math.max(1, ...shown.map((s) => s.hours));

  const banner = pending > 0 && (
    <button class="pending" onClick={onPending}>검토 중인 확인서 {pending}건은 아직 합계에 들어가지 않았습니다. 확인서 목록에서 검토해 주세요.</button>
  );

  if (openId) {
    const s = all.find((x) => x.id === openId);
    if (s) return <>{banner}<StudentDetail student={s} certs={certs} onBack={() => setOpenId(null)} onOpenCert={onOpenCert} /></>;
  }

  return (
    <>
      {banner}
      <section class="panel">
        <div class="panel-head">
          <h2>학생별 보기</h2>
          {onExport && <button onClick={() => onExport(shown)}>엑셀로 내보내기</button>}
        </div>
        {!year.roster && <p class="notice">명렬표가 없어 이름이 표시되지 않습니다. 설정 탭에서 명렬표를 올려 주세요.</p>}
        <div class="filters">
          <label>학년<select aria-label="학년 필터" value={grade} onChange={(e) => { setGrade((e.target as HTMLSelectElement).value); setCls('all'); }}>
            <option value="all">전체</option>{grades.map((g) => <option value={g}>{g}학년</option>)}
          </select></label>
          <label>반<select aria-label="반 필터" value={cls} onChange={(e) => setCls((e.target as HTMLSelectElement).value)}>
            <option value="all">전체</option>{classes.map((c) => <option value={c}>{c}반</option>)}
          </select></label>
          <label>검색<input type="search" aria-label="이름이나 학번 검색" placeholder="이름 또는 학번" value={query} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} /></label>
          <label>정렬<select aria-label="정렬" value={sort} onChange={(e) => setSort((e.target as HTMLSelectElement).value as Sort)}>
            <option value="id">학번순</option><option value="hours-desc">시간 많은순</option><option value="hours-asc">시간 적은순</option>
          </select></label>
          <span class="muted count">{shown.length}명</span>
        </div>
        {all.length === 0
          ? <p class="empty">아직 학생이 없습니다. 설정 탭에서 명렬표를 올리면 학생 목록이 생깁니다.</p>
          : (
            <table class="list students" aria-label="학생별 봉사시간">
              <thead><tr><th>학번</th><th>이름</th><th class="num">건수</th><th class="num">합계 시간</th><th class="bar-col"><span class="sr">막대</span></th><th class="num">교육과정 내</th><th class="num">교육과정 외</th></tr></thead>
              <tbody>
                {shown.map((s) => (
                  <tr class={s.hours === 0 ? 'zero' : ''} tabIndex={0} onClick={() => setOpenId(s.id)} onKeyDown={(e) => { if (e.key === 'Enter') setOpenId(s.id); }}>
                    <td class="num-left">{s.id}</td>
                    <td>{s.inRoster ? s.name : <span class="error">{s.name}</span>}</td>
                    <td class="num">{s.count}</td>
                    <td class="num strong">{fmt(s.hours)}</td>
                    <td class="bar-col"><span class="bar" style={{ width: `${(s.hours / max) * 100}%` }} /></td>
                    <td class="num">{fmt(s.hoursIn)}</td>
                    <td class="num">{fmt(s.hoursOut)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </section>
    </>
  );
}
