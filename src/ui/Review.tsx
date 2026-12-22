import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Area, Category, Certificate, CertHeader, Participant, SchoolYear } from '../model/types';
import { emptyHeader } from '../model/types';
import { flagRows } from '../extract/participants';
import { parseHours } from '../domain/hours';
import { splitId } from '../domain/ids';
import { getStore, newId } from '../store/current';
import { CodeError, ConflictError } from '../store/types';
import { PageViewer } from './PageViewer';
import { OriginalOutput } from './OriginalOutput';
import { originalPdfName, certLabel } from '../export/pdf';

const STATUS: Record<Participant['flag'], string> = { ok: '정상', 'unknown-id': '명렬표에 없음', 'no-hours': '시간 없음', duplicate: '중복' };

/** 가장 많이 나온 시간값(빈 칸 채우기 제안용). */
function commonHours(rows: Participant[]): number | null {
  const counts = new Map<number, number>();
  for (const r of rows) if (r.hours !== null) counts.set(r.hours, (counts.get(r.hours) ?? 0) + 1);
  let best: number | null = null;
  for (const [h, n] of counts) if (best === null || n > counts.get(best)!) best = h;
  return best;
}

export function Review({ certId, year, onDone, onDirty = () => {} }: { certId: string; year: SchoolYear; onDone: (nextId: string | null) => void; onDirty?: (dirty: boolean) => void }) {
  const [cert, setCert] = useState<Certificate | null>(null);
  const [missing, setMissing] = useState(false);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hourDrafts, setHourDrafts] = useState<Record<number, string>>({});
  const [conflict, setConflict] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const roster = year.roster?.students ?? [];
  const names = useMemo(() => new Map(roster.map((s) => [s.id, s.name])), [year.roster]);
  const known = useMemo(() => new Set(roster.map((s) => s.id)), [year.roster]);

  useEffect(() => {
    setCert(null); setPage(0); setSelected(null); setChecked(new Set()); setConflict(false); setSaveError(null); onDirty(false);
    if (certId === 'new-manual') {
      const now = new Date().toISOString();
      setCert({ id: newId(), year: year.year, fileName: '직접 입력', pageIds: [], header: emptyHeader(), participants: [], status: 'review', manual: true, uncertain: [], createdAt: now, updatedAt: now });
      return;
    }
    load();
  }, [certId]);

  async function load() {
    const c = await getStore().getCert(certId);
    if (c) setCert({ ...c, participants: flagRows(c.participants, known) }); else setMissing(true);
  }
  /** 저장이 실패하면 고친 내용은 화면에 그대로 두고 까닭을 알린다. 코드가 틀리면 코드 창이 따로 뜬다. */
  function failed(e: unknown) {
    setSaving(false);
    if (e instanceof ConflictError) setConflict(true);
    else if (!(e instanceof CodeError)) setSaveError(`저장하지 못했습니다. ${(e as Error).message}`);
  }
  async function reload() {
    setConflict(false); setSaveError(null); setHourDrafts({}); setSelected(null);
    await load();
    onDirty(false);
  }

  if (missing) return <section class="panel"><p>확인서를 찾을 수 없습니다.</p><button onClick={() => onDone(null)}>목록으로</button></section>;
  if (!cert) return <section class="panel"><p>불러오는 중…</p></section>;

  const h = cert.header;
  const uncertain = new Set(cert.uncertain ?? []);
  const rows = cert.participants;
  const setRows = (next: Participant[], keepDrafts = false) => {
    if (!keepDrafts) setHourDrafts({});
    setCert({ ...cert, participants: flagRows(next, known) });
    onDirty(true);
  };
  const setHeader = <K extends keyof CertHeader>(key: K, value: CertHeader[K]) => {
    const u = new Set(uncertain); u.delete(key);
    if (key === 'endDate' || key === 'startDate') { u.delete('startDate'); }
    setCert({ ...cert, header: { ...h, [key]: value }, uncertain: [...u] });
    onDirty(true);
  };

  const red = rows.filter((r) => r.flag === 'unknown-id').length;
  const yellowRows = rows.filter((r) => r.flag === 'no-hours').length;
  const orange = rows.filter((r) => r.flag === 'duplicate').length;
  const issues = red + yellowRows + orange + uncertain.size;
  const listed = rows.filter((r) => r.studentId).length;
  const excluded = cert.excludedCount ?? 0;
  const fillValue = commonHours(rows);
  const hasEmptyHours = rows.some((r) => r.hours === null);

  function updateRow(i: number, patch: Partial<Participant>) {
    setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)), true);
  }
  function selectRow(i: number) {
    setSelected(i);
    const b = rows[i].box;
    if (b && b.page !== page) setPage(b.page);
  }

  async function save(status: Certificate['status']) {
    // 확인 완료할 때 명렬표에 없는 학생 행은 저장하지 않는다(수만 남긴다).
    const keep = status === 'done' ? rows.filter((r) => known.has(r.studentId.trim())) : rows;
    const dropped = rows.length - keep.length;
    if (status === 'done') {
      const others = issues - red;
      const msg = dropped > 0
        ? `명렬표에 없는 학생 ${dropped}명은 저장하지 않습니다.${others > 0 ? `\n확인이 필요한 칸도 ${others}개 있습니다.` : ''}\n그래도 완료할까요?`
        : issues > 0 ? `확인이 필요한 칸이 ${issues}개 있습니다. 그래도 완료할까요?` : null;
      if (msg && !confirm(msg)) return;
    }
    setSaving(true); setSaveError(null);
    try {
      setCert(await getStore().saveCert({ ...cert!, participants: keep, excludedCount: (cert!.excludedCount ?? 0) + dropped, status, updatedAt: new Date().toISOString() }));
    } catch (e) { failed(e); return; }
    onDirty(false);
    // 직접 입력한 확인서는 저장 뒤 목록으로 돌아간다. 다음 검토로 넘어가는 것은 스캔본 검토 흐름에서만.
    const next = cert!.manual ? undefined : (await getStore().listCerts(cert!.year)).filter((c) => c.status === 'review' && c.id !== cert!.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
    setSaving(false);
    onDone(next?.id ?? null);
  }

  async function splitHere() {
    if (page === 0 || !confirm(`${page + 1}쪽부터를 새 확인서로 나눌까요? 그 쪽의 명단도 함께 옮겨집니다.`)) return;
    const now = new Date().toISOString();
    const moved = rows.filter((r) => r.box && r.box.page >= page).map((r) => ({ ...r, box: { ...r.box!, page: r.box!.page - page } }));
    const kept = rows.filter((r) => !(r.box && r.box.page >= page));
    const fresh: Certificate = {
      id: newId(), year: cert!.year, fileName: `${cert!.fileName} (${page + 1}쪽부터)`, pageIds: cert!.pageIds.slice(page),
      header: emptyHeader(), participants: flagRows(moved, known), status: 'review', manual: false,
      uncertain: ['category', 'area', 'startDate', 'org', 'place', 'content', 'confirmDate', 'declaredTotal'], createdAt: now, updatedAt: now,
    };
    const updated = { ...cert!, pageIds: cert!.pageIds.slice(0, page), participants: flagRows(kept, known), updatedAt: now };
    setSaveError(null);
    try {
      // 남는 쪽을 먼저 저장해야, 판이 맞지 않을 때 새 확인서가 생기지 않는다.
      setCert(await getStore().saveCert(updated));
      await getStore().saveCert(fresh);
    } catch (e) { failed(e); return; } setPage(0); setSelected(null); onDirty(false);
  }

  const field = (key: keyof CertHeader, label: string, input: preact.JSX.Element) => (
    <label class={'field' + (uncertain.has(key) ? ' unsure' : '')}>{label}{input}</label>
  );
  const text = (key: 'org' | 'contact' | 'place' | 'content' | 'timeText', label: string, wide = false) =>
    field(key === 'timeText' ? 'startDate' : key, label,
      <input class={wide ? 'wide' : ''} value={h[key]} onInput={(e) => setHeader(key, (e.target as HTMLInputElement).value)} />);
  const date = (key: 'startDate' | 'endDate' | 'confirmDate', label: string) =>
    field(key, label, <input type="date" value={h[key] ?? ''} onChange={(e) => setHeader(key, (e.target as HTMLInputElement).value || null)} />);
  const radios = <T extends string>(key: 'category' | 'area', label: string, options: [T, string][], value: T | null) => (
    <fieldset class={'field radios' + (uncertain.has(key) ? ' unsure' : '')}>
      <legend>{label}</legend>
      {options.map(([v, text]) => (
        <label class="radio"><input type="radio" name={key} checked={value === v} onChange={() => setHeader(key, v as any)} />{text}</label>
      ))}
    </fieldset>
  );

  const hasPages = cert.pageIds.length > 0;
  return (
    <div class={'review' + (hasPages ? '' : ' single')}>
      {hasPages && (
        <PageViewer pageIds={cert.pageIds} page={page} onPage={(p) => setPage(Math.max(0, Math.min(cert.pageIds.length - 1, p)))}
          highlight={selected !== null ? rows[selected]?.box : undefined}
          tools={<>
            <span class="viewer-tools-label">원본</span>
            <span class="spacer" />
            <OriginalOutput pageIds={cert.pageIds}
              fileName={originalPdfName(h.startDate, h.content, certLabel(rows.map((r) => r.studentId).filter((id) => known.has(id))))} />
          </>} />
      )}
      <section class="panel review-form">
        <div class="panel-head">
          <h2>확인서 검토</h2>
          <span class="muted" data-testid="review-file">{cert.fileName}</span>
        </div>

        <div class="fields">
          {radios<Exclude<Category, null>>('category', '단체봉사 구분', [['교육과정내', '정규교육과정 내'], ['교육과정외', '정규교육과정 외']], h.category)}
          {radios<Exclude<Area, null>>('area', '봉사 영역', [['이웃돕기', '이웃돕기'], ['환경보호', '환경보호'], ['캠페인', '캠페인']], h.area)}
          <div class="field-row">
            {date('startDate', '봉사 시작일')}
            {date('endDate', '봉사 종료일')}
            {text('timeText', '시각')}
          </div>
          <div class="field-row">
            {text('org', '봉사활동 기관')}
            {text('contact', '기관 연락처')}
          </div>
          {text('place', '활동 장소', true)}
          {text('content', '활동 내용', true)}
          <div class="field-row">
            {date('confirmDate', '확인 일자')}
            {field('declaredTotal', '기재된 총인원', <input type="number" min="0" value={h.declaredTotal ?? ''} onInput={(e) => { const v = (e.target as HTMLInputElement).value; setHeader('declaredTotal', v === '' ? null : Number(v)); }} />)}
          </div>
        </div>

        <div class="tally" role="status">
          <span class={h.declaredTotal !== null && h.declaredTotal !== listed + excluded ? 'mismatch' : ''}>
            총 {h.declaredTotal ?? '?'}명 기재 / 명단 {listed}명
          </span>
          {excluded > 0 && <span class="muted">(명렬표에 없는 학생 {excluded}명은 저장하지 않음)</span>}
          {red > 0 && <span class="chip red">명렬표에 없음 {red}</span>}
          {yellowRows + uncertain.size > 0 && <span class="chip yellow">확인 필요 {yellowRows + uncertain.size}</span>}
          {orange > 0 && <span class="chip orange">중복 {orange}</span>}
        </div>

        <div class="toolbar">
          <button onClick={() => setRows([...rows, { studentId: '', hours: fillValue, flag: 'ok', suggestions: [] }])}>행 추가</button>
          {hasEmptyHours && fillValue !== null && (
            <button onClick={() => setRows(rows.map((r) => (r.hours === null ? { ...r, hours: fillValue } : r)))}>빈 시간 칸을 {fillValue}시간으로 채우기</button>
          )}
          <button onClick={() => setBulkOpen(!bulkOpen)} aria-expanded={bulkOpen}>학년·반 일괄 추가</button>
          <button disabled={checked.size === 0} onClick={() => { setRows(rows.filter((_, i) => !checked.has(i))); setChecked(new Set()); setSelected(null); }}>
            선택 행 삭제{checked.size ? ` (${checked.size})` : ''}
          </button>
          {hasPages && page > 0 && <button onClick={splitHere}>이 쪽부터 새 확인서로 나누기</button>}
        </div>
        {bulkOpen && <BulkAdd year={year} existing={new Set(rows.map((r) => r.studentId))} defaultHours={fillValue}
          onAdd={(added) => { setRows([...rows, ...added]); setBulkOpen(false); }} />}

        <div class="scroll">
          <table class="list people" aria-label="참여자 명단">
            <thead><tr><th><span class="sr">선택</span></th><th>학번</th><th>이름</th><th class="num">인정시간</th><th>상태</th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr class={`${r.flag}${selected === i ? ' selected' : ''}`} onClick={() => selectRow(i)}>
                  <td><input type="checkbox" aria-label={`${i + 1}행 선택`} checked={checked.has(i)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => { const s = new Set(checked); (e.target as HTMLInputElement).checked ? s.add(i) : s.delete(i); setChecked(s); }} /></td>
                  <td><input class="id" inputMode="numeric" maxLength={5} aria-label={`${i + 1}행 학번`} value={r.studentId}
                    onFocus={() => selectRow(i)} onInput={(e) => updateRow(i, { studentId: (e.target as HTMLInputElement).value.trim() })} /></td>
                  <td>
                    {names.get(r.studentId) ?? <span class="muted">{r.studentId ? '명렬표에 없음' : '학번을 입력하세요'}</span>}
                    {r.flag === 'unknown-id' && r.suggestions.map((s) => (
                      <button class="suggest compact" onClick={(e) => { e.stopPropagation(); updateRow(i, { studentId: s }); }}>{s} {names.get(s)}(으)로 바꾸기</button>
                    ))}
                  </td>
                  <td class="num"><input class="hours" inputMode="decimal" aria-label={`${i + 1}행 인정시간`} value={hourDrafts[i] ?? (r.hours === null ? '' : String(r.hours))}
                    onFocus={() => selectRow(i)}
                    onInput={(e) => { const v = (e.target as HTMLInputElement).value; setHourDrafts({ ...hourDrafts, [i]: v }); updateRow(i, { hours: parseHours(v) }); }}
                    onBlur={() => { const d = { ...hourDrafts }; delete d[i]; setHourDrafts(d); }} /></td>
                  <td class="status">{STATUS[r.flag]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p class="empty">명단이 비어 있습니다. 학년·반 일괄 추가나 행 추가로 학생을 넣어 주세요.</p>}
        </div>

        {conflict && (
          <div class="conflict" role="alert">
            <p>다른 선생님이 먼저 이 확인서를 고쳤습니다. 새로 불러오면 내가 고친 내용은 사라집니다.</p>
            <button onClick={reload}>새로 불러오기</button>
          </div>
        )}
        {saveError && <p class="error" role="alert">{saveError}</p>}
        <div class="savebar">
          <button disabled={saving} onClick={() => save('review')}>검토 중으로 저장</button>
          <button class="primary" disabled={saving} onClick={() => save('done')}>확인 완료</button>
          <span class="muted">확인 완료한 확인서만 학생 합계에 들어갑니다.</span>
        </div>
      </section>
    </div>
  );
}

