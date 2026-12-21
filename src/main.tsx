import { render } from 'preact';
import { App } from './ui/App';
import { SharedRoot } from './ui/CodeGate';
import { deploymentFromLocation } from './shared/link';
import { runSelftest } from './selftest';

// 웹 주소로 열면 사이트에 함께 올린 Pretendard 글꼴을 쓴다(파일로 열면 컴퓨터 글꼴).
if (location.protocol !== 'file:') {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = './fonts/pretendard.css';
  document.head.append(link);
}

const mode = new URLSearchParams(location.search).get('selftest');
if (mode) runSelftest(mode);
else {
  // ?s=<배포ID>로 열면 함께 쓰기, 아니면 지금처럼 혼자 쓰기
  const shared = deploymentFromLocation(location.search, location.protocol);
  render(shared ? <SharedRoot id={shared} /> : <App />, document.getElementById('app')!);
}
