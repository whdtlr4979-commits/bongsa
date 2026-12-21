import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { createRemoteStore, type RemoteStore } from '../store/remote';
import { setStore } from '../store/current';
import { CodeError, type Store } from '../store/types';
import { forgetCode, recallCode, rememberCode, sharedLink } from '../shared/link';
import { App } from './App';
import { Brand, Splash } from './Brand';

const TITLE = '봉사활동 모아보기 · 함께 쓰기';

/** 함께 쓰는 동안 설정 화면이 쓰는 것들 */
export interface SharedSession {
  link: string;
  /** 지금 코드가 맞아야 바뀐다. 바뀌면 이 컴퓨터에 기억한 코드도 바꾼다. */
  changeCode(old: string, next: string): Promise<void>;
  /** 기억한 코드를 지우고 코드 화면으로 돌아간다. */
  leave(): void;
}

const persisted = (id: string) => localStorage.getItem(`volunteer-hours.code.${id}`) !== null;
const errorText = (e: unknown) => (e instanceof Error && /[가-힣]/.test(e.message) ? e.message : '기록 창구에 연결하지 못했습니다.');

/** 저장소 호출이 CodeError로 끝나면 알린다(코드 창을 띄우려고). 오류는 그대로 호출한 쪽에 간다. */
function watchCodeErrors(s: RemoteStore, onCodeError: () => void): Store {
  const wrapped = { ...s } as Record<string, unknown>;
  for (const [k, v] of Object.entries(s)) {
    if (typeof v !== 'function') continue;
    wrapped[k] = async (...args: unknown[]) => {
      try { return await (v as (...a: unknown[]) => Promise<unknown>)(...args); } catch (e) {
        if (e instanceof CodeError) onCodeError();
        throw e;
      }
    };
  }
  return wrapped as unknown as Store;
}

export function CodeGate({ overlay = false, defaultPersist = false, error, onEnter }: {
  overlay?: boolean; defaultPersist?: boolean; error?: string | null; onEnter: (code: string, persist: boolean) => Promise<void>;
}) {
  const [code, setCode] = useState('');
  const [persist, setPersist] = useState(defaultPersist);
  const [message, setMessage] = useState<string | null>(error ?? null);
  const [busy, setBusy] = useState(false);
  async function submit(e: Event) {
    e.preventDefault();
    if (!code) return;
    setBusy(true); setMessage(null);
    try { await onEnter(code, persist); } catch (err) { setMessage(errorText(err)); } finally { setBusy(false); }
  }
  const form = (
    <form class="gate-box" onSubmit={submit} aria-label={TITLE}>
      <Brand small="함께 쓰기" />
      <h1>{overlay ? '접속 코드를 다시 넣어 주세요' : '접속 코드로 들어가기'}</h1>
      <p>{overlay
        ? '접속 코드가 맞지 않아 저장하지 못했습니다. 새 접속 코드를 넣고 다시 저장해 주세요. 고친 내용은 그대로 있습니다.'
        : '학교에서 함께 쓰는 봉사활동 기록입니다. 선생님들께 받은 접속 코드를 넣어 주세요.'}</p>
      <label class="field">접속 코드
        <input class="lg" type="password" autocomplete="current-password" value={code} onInput={(e) => setCode((e.target as HTMLInputElement).value)} autoFocus />
      </label>
      <label class="check"><input type="checkbox" checked={persist} onChange={(e) => setPersist((e.target as HTMLInputElement).checked)} />이 컴퓨터에서 기억하기</label>
      <p class="gate-note">학교 공용 컴퓨터에서는 고르지 마세요.</p>
      <button type="submit" class="primary lg block" disabled={busy || !code}>들어가기</button>
      {message && <p class="gate-err" role="alert">{message}</p>}
      {!overlay && <p class="gate-foot"><a href="?solo=1" class="quiet-link">혼자 쓰기로 열기</a></p>}
    </form>
  );
  return overlay
    ? <div class="gate overlay"><div role="dialog" aria-modal="true" aria-label={TITLE}>{form}</div></div>
    : <main class="gate">{form}</main>;
}

/** ?s=<배포ID>로 열었을 때: 접속 코드를 확인한 뒤 함께 쓰는 기록 창구로 앱을 연다. */
export function SharedRoot({ id }: { id: string }) {
  const code = useRef<string | null>(recallCode(id));
  const [phase, setPhase] = useState<'checking' | 'gate' | 'in'>(code.current ? 'checking' : 'gate');
  const [overlay, setOverlay] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const remote = useMemo(() => createRemoteStore(id, () => code.current), [id]);
  useMemo(() => setStore(watchCodeErrors(remote, () => setOverlay(true))), [remote]);

  useEffect(() => {
    if (phase !== 'checking') return;
    remote.check().then(() => setPhase('in'), (e) => {
      if (e instanceof CodeError) { forgetCode(id); code.current = null; }
      setGateError(errorText(e)); setPhase('gate');
    });
  }, []);

  async function enter(next: string, persist: boolean) {
    const before = code.current;
    code.current = next;
    try { await remote.check(); } catch (e) { code.current = before; throw e; }
    rememberCode(id, next, persist);
    setOverlay(false); setGateError(null); setPhase('in');
  }

  const session: SharedSession = {
    link: sharedLink(id),
    async changeCode(old, next) {
      const keep = persisted(id);
      await createRemoteStore(id, () => old).setCode(old, next);
      code.current = next;
      rememberCode(id, next, keep);
    },
    leave() { forgetCode(id); code.current = null; setOverlay(false); setPhase('gate'); },
  };

  if (phase === 'checking') return <Splash />;
  if (phase === 'gate') return <CodeGate error={gateError} defaultPersist={persisted(id)} onEnter={enter} />;
  return (
    <>
      <App shared={session} />
      {overlay && <CodeGate overlay defaultPersist={persisted(id)} onEnter={enter} />}
    </>
  );
}
