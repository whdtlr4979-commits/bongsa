import { render } from 'preact';
import { App } from './ui/App';
import { runSelftest } from './selftest';

const mode = new URLSearchParams(location.search).get('selftest');
if (mode) runSelftest(mode);
else render(<App />, document.getElementById('app')!);
