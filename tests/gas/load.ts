import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createFakes, type Fakes } from './fake-gas';

const SOURCE = fileURLToPath(new URL('../../apps-script/Code.js', import.meta.url));

export interface TextOutput { getContent(): string; getMimeType(): string }
export interface AppsScript {
  handle(req: unknown): any;
  doPost(e: { postData: { contents: string } }): TextOutput;
  doGet(): TextOutput;
  설치(): void;
  fakes: Fakes;
}

/** apps-script/Code.js를 고치지 않고 그대로 가짜 구글 서비스 위에 올린다. 같은 fakes를 넘기면 같은 시트·드라이브를 함께 쓴다. */
export function loadAppsScript(fakes: Fakes = createFakes()): AppsScript {
  const ctx = vm.createContext({ ...fakes.globals });
  vm.runInContext('Date.now = function () { return __now(); };', ctx);
  vm.runInContext(readFileSync(SOURCE, 'utf8'), ctx, { filename: 'Code.js' });
  return { handle: ctx.handle, doPost: ctx.doPost, doGet: ctx.doGet, 설치: ctx['설치'], fakes };
}
