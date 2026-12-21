import { useState } from 'preact/hooks';
import { createRemoteStore } from '../store/remote';
import { CodeError } from '../store/types';
import { parseDeploymentId, sharedLink } from '../shared/link';
import type { SharedSession } from './CodeGate';

type Msg = { ok: boolean; text: string } | null;
const MIN = 6;

function Message({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return <p class={msg.ok ? 'ok' : 'error'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>;
}

function CopyLink({ link, label = '링크 복사' }: { link: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); } catch { setCopied(false); }
  }
  return (
    <div class="link-box">
      <a href={link} target="_blank" rel="noopener" data-testid="shared-link">{link}</a>
      <button type="button" onClick={copy}>{copied ? '복사했습니다' : label}</button>
    </div>
  );
}

/** 설정 → 함께 쓰기. 혼자 쓸 때는 기록 창구를 연결해 공유 링크를 만들고, 함께 쓸 때는 코드 바꾸기·나가기를 한다. */
export function SharedSettings({ shared }: { shared?: SharedSession }) {
  return (
    <section class="panel" aria-labelledby="shared-title">
      <h2 id="shared-title">함께 쓰기</h2>
      {shared ? <InShared shared={shared} /> : <Connect />}
    </section>
  );
}

function Connect() {
  const [address, setAddress] = useState('');
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<Msg>(null);
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function make(e: Event) {
    e.preventDefault();
    setLink(null);
    const id = parseDeploymentId(address);
    if (!id) { setMsg({ ok: false, text: '웹 앱 주소가 올바르지 않습니다. https://script.google.com/…/exec 로 끝나는 주소를 붙여 넣어 주세요.' }); return; }
    if (code.length < MIN) { setMsg({ ok: false, text: '접속 코드는 6자 이상이어야 합니다.' }); return; }
    setBusy(true); setMsg(null);
    try {
      await createRemoteStore(id, () => null).setCode(null, code);
      setLink(sharedLink(id));
      setMsg({ ok: true, text: '공유 링크를 만들었습니다. 링크와 접속 코드는 따로 알려 주세요.' });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof CodeError ? '이미 접속 코드가 정해진 기록 창구입니다. 공유 링크로 들어가 설정에서 코드를 바꿔 주세요.' : (err as Error).message });
    } finally { setBusy(false); }
  }
  return (
    <>
      <p>여러 선생님이 같은 기록을 보고 고치려면, 구글 Apps Script로 기록 창구를 설치한 뒤 웹 앱 주소를 넣어 주세요. 기록은 설치한 선생님 구글 드라이브에 저장되며 접속 코드를 아는 사람만 볼 수 있습니다. 설치 방법은 사용 설명서 「7. 함께 쓰기」에 있습니다.</p>
      <form class="stack" onSubmit={make}>
        <label class="field">웹 앱 주소<input type="text" inputMode="url" placeholder="https://script.google.com/macros/s/…/exec" value={address} onInput={(e) => setAddress((e.target as HTMLInputElement).value)} /></label>
        <label class="field">새 접속 코드<input type="password" autocomplete="new-password" value={code} onInput={(e) => setCode((e.target as HTMLInputElement).value)} /></label>
        <p class="muted">6자 이상. 공유 링크에는 들어가지 않습니다.</p>
        <Message msg={msg} />
        <div class="actions"><button type="submit" class="primary" disabled={busy}>공유 링크 만들기</button></div>
      </form>
      {link && <CopyLink link={link} />}
    </>
  );
}

function InShared({ shared }: { shared: SharedSession }) {
  const [old, setOld] = useState('');
  const [next, setNext] = useState('');
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  async function change(e: Event) {
    e.preventDefault();
    if (next.length < MIN) { setMsg({ ok: false, text: '접속 코드는 6자 이상이어야 합니다.' }); return; }
    setBusy(true); setMsg(null);
    try {
      await shared.changeCode(old, next);
      setOld(''); setNext('');
      setMsg({ ok: true, text: '접속 코드를 바꿨습니다. 다른 선생님들께 새 코드를 알려 주세요.' });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof CodeError ? '지금 접속 코드가 맞지 않습니다.' : (err as Error).message });
    } finally { setBusy(false); }
  }
  return (
    <>
      <p>기록은 설치한 선생님 구글 드라이브에 저장되며 접속 코드를 아는 사람만 볼 수 있습니다.</p>
      <h3>공유 링크</h3>
      <CopyLink link={shared.link} label="공유 링크 복사" />
      <h3>접속 코드 바꾸기</h3>
      <form class="stack" onSubmit={change}>
        <label class="field">지금 접속 코드<input type="password" autocomplete="current-password" value={old} onInput={(e) => setOld((e.target as HTMLInputElement).value)} /></label>
        <label class="field">새 접속 코드<input type="password" autocomplete="new-password" value={next} onInput={(e) => setNext((e.target as HTMLInputElement).value)} /></label>
        <Message msg={msg} />
        <div class="actions"><button type="submit" disabled={busy}>접속 코드 바꾸기</button></div>
      </form>
      <h3>이 컴퓨터에서 나가기</h3>
      <p class="muted">이 브라우저에 기억한 접속 코드를 지우고 코드 화면으로 돌아갑니다.</p>
      <div class="actions"><button type="button" onClick={shared.leave}>이 컴퓨터에서 나가기</button></div>
    </>
  );
}
