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

/**
 * 지금 보는 화면. 바꿀 때마다 브라우저 방문 기록에 쌓아 뒤로·앞으로 가기가 된다.
 * 주소(URL)는 그대로 두고 기록의 state에만 담는다(학번이 주소에 드러나지 않게).
 */
interface Nav {
  tab: Tab; review: string | null; student: string | null; activity: string | null;
  /** 검토 화면을 연 바로 앞 기록이 검토 화면을 열기 전 화면이다(저장 뒤 뒤로 가기로 돌아간다) */
  ret?: boolean;
}
const HOME: Nav = { tab: 'students', review: null, student: null, activity: null };
const sameNav = (a: Nav, b: Nav) => a.tab === b.tab && a.review === b.review && a.student === b.student && a.activity === b.activity;
const navOf = (state: unknown): Nav | null => {
  const n = (state as { vhNav?: Nav } | null)?.vhNav;
  return n && typeof n.tab === 'string' ? n : null;
};

export function App({ shared }: { shared?: SharedSession } = {}) {
  // 함께 쓸 때는 고른 학년도를 따로 기억한다(혼자 쓰는 기록과 섞이지 않게).
  const YEAR_KEY = shared ? 'volunteer-hours.shared.year' : 'volunteer-hours.year';
  const [years, setYears] = useState<SchoolYear[] | null>(null);
  const [yearNo, setYearNo] = useState<number | null>(() => Number(localStorage.getItem(YEAR_KEY)) || null);
  const [certs, setCerts] = useState<Certificate[]>([]);
  const [nav, setNav] = useState<Nav>(() => navOf(history.state) ?? HOME);
  const navRef = useRef(nav);
  navRef.current = nav;
  const { tab, review: reviewId } = nav;
  const [addingYear, setAddingYear] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  // 검토 화면에 저장하지 않은 고친 내용이 있는지
  const dirty = useRef(false);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault(); };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, []);
  /** 검토 화면을 떠나도 되는지. 저장 안 한 내용이 있으면 묻는다. */
  const mayLeave = () => {
    if (!navRef.current.review || !dirty.current) return true;
    if (!confirm('저장하지 않은 고친 내용이 있습니다. 버리고 나갈까요?')) return false;
    dirty.current = false;
    return true;
  };
  /** 화면을 바꾸고 방문 기록에 남긴다. replace면 지금 기록을 바꿔 쓴다. */
  const navigate = (next: Nav, replace = false) => {
    const cur = navRef.current;
    if (sameNav(cur, next)) return true;
    if (cur.review && next.review !== cur.review && !mayLeave()) return false;
    if (replace) history.replaceState({ ...history.state, vhNav: next }, '');
    else history.pushState({ vhNav: next }, '');
    navRef.current = next;
    setNav(next);
    return true;
  };
  // 뒤로·앞으로 가기로 고친 내용이 있는 검토 화면을 떠나려 할 때 갈 곳(브라우저 confirm은 이때 막히는 일이 있어 화면 안에서 묻는다)
  const [leaveTo, setLeaveTo] = useState<Nav | null>(null);
  const refreshRef = useRef<() => void>(() => {});
  useEffect(() => {
    // 처음 연 화면을 기록에 담아 두어야 뒤로 가기로 여기까지 돌아온다
    history.replaceState({ ...history.state, vhNav: navRef.current }, '');
    const onPop = (e: PopStateEvent) => {
      const next = navOf(e.state) ?? HOME;
      const cur = navRef.current;
      if (cur.review && next.review !== cur.review && dirty.current) {
        history.pushState({ vhNav: cur }, ''); // 일단 검토 화면에 머물고 묻는다
        setLeaveTo(next);
        return;
      }
      navRef.current = next;
      setNav(next);
      refreshRef.current();
    };
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, []);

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
  refreshRef.current = refresh;
  useEffect(() => { refresh(); }, [yearNo]);

  if (years === null) return loadError ? <div class="splash"><p class="error" role="alert">{loadError}</p></div> : <Splash />;
  const year = years.find((y) => y.year === yearNo) ?? years[0];

  async function createYear(y: number) {
    await getStore().saveYear({ year: y, roster: null, lastChangeAt: null, lastBackupAt: null });
    localStorage.setItem(YEAR_KEY, String(y));
    setAddingYear(false);
    setYearNo(y);
    navigate({ ...HOME, tab: years!.length === 0 ? 'settings' : 'students' }, true);
    await refresh();
  }
  async function imported(y: number) {
    localStorage.setItem(YEAR_KEY, String(y));
    setAddingYear(false); navigate(HOME, true);
    setYearNo(y);
    const ys = (await getStore().listYears()).sort((a, b) => b.year - a.year);
    setYears(ys);
    setCerts(await getStore().listCerts(y));
  }
  if (!year || addingYear) {
    return <YearSetup shared={!!shared} existing={years.map((y) => y.year)} onCreate={createYear} onImported={imported} onCancel={year ? () => setAddingYear(false) : undefined} />;
  }

  const selectYear = (y: number) => {
    if (!navigate({ ...HOME, tab: tab === 'students' || tab === 'activities' ? tab : 'students' }, true)) return false;
    localStorage.setItem(YEAR_KEY, String(y)); setYearNo(y); return true;
  };
  const go = (t: Tab) => { if (navigate({ ...HOME, tab: t })) refresh(); };
  const openReview = (id: string) => { const cur = navRef.current; navigate({ ...cur, review: id, ret: !cur.review }); };
  /** 검토 화면에서 저장한 뒤 갈 곳. 학생별·활동별 보기에서 열었으면 보던 화면으로 돌아가고,
   *  확인서 목록·올리기에서 열었으면 전처럼 다음 검토할 확인서(없으면 확인서 목록)로 간다. */
  const reviewDone = (next: string | null) => {
    refresh();
    const cur = navRef.current;
    if (cur.tab === 'students' || cur.tab === 'activities') {
      if (cur.ret) history.back(); // 검토 화면 기록을 겹쳐 쌓지 않고 앞 화면으로
      else navigate({ ...cur, review: null }, true);
    } else if (next) navigate({ ...cur, review: next }, true);
    else navigate({ ...HOME, tab: 'certs' });
  };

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
      {leaveTo && (
        <div class="gate overlay">
          <div class="gate-box" role="alertdialog" aria-modal="true" aria-labelledby="leave-title" aria-describedby="leave-desc">
            <h2 id="leave-title">저장하지 않은 고친 내용이 있습니다</h2>
            <p id="leave-desc">이대로 나가면 고친 내용이 사라집니다.</p>
            <div class="actions">
              <button type="button" class="primary" autoFocus onClick={() => setLeaveTo(null)}>계속 고치기</button>
              <button type="button" onClick={() => { const to = leaveTo; dirty.current = false; setLeaveTo(null); if (navigate(to)) refresh(); }}>버리고 나가기</button>
            </div>
          </div>
        </div>
      )}
      <main class={withSide ? 'main flush' : 'main'}>
        {loadError && <p class="error banner" role="alert">{loadError}</p>}
        {reviewId ? (
          <Review certId={reviewId} year={year} onDirty={(d) => { dirty.current = d; }} onDone={reviewDone} />
        ) : tab === 'certs' ? (
          <CertList certs={certs} onOpen={openReview} onChange={refresh} onManual={() => openReview(NEW_MANUAL)} />
        ) : tab === 'settings' ? (
          <Settings year={year} onChange={refresh} extra={<><BackupPanel year={year} shared={!!shared} onChange={refresh} onImported={imported} /><SharedSettings shared={shared} /></>} />
        ) : null}
        {/* 학생별·활동별 보기는 검토 화면에 다녀와도 고른 반·검색어·펼친 원문이 남도록 숨겨만 둔다 */}
        {tab === 'students' && (
          <div hidden={!!reviewId}>
            <Students year={year} certs={certs} openId={nav.student} onOpen={(id) => navigate({ ...navRef.current, student: id })}
              onOpenCert={openReview} onPending={() => go('certs')}
              onExport={(rows) => download(buildWorkbook(rows, certs, year.roster), exportFileName(year.year), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')} />
          </div>
        )}
        {tab === 'activities' && (
          <div hidden={!!reviewId}>
            <Activities year={year} certs={certs} openKey={nav.activity} onOpenKey={(key) => navigate({ ...navRef.current, activity: key })}
              onOpenCert={openReview} onOpenStudent={(id) => navigate({ ...HOME, student: id })} />
          </div>
        )}
        {/* 올리기 화면은 다른 탭에 가도 계속 살아 있어 진행 상황이 남는다 */}
        <div hidden={!!reviewId || tab !== 'upload'}>
          <Upload year={year} onSaved={refresh} onReview={openReview} />
        </div>
      </main>
    </div>
  );
}