function BulkAdd({ year, existing, defaultHours, onAdd }: { year: SchoolYear; existing: Set<string>; defaultHours: number | null; onAdd: (rows: Participant[]) => void }) {
  const students = year.roster?.students ?? [];
  const grades = [...new Set(students.map((s) => splitId(s.id).grade))].sort();
  const [grade, setGrade] = useState(String(grades[0] ?? 1));
  const classes = [...new Set(students.filter((s) => splitId(s.id).grade === Number(grade)).map((s) => splitId(s.id).cls))].sort((a, b) => a - b);
  const [cls, setCls] = useState('all');
  const [hours, setHours] = useState(defaultHours === null ? '' : String(defaultHours));
  const targets = students.filter((s) => { const p = splitId(s.id); return p.grade === Number(grade) && (cls === 'all' || p.cls === Number(cls)) && !existing.has(s.id); });
  return (
    <div class="bulk">
      <label>추가할 학년<select aria-label="추가할 학년" value={grade} onChange={(e) => { setGrade((e.target as HTMLSelectElement).value); setCls('all'); }}>
        {grades.map((g) => <option value={g}>{g}학년</option>)}
      </select></label>
      <label>추가할 반<select aria-label="추가할 반" value={cls} onChange={(e) => setCls((e.target as HTMLSelectElement).value)}>
        <option value="all">전체</option>
        {classes.map((c) => <option value={c}>{c}반</option>)}
      </select></label>
      <label>추가할 인정시간<input aria-label="추가할 인정시간" inputMode="decimal" value={hours} onInput={(e) => setHours((e.target as HTMLInputElement).value)} /></label>
      <button class="primary" onClick={() => onAdd(targets.map((s) => ({ studentId: s.id, hours: parseHours(hours), flag: 'ok', suggestions: [] })))}>
        명단에 추가
      </button>
      <span class="muted">명렬표에서 {targets.length}명을 더합니다(이미 있는 학생은 빼고). 추가한 뒤 빠진 학생은 선택해서 지우세요.</span>
    </div>
  );
}
