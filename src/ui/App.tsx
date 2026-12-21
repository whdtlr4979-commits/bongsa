import { useEffect, useRef, useState } from 'preact/hooks';
import type { Certificate, SchoolYear } from '../model/types';
import { getStore } from '../store/current';
import { YearSetup } from './YearSetup';
import { Settings } from './Settings';
import { Upload } from './Upload';
import { CertList } from './CertList';
import { Review } from './Review';
import { Students } from './Students';
import { BackupPanel, needsBackup } from './Backup';
import { buildWorkbook, exportFileName, download } from '../export/excel';
import './styles.css';

type Tab = 'students' | 'certs' | 'upload' | 'settings';
const TABS: [Tab, string][] = [['students', '학생별 보기'], ['certs', '확인서 목록'], ['upload', '확인서 올리기'], ['settings', '설정']];
const YEAR_KEY = 'volunteer-hours.year';
export const NEW_MANUAL = 'new-manual';

export function App() {
  const [years, setYears] = useState<SchoolYear[] | null>(null);
  const [yearNo, setYearNo] = useState<number | null>(() => Number(localStorage.getItem(YEAR_KEY)) || null);
  const [certs, setCerts] = useState<Certificate[]>([]);
  const [tab, setTab] = useState<Tab>('students');
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [addingYear, setAddingYear] = useState(false);
  // 검토 화면에 저장하지 않은 고친 내용이 있는지
  const dirty = useRef(false);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault(); };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, []);
  /** 검토 화면을 떠나도 되는지. 저장 안 한 내용이 있으면 묻는다. */
  const mayLeave = () => {
    if (!reviewId || !dirty.current) return true;
    if (!confirm('저장하지 않은 고친 내용이 있습니다. 버리고 나갈까요?')) return false;
    dirty.current = false;
    return true;
  };

  async function refresh() {
    const ys = (await getStore().listYears()).sort((a, b) => b.year - a.year);
    setYears(ys);
    const current = ys.find((y) => y.year === yearNo) ?? ys[0];
    if (current) setCerts(await getStore().listCerts(current.year));
  }
  useEffect(() => { refresh(); }, [yearNo]);

  if (years === null) return <p class="loading">불러오는 중…</p>;
  const year = years.find((y) => y.year === yearNo) ?? years[0];

  async function createYear(y: number) {
    await getStore().saveYear({ year: y, roster: null, lastChangeAt: null, lastBackupAt: null });
    localStorage.setItem(YEAR_KEY, String(y));
    setAddingYear(false);
    setYearNo(y);
    setTab(years!.length === 0 ? 'settings' : 'students');
    await refresh();
  }
  async function imported(y: number) {
    localStorage.setItem(YEAR_KEY, String(y));
    setAddingYear(false); setReviewId(null); setTab('students');
    setYearNo(y);
    const ys = (await getStore().listYears()).sort((a, b) => b.year - a.year);
    setYears(ys);
    setCerts(await getStore().listCerts(y));
  }
  if (!year || addingYear) {
    return <YearSetup existing={years.map((y) => y.year)} onCreate={createYear} onImported={imported} onCancel={year ? () => setAddingYear(false) : undefined} />;
  }

  const selectYear = (y: number) => { if (!mayLeave()) return false; localStorage.setItem(YEAR_KEY, String(y)); setReviewId(null); setYearNo(y); return true; };
  const go = (t: Tab) => { if (!mayLeave()) return; setReviewId(null); setTab(t); refresh(); };

  return (
    <div class="app">
      <header class="top">
        <div class="brand">
          <span class="title">봉사활동 모아보기</span>
          <select aria-label="학년도 선택" value={year.year} onChange={(e) => { const el = e.target as HTMLSelectElement; if (!selectYear(Number(el.value))) el.value = String(year.year); }}>
            {years.map((y) => <option value={y.year}>{y.year}학년도</option>)}
          </select>
          <button class="quiet" onClick={() => { if (mayLeave()) setAddingYear(true); }}>새 학년도</button>
          <a class="quiet guide-link" href="./사용설명서.html" target="_blank" rel="noopener">사용 설명서</a>
          {needsBackup(year) && <button class="backup-due" onClick={() => go('settings')} title="마지막 백업 뒤에 바뀐 기록이 있습니다">백업 필요</button>}
        </div>
        <nav role="tablist" aria-label="화면">
          {TABS.map(([t, label]) => (
            <button role="tab" aria-selected={!reviewId && tab === t} class={!reviewId && tab === t ? 'on' : ''} onClick={() => go(t)}>{label}</button>
          ))}
        </nav>
      </header>
      <main>
        {reviewId ? (
          <Review certId={reviewId} year={year} onDirty={(d) => { dirty.current = d; }} onDone={(next) => { refresh(); if (next) setReviewId(next); else { setReviewId(null); setTab('certs'); } }} />
        ) : tab === 'students' ? (
          <Students year={year} certs={certs} onOpenCert={setReviewId} onPending={() => go('certs')}
            onExport={(rows) => download(buildWorkbook(rows, certs, year.roster), exportFileName(year.year), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')} />
        ) : tab === 'certs' ? (
          <CertList certs={certs} onOpen={setReviewId} onChange={refresh} onManual={() => setReviewId(NEW_MANUAL)} />
        ) : tab === 'upload' ? null : (
          <Settings year={year} onChange={refresh} extra={<BackupPanel year={year} onChange={refresh} onImported={imported} />} />
        )}
        {/* 올리기 화면은 다른 탭에 가도 계속 살아 있어 진행 상황이 남는다 */}
        <div hidden={!!reviewId || tab !== 'upload'}>
          <Upload year={year} onSaved={refresh} onReview={setReviewId} />
        </div>
      </main>
    </div>
  );
}
