import { useEffect, useRef, useState } from 'preact/hooks';
import type { Certificate, SchoolYear } from '../model/types';
import { getStore } from '../store/current';
import { YearSetup } from './YearSetup';
import { Settings } from './Settings';
import { Upload } from './Upload';
import { CertList } from './CertList';
import { Review } from './Review';
import { Students } from './Students';
import { Activities } from './Activities';
import { BackupPanel, needsBackup } from './Backup';
import { buildWorkbook, exportFileName, download } from '../export/excel';
import { SharedSettings } from './SharedSettings';
import type { SharedSession } from './CodeGate';
import { DEFAULT_DEPLOYMENT } from '../shared/link';
import { Brand, Splash } from './Brand';
import './styles.css';

type Tab = 'students' | 'activities' | 'certs' | 'upload' | 'settings';
const TABS: [Tab, string][] = [['students', '학생별 보기'], ['activities', '활동별 보기'], ['certs', '확인서 목록'], ['upload', '확인서 올리기'], ['settings', '설정']];
export const NEW_MANUAL = 'new-manual';

export function App({ shared }: { shared?: SharedSession } = {}) {
  // 함께 쓸 때는 고른 학년도를 따로 기억한다(혼자 쓰는 기록과 섞이지 않게).
  const YEAR_KEY = shared ? 'volunteer-hours.shared.year' : 'volunteer-hours.year';
  const [years, setYears] = useState<SchoolYear[] | null>(null);
  const [yearNo, setYearNo] = useState<number | null>(() => Number(localStorage.getItem(YEAR_KEY)) || null);
  const [certs, setCerts] = useState<Certificate[]>([]);
  const [tab, setTab] = useState<Tab>('students');
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [addingYear, setAddingYear] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  // 활동별 보기에서 학생 이름을 누르면 학생별 보기에서 그 학생을 연다
  const [studentFocus, setStudentFocus] = useState<string | null>(null);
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
    try {
      const ys = (await getStore().listYears()).sort((a, b) => b.year - a.year);
      setYears(ys);
      const current = ys.find((y) => y.year === yearNo) ?? ys[0];
      if (current) setCerts(await getStore().listCerts(current.year));
      setLoadError(null);
    } catch (e) {
      setLoadError(`기록을 불러오지 못했습니다. ${(e as Error).message}`);
    }
  }
  useEffect(() => { refresh(); }, [yearNo]);

  if (years === null) return loadError ? <div class="splash"><p class="error" role="alert">{loadError}</p></div> : <Splash />;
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
    return <YearSetup shared={!!shared} existing={years.map((y) => y.year)} onCreate={createYear} onImported={imported} onCancel={year ? () => setAddingYear(false) : undefined} />;
  }

  const selectYear = (y: number) => { if (!mayLeave()) return false; localStorage.setItem(YEAR_KEY, String(y)); setReviewId(null); setYearNo(y); return true; };
  const go = (t: Tab) => { if (!mayLeave()) return; setReviewId(null); setStudentFocus(null); setTab(t); refresh(); };

  const withSide = !reviewId && (tab === 'students' || tab === 'activities');
  return (
    <div class="app">
      <header class="top">
        <Brand small={`${year.year}학년도`} />
        <nav class="tabs" role="tablist" aria-label="화면">
          {TABS.map(([t, label]) => (
            <button role="tab" class="tab" aria-selected={!reviewId && tab === t} onClick={() => go(t)}>{label}</button>
          ))}
        </nav>
        <div class="top-right">
          {shared && <span class="badge shared">함께 쓰기</span>}
          {needsBackup(year) && <button class="compact warn" onClick={() => go('settings')} title="마지막 백업 뒤에 바뀐 기록이 있습니다">백업 필요</button>}
          <select class="compact" aria-label="학년도 선택" value={year.year} onChange={(e) => { const el = e.target as HTMLSelectElement; if (!selectYear(Number(el.value))) el.value = String(year.year); }}>
            {years.map((y) => <option value={y.year}>{y.year}학년도</option>)}
          </select>
          <button class="compact quiet" onClick={() => { if (mayLeave()) setAddingYear(true); }}>새 학년도</button>
          <a class="top-link" href="./사용설명서.html" target="_blank" rel="noopener">사용 설명서</a>
          {!shared && DEFAULT_DEPLOYMENT && location.protocol !== 'file:' && <a class="top-link" href="./">함께 쓰기로 열기</a>}
        </div>
      </header>
      <main class={withSide ? 'main flush' : 'main'}>
        {loadError && <p class="error banner" role="alert">{loadError}</p>}
        {reviewId ? (
          <Review certId={reviewId} year={year} onDirty={(d) => { dirty.current = d; }} onDone={(next) => { refresh(); if (next) setReviewId(next); else { setReviewId(null); setTab('certs'); } }} />
        ) : tab === 'students' ? (
          <Students year={year} certs={certs} focus={studentFocus} onOpenCert={setReviewId} onPending={() => go('certs')}
            onExport={(rows) => download(buildWorkbook(rows, certs, year.roster), exportFileName(year.year), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')} />
        ) : tab === 'activities' ? (
          <Activities year={year} certs={certs} onOpenCert={setReviewId} onOpenStudent={(id) => { setStudentFocus(id); setTab('students'); }} />
        ) : tab === 'certs' ? (
          <CertList certs={certs} onOpen={setReviewId} onChange={refresh} onManual={() => setReviewId(NEW_MANUAL)} />
        ) : tab === 'upload' ? null : (
          <Settings year={year} onChange={refresh} extra={<><BackupPanel year={year} shared={!!shared} onChange={refresh} onImported={imported} /><SharedSettings shared={shared} /></>} />
        )}
        {/* 올리기 화면은 다른 탭에 가도 계속 살아 있어 진행 상황이 남는다 */}
        <div hidden={!!reviewId || tab !== 'upload'}>
          <Upload year={year} onSaved={refresh} onReview={setReviewId} />
        </div>
      </main>
    </div>
  );
}
