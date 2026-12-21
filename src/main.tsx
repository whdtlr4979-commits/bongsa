import { render } from 'preact';
import { App } from './ui/App';
import { SharedRoot } from './ui/CodeGate';
import { deploymentFromLocation } from './shared/link';
import { runSelftest } from './selftest';

const mode = new URLSearchParams(location.search).get('selftest');
if (mode) runSelftest(mode);
else {
  // ?s=<배포ID>로 열면 함께 쓰기, 아니면 지금처럼 혼자 쓰기
  const shared = deploymentFromLocation(location.search, location.protocol);
  render(shared ? <SharedRoot id={shared} /> : <App />, document.getElementById('app')!);
}
