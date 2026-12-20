import { useEffect, useState } from 'preact/hooks';
import type { Certificate, SchoolYear } from '../model/types';
import * as db from '../store/db';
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

  async function refresh() {
    const ys = (await db.listYears()).sort((a, b) => b.year - a.year);
    setYears(ys);
    const current = ys.find((y) => y.year === yearNo) ?? ys[0];
    if (current) setCerts(await db.listCerts(current.year));
  }
  useEffect(() => { refresh(); }, [yearNo]);

  if (years === null) return <p class="loading">불러오는 중…</p>;
  const year = years.find((y) => y.year === yearNo) ?? years[0];

  async function createYear(y: number) {
    await db.saveYear({ year: y, roster: null, lastChangeAt: null, lastBackupAt: null });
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
    const ys = (await db.listYears()).sort((a, b) => b.year - a.year);
    setYears(ys);
    setCerts(await db.listCerts(y));
  }
  if (!year || addingYear) {
    return <YearSetup existing={years.map((y) => y.year)} onCreate={createYear} onImported={imported} onCancel={year ? () => setAddingYear(false) : undefined} />;
  }

  const selectYear = (y: number) => { localStorage.setItem(YEAR_KEY, String(y)); setReviewId(null); setYearNo(y); };
  const go = (t: Tab) => { setReviewId(null); setTab(t); refresh(); };

  return (
    <div class="app">
      <header class="top">
        <div class="brand">
          <span class="title">봉사활동 모아보기</span>
          <select aria-label="학년도 선택" value={year.year} onChange={(e) => selectYear(Number((e.target as HTMLSelectElement).value))}>
            {years.map((y) => <option value={y.year}>{y.year}학년도</option>)}
          </select>
          <button class="quiet" onClick={() => setAddingYear(true)}>새 학년도</button>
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
          <Review certId={reviewId} year={year} onDone={(next) => { refresh(); if (next) setReviewId(next); else { setReviewId(null); setTab('certs'); } }} />
        ) : tab === 'students' ? (
          <Students year={year} certs={certs} onOpenCert={setReviewId} onPending={() => go('certs')}
            onExport={(rows) => download(buildWorkbook(rows, certs, year.roster), exportFileName(year.year), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')} />
        ) : tab === 'certs' ? (
          <CertList certs={certs} onOpen={setReviewId} onChange={refresh} onManual={() => setReviewId(NEW_MANUAL)} />
        ) : tab === 'upload' ? (
          <Upload year={year} onSaved={refresh} onReview={setReviewId} />
        ) : (
          <Settings year={year} onChange={refresh} extra={<BackupPanel year={year} onChange={refresh} onImported={imported} />} />
        )}
      </main>
    </div>
  );
}
