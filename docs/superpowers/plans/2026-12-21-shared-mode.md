# 함께 쓰기(공유 저장소) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 접속 코드를 아는 선생님들이 같은 기록을 보고, 올리고, 고칠 수 있게 Apps Script 기록 창구를 붙인다. 기존 혼자 쓰기와 화면은 유지하되, 화면 간격과 글자를 일정하게 다듬는다.

**Architecture:**
- 앱의 저장 호출을 `Store` 인터페이스 하나로 모은다. 구현은 둘이다: 지금의 IndexedDB(`local`)와 Apps Script 창구(`remote`).
- `?s=<배포ID>`로 열면 접속 코드 확인 뒤 `remote`를 쓴다.
- 창구 코드는 `apps-script/Code.js` 한 파일이다(선생님이 붙여 넣음). 시험은 Node `vm`에 가짜 구글 서비스를 넣어 그 파일을 그대로 돌린다. Playwright는 `script.google.com` 요청을 가로채 같은 파일로 답한다.

**Tech Stack:** 기존(Vite 8, Preact 11, TS 7, idb, vitest, Playwright 1.63) + Apps Script V8(ES2019 범위, 모듈 없음).

**Spec:** `docs/superpowers/specs/2026-12-21-shared-mode-design.md` (기존: `docs/2026-12-20-design.md`)

## Global Constraints

- **UI 문구**: 모두 한국어.
- **글자 읽기**: 브라우저 안에서만 한다. 외부 AI를 쓰지 않는다.
- **네트워크 요청**
  - 혼자 쓰기: 0건(기존 e2e 그대로).
  - 함께 쓰기: `https://script.google.com/macros/s/<ID>/exec` 이외 요청 0건.
- **배포 ID**: `/^[A-Za-z0-9_-]{20,}$/`만 받는다.
- **접속 코드**: 6자 이상. 저장은 salt를 붙인 SHA-256만 한다(원문 저장 금지).
- **틀린 코드**: 2초 늦게 답한다. 10분에 30번을 넘으면 10분 동안 모두 거절한다(`locked`).
- **동시 고치기**: 확인서마다 `version`이 있다. 판이 맞지 않는 저장·삭제는 `conflict`로 거절하고, 모르게 덮어쓰지 않는다.
- **명렬표 밖 학생**: 명렬표에 없는 학생 정보는 공유 저장소에도 저장하지 않는다(기존 `keepRosterClasses` 흐름 유지).
- **개인정보 출력 금지**: 커밋·픽스처·로그·스크린샷에 실제 학생 정보를 넣지 않는다(가짜 이름 `학생001`).
- **혼자 쓰기 유지**: `?s=` 없이 열면 지금과 동일하다. zip 판은 혼자 쓰기만 지원한다.
- **화면 규격**
  - 간격: 4px 체계(4·8·12·16·24·32·48)
  - 본문: 16px, 줄 간격 1.6
  - 버튼·입력칸: 높이 40~44px
  - 카드: 둥근 모서리 12px
  - 색: 빨강은 오류만, 노랑은 확인 필요만

## Review Focus

1. **실제 Apps Script 응답이 JSON이 아님**(로그인 페이지 HTML, 리디렉션 실패, 배포 권한 오류) → "기록 창구에 연결하지 못했습니다. 웹 앱 배포 설정(접근 권한: 모든 사용자)을 확인해 주세요."를 보여 주고 멈춘다. *Task 3 시험*
2. **검토 중에 다른 선생님이 코드를 바꿈** → 저장할 때 코드 창이 겹쳐 뜨고, 고친 내용은 화면에 그대로 남는다. 새 코드를 넣고 다시 저장하면 된다. *Task 4 시험*
3. **올리는 중 연결이 끊김**(쪽 이미지는 갔는데 확인서 저장 실패) → 그 파일만 "저장 실패: …"로 표시하고 다음 파일을 계속 처리한다. *Task 4 시험*
4. **백업을 공유 저장소로 불러오다 중간에 실패** → 몇 번째에서 멈췄는지 보이고, 다시 불러오면 처음부터 깨끗이 다시 된다(학년도 비우기부터). *Task 4 시험*
5. **같은 확인서를 두 선생님이 동시에 지움/저장** → 뒤에 한 쪽이 `conflict` 안내를 받는다. *Task 2·4 시험*

---

## 파일 구조

```
apps-script/Code.js          # 기록 창구(붙여 넣는 한 파일)
src/store/types.ts           # Store 인터페이스, ConflictError/CodeError/LockedError/RemoteError
src/store/db.ts              # (기존) IndexedDB → local Store 구현으로 export
src/store/remote.ts          # Apps Script 창구 Store 구현
src/store/current.ts         # getStore()/setStore(), newId()
src/shared/link.ts           # 배포 ID ↔ 주소·공유 링크, 코드 기억
src/ui/CodeGate.tsx          # 접속 코드 화면(전체/겹침)
src/ui/SharedSettings.tsx    # 설정 → 함께 쓰기
tests/gas/fake-gas.ts        # 가짜 SpreadsheetApp/DriveApp/…
tests/gas/load.ts            # Code.js를 vm에 올려 handle 함수 돌려받기
tests/unit/apps-script.test.ts, tests/unit/remote-store.test.ts, tests/unit/link.test.ts
tests/e2e/shared.spec.ts, tests/e2e/ui-consistency.spec.ts
```

---

### Task 1: 저장 호출을 Store 인터페이스로 모으기 (동작 변화 없음)

**Files:**
- Create: `src/store/types.ts`, `src/store/current.ts`
- Modify:
  - `src/store/db.ts`: `localStore: Store` export 추가, `version` 증가
  - `src/model/types.ts`: `Certificate.version?: number`
  - 호출부 7곳: `App.tsx`, `Upload.tsx`, `Review.tsx`, `PageViewer.tsx`, `CertList.tsx`, `Settings.tsx`, `export/backup.ts`
- Test: `tests/unit/db.test.ts`(추가), 기존 전체

**Interfaces:**
- Produces:
  ```ts
  interface Store {
    kind: 'local' | 'shared';
    listYears(): Promise<SchoolYear[]>;
    getYear(year: number): Promise<SchoolYear | undefined>;
    saveYear(y: SchoolYear): Promise<void>;
    listCerts(year: number): Promise<Certificate[]>;
    getCert(id: string): Promise<Certificate | undefined>;
    saveCert(c: Certificate): Promise<Certificate>;   // 저장된 판(version)을 담아 돌려줌
    deleteCert(c: Certificate): Promise<void>;        // c.version으로 판 확인
    savePage(blob: Blob, width: number, height: number, id?: string): Promise<string>;
    getPage(id: string): Promise<{ blob: Blob; width: number; height: number }>;
    replaceYear(y: SchoolYear, certs: Certificate[], pages: { id: string; width: number; height: number; blob: Blob }[],
                onProgress?: (done: number, total: number) => void): Promise<void>;
  }
  class ConflictError extends Error {}  // message: '다른 선생님이 먼저 이 확인서를 고쳤습니다.'
  class CodeError extends Error {}      // message: '접속 코드가 맞지 않습니다.'
  class LockedError extends Error {}    // message: '잠시 뒤 다시 시도해 주세요.'
  class RemoteError extends Error {}    // 연결·형식 오류, 한국어 메시지
  ```
- `current.ts`: `getStore(): Store`, `setStore(s: Store): void`(기본값 `localStore`), `newId(): string`(db.ts에서 옮김)

- [ ] **Step 1: 실패하는 시험**
  - db.test에 `localStore.saveCert`가 `version` 1 → 2로 올린 확인서를 돌려준다.
  - 하는 일이 같은 기존 시험들도 `localStore`로 돈다.
- [ ] **Step 2: Run** `npx vitest run tests/unit/db.test.ts` → FAIL(`localStore` 없음)
- [ ] **Step 3: 구현**
  - `localStore`가 기존 함수들을 감싸고 `saveCert`에서 version을 올린다.
  - 호출부는 `getStore().…`로 바꾼다. `deleteCert`는 확인서 객체를 받는다.
  - Review/Upload는 `saveCert`가 돌려준 확인서로 상태를 갱신한다.
- [ ] **Step 4: Run** `npx tsc -p . && npm test && npm run build && npx playwright test --trace off` → 전부 PASS(기존 82/16)
- [ ] **Step 5: Commit** `"저장 호출을 Store 인터페이스로 모음"`

### Task 2: Apps Script 기록 창구 (`apps-script/Code.js`)

**Files:**
- Create: `apps-script/Code.js`, `tests/gas/fake-gas.ts`, `tests/gas/load.ts`
- Test: `tests/unit/apps-script.test.ts`

**Interfaces:**
- **Code.js 최상위 함수**
  - `설치()`: 시트(이름 「봉사활동 모아보기 기록」, 탭 「학년도」「명렬표」「확인서」)와 폴더(「봉사활동 원본」)를 만들고, ID를 스크립트 속성 `SHEET_ID`, `FOLDER_ID`에 둔다. 이미 있으면 그대로 둔다.
  - `doGet()`: 안내 문구 텍스트.
  - `doPost(e)`: `handle(JSON.parse(e.postData.contents))`의 결과를 JSON 텍스트로 돌려준다.
  - `handle(req: {code?: string, action: string, args?: any}) → {ok: true, data} | {ok: false, error: 'code'|'locked'|'conflict'|'bad'|'setup', message}`
- **Code.js가 쓰는 구글 서비스(가짜도 이것만 구현)**
  - `PropertiesService.getScriptProperties().getProperty/setProperty`
  - `CacheService.getScriptCache().get/put`
  - `LockService.getScriptLock().waitLock/releaseLock`
  - `Utilities.computeDigest(SHA_256)`, `Utilities.base64Encode`, `Utilities.base64Decode`, `Utilities.newBlob`, `Utilities.sleep`, `Utilities.getUuid`
  - `SpreadsheetApp.create`, `SpreadsheetApp.openById`
  - sheet: `getSheetByName`, `insertSheet`, `appendRow`, `getDataRange().getValues()`, `getRange(r,1,1,n).setValues()`, `deleteRow`
  - `DriveApp.createFolder`, `DriveApp.getFolderById`
  - folder: `createFile(blob)`, `getFilesByName`
  - file: `getBlob().getBytes()`, `setTrashed(true)`
  - `ContentService.createTextOutput().setMimeType(ContentService.MimeType.JSON)`
- **동작(action)**
  - `setCode({old, new})`: 코드가 없을 때는 old 없이 등록한다. 있을 때는 old가 맞아야 한다. new가 6자 미만이면 `bad`.
  - `check`
  - `listYears`, `saveYear(y)`
  - `listCerts(year)`, `getCert(id)`
  - `saveCert(cert)`: `cert.version`(새 확인서는 없음/0)이 저장된 판과 다르면 `conflict`. 맞으면 판+1로 저장하고 그 확인서를 돌려준다.
  - `deleteCert({id, version})`: 판 확인 후 행을 지우고 그 쪽 파일을 휴지통으로 보낸다.
  - `savePage({id, width, height, base64})`, `getPage(id)`
  - `clearYear(year)`
- **시트 칸**
  - 「학년도」: `학년도 | 명렬표파일 | 명렬표시각 | 마지막변경 | 마지막백업`
  - 「명렬표」: `학년도 | 학번 | 이름`
  - 「확인서」: `id | 학년도 | 판 | 고친시각 | 상태 | 내용JSON`
- **saveYear**: 그 학년도 명렬표 행을 통째로 바꾼다. **saveCert**: 「학년도」의 `마지막변경`을 갱신한다.
- `tests/gas/load.ts`: `loadAppsScript(fakes?) → { handle, doPost, 설치, fakes }`. 파일을 `vm.runInContext`로 올린다.

- [ ] **Step 1: 실패하는 시험** `tests/unit/apps-script.test.ts`
  - **코드 등록·확인**
    - `설치()` 뒤 `handle({action:'check'})` → `{ok:false,error:'setup'}`(코드 미등록)
    - `setCode({new:'abc12'})` → `bad`
    - `setCode({new:'abc123'})` → ok
    - `check` 코드 'abc123' → ok, 'zzz999' → `code`
    - 원문 'abc123'이 스크립트 속성 어디에도 없다.
    - `setCode({old:'wrong',new:'qwe123'})` → `code`
    - `setCode({old:'abc123',new:'qwe123'})` 뒤 'abc123' → `code`
  - **잠금**: 틀린 시도마다 가짜 `Utilities.sleep(2000)`이 불린다. 31번째 틀린 시도부터 맞는 코드도 `locked`이다. 가짜 시계를 10분 넘기면 다시 ok.
  - **확인서**
    - 새 확인서 saveCert → 돌려받은 version 1
    - version 1로 다시 저장 → 2
    - 낡은 version 1로 저장 → `conflict`
    - deleteCert 낡은 판 → `conflict`
    - 맞는 판 → 삭제되고, 그 확인서의 쪽 파일 `isTrashed()`
  - **학년도**: saveYear(명렬표 3명) → listYears에 명렬표 3명이 그대로. 다시 2명으로 저장하면 2명.
  - **쪽 이미지**: savePage → getPage → 같은 base64, 같은 width/height.
  - **clearYear(2026)**: 2026 확인서·쪽만 사라지고 2025는 남는다.
  - **doPost**: `{postData:{contents: JSON}}` → `createTextOutput` 내용이 JSON, mime JSON. 잘못된 JSON → `bad`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/apps-script.test.ts` → FAIL(파일 없음)
- [ ] **Step 3: 가짜 서비스와 Code.js 구현**
  - 가짜 시계는 `Date.now`를 vm 문맥에 주입해 조정한다.
  - 잠금 계수는 CacheService 키 `fails`(TTL 600초)로 센다.
- [ ] **Step 4: Run** 같은 명령 → PASS
- [ ] **Step 5: Commit** `"Apps Script 기록 창구"`

### Task 3: 공유 저장소 클라이언트 (`remote` Store)

**Files:**
- Create: `src/store/remote.ts`, `src/shared/link.ts`
- Test: `tests/unit/remote-store.test.ts`, `tests/unit/link.test.ts`

**Interfaces:**
- Consumes: `Store`, 오류 클래스(Task 1), `handle`(Task 2, 시험에서만)
- Produces:
  - `createRemoteStore(deploymentId: string, getCode: () => string | null, fetchFn = fetch): Store & { check(): Promise<void>; setCode(old: string | null, next: string): Promise<void> }`
  - `execUrl(id) = https://script.google.com/macros/s/${id}/exec`
  - `link.ts`
    - `parseDeploymentId(input: string): string | null`: 배포 ID나 `/exec` 주소를 받는다.
    - `sharedLink(id): string` = `https://whdtlr4979-commits.github.io/bongsa/?s=${id}`
    - `deploymentFromLocation(search: string): string | null`
    - 코드 기억: `rememberCode(id, code, persist: boolean)`, `recallCode(id)`, `forgetCode(id)`. 키는 `volunteer-hours.code.${id}`이고, persist면 localStorage, 아니면 sessionStorage에 둔다.
- 요청: `POST execUrl`, `Content-Type: text/plain;charset=utf-8`, 본문 `JSON.stringify({code, action, args})`, `redirect: 'follow'`
- 오류 매핑: 응답 `error:'code'` → `CodeError`, `'locked'` → `LockedError`, `'conflict'` → `ConflictError`. JSON이 아니거나 네트워크 오류 → `RemoteError('기록 창구에 연결하지 못했습니다. 웹 앱 배포 설정(접근 권한: 모든 사용자)을 확인해 주세요.')`
- `savePage`: Blob을 base64로 보낸다. `getPage`: base64를 `image/jpeg` Blob으로 바꾼다.
- `replaceYear`: `clearYear` → `saveYear` → 확인서 하나씩(판 없이 새로) → 쪽 하나씩. 매 단계 `onProgress(done,total)`.

- [ ] **Step 1: 실패하는 시험**
  - **remote-store.test**: `fetchFn`이 `loadAppsScript()`의 `doPost`로 답하는 통합 시험이다.
    - 코드 등록 → 학년도·확인서 저장·목록 → 쪽 왕복(바이트 같음)
    - 두 클라이언트 A·B가 같은 확인서를 열고, A 저장 뒤 B 저장 → `ConflictError`
    - 틀린 코드 → `CodeError`
    - `fetchFn`이 HTML 문자열을 돌려주면 → `RemoteError`, 메시지는 위 문구 그대로
    - `fetchFn`이 throw → 같은 `RemoteError`
    - `replaceYear`가 확인서 2·쪽 3일 때 onProgress 마지막 값이 `(6, 6)`(학년도 1 + 확인서 2 + 쪽 3)
  - **link.test**
    - `parseDeploymentId('https://script.google.com/macros/s/AKfycbx_abcdefghijklmnopqrstu/exec')` → `'AKfycbx_abcdefghijklmnopqrstu'`
    - `parseDeploymentId('https://evil.example/macros/s/AKfycbx_abcdefghijklmnopqrstu/exec')` → `null`
    - 짧은 ID → `null`
    - `sharedLink`에 코드가 들어가지 않는다.
- [ ] **Step 2: Run** `npx vitest run tests/unit/remote-store.test.ts tests/unit/link.test.ts` → FAIL
- [ ] **Step 3: 구현**
- [ ] **Step 4: Run** → PASS
- [ ] **Step 5: Commit** `"공유 저장소 클라이언트"`

### Task 4: 함께 쓰기 화면 (코드 화면, 설정, 충돌 안내, 공유 모드 백업)

**Files:**
- Create: `src/ui/CodeGate.tsx`, `src/ui/SharedSettings.tsx`
- Modify:
  - `src/main.tsx`: `?s=` 처리
  - `src/ui/App.tsx`
    - 공유 표시
    - 학년도 기억 키 분리: `volunteer-hours.shared.year`
    - `CodeError` 시 겹침 코드 창
  - `src/ui/Review.tsx`: 충돌 안내와 [새로 불러오기]
  - `src/ui/CertList.tsx`: 삭제 충돌 안내
  - `src/ui/Upload.tsx`: 저장 실패 문구
  - `src/ui/Backup.tsx`, `src/export/backup.ts`: 공유 모드 확인 문구, 진행 표시
  - `src/ui/Settings.tsx`: 함께 쓰기 구역
  - `src/pdf/errors.ts`: 저장 오류 메시지 통과
- Test: `tests/e2e/shared.spec.ts`
  - `tests/e2e/helpers.ts`에 `fakeAppsScript(page)`를 둔다. Node 쪽 `loadAppsScript()`를 `page.route('https://script.google.com/macros/s/**')`로 연결하고, 두 페이지가 같은 가짜를 공유할 수 있게 인스턴스를 인자로 받는다.

**Interfaces:**
- Consumes: Task 1~3
- **문구**(spec 6.1~6.3 그대로)
  - 코드 화면 제목: "봉사활동 모아보기 · 함께 쓰기"
  - 코드 화면 입력·선택·버튼: 라벨 "접속 코드", 체크 "이 컴퓨터에서 기억하기", 버튼 "들어가기"
  - 코드 화면 오류: "접속 코드가 맞지 않습니다." / "잠시 뒤 다시 시도해 주세요."
  - 충돌: "다른 선생님이 먼저 이 확인서를 고쳤습니다. 새로 불러오면 내가 고친 내용은 사라집니다." + 버튼 "새로 불러오기"
  - 공유 백업 불러오기 확인: "{year}학년도 함께 쓰는 기록을 백업 내용으로 바꿀까요? 다른 선생님들의 기록도 모두 바뀝니다."
  - 설정(혼자 쓰기)
    - 제목 "함께 쓰기"
    - 입력 "웹 앱 주소", "새 접속 코드"
    - 버튼 "공유 링크 만들기"
    - 결과: 링크 텍스트 + "링크 복사"
  - 설정(함께 쓰기)
    - "접속 코드 바꾸기"(입력 "지금 접속 코드", "새 접속 코드")
    - "공유 링크 복사"
    - "이 컴퓨터에서 나가기"
  - 위쪽 표시: "함께 쓰기"

- [ ] **Step 1: 실패하는 시험** `shared.spec.ts` (가짜 창구 하나, 브라우저 문맥 둘)
  1. **공유 링크 만들기**
     - 혼자 쓰기 설정 → 함께 쓰기에 가짜 `/exec` 주소와 "abc123"을 넣고 [공유 링크 만들기]
     - 링크가 `?s=`를 담고 "abc123"은 담지 않는다.
  2. **처음 들어가기**
     - 선생님 A가 링크 열기 → 코드 화면 → "zzz999" → "접속 코드가 맞지 않습니다."
     - "abc123" → 학년도 만들기 → 명렬표(1-3반 12명) → PDF 올리기(모양 2, 12명) → 완료
     - 네트워크 차단 목록 비어 있음(가짜 창구 주소만 허용)
  3. **다른 선생님이 같은 기록 보기**: 선생님 B(새 문맥) 링크 + 코드 → 확인서 목록에 1건, 학생별 보기에 12행
  4. **동시 고치기**
     - A와 B가 같은 확인서를 연다. A가 1행 시간을 3으로 바꿔 확인 완료.
     - B가 2행을 고쳐 확인 완료 → 충돌 문구. [새로 불러오기] → 1행 시간 3.
  5. **코드 바꾸기**
     - A가 설정에서 abc123 → qwe456으로 바꾼다.
     - B가 검토 화면에서 고친 뒤 저장 → 겹침 코드 창. B가 고친 값은 뒤 화면에 그대로 있다.
     - "qwe456" 입력 → 다시 [확인 완료] → 저장됨.
  6. **저장 실패**
     - 가짜 창구가 `saveCert`에서 네트워크 오류를 내게 하고 PDF 2개를 올린다.
     - 첫 파일은 "저장 실패: 기록 창구에 연결하지 못했습니다…", 둘째 파일은 오류를 끈 뒤 "완료".
  7. **백업 → 공유로 불러오기**
     - 혼자 쓰기에서 만든 백업 파일을 공유 설정에서 불러온다.
     - 확인 문구가 위와 같고, 진행 표시가 "n/n"(n = 1 + 확인서 수 + 쪽 수)으로 끝나며, 학생 합계가 백업과 같다.
  8. **기억하기**
     - 체크 없이 들어간 뒤 새로고침 → 코드 화면 없이 들어감(sessionStorage).
     - 새 문맥 → 코드 화면.
     - 체크하고 들어가면 새 탭에서도 바로 들어감.
     - 설정의 [이 컴퓨터에서 나가기] → 코드 화면. 새로고침해도 코드 화면.
  9. **잠금 문구**: 가짜 창구를 `locked` 상태로 두면 코드 화면에 "잠시 뒤 다시 시도해 주세요."
- [ ] **Step 2: Run** `npm run build && npx playwright test tests/e2e/shared.spec.ts --trace off` → FAIL
- [ ] **Step 3: 구현**
  - 코드 창은 `App` 위에 겹쳐 띄우고 App은 계속 마운트해 둔다(고친 내용 보존).
  - 저장 함수의 `CodeError`는 App에 알려 코드 창을 띄운다. 새 코드를 넣으면 창만 닫는다(사용자가 다시 저장).
- [ ] **Step 4: Run** 같은 명령 + 전체 e2e(혼자 쓰기 회귀) → PASS
- [ ] **Step 5: Commit** `"함께 쓰기 화면"`

### Task 5: 화면 다듬기 (간격·글자·버튼 규격 통일)

**Files:**
- Modify:
  - `src/ui/styles.css`: 토큰 정리 — `--space-1..7`, `--radius: 12px`, `--control-h: 42px`, 본문 16px/1.6
  - 각 화면 TSX: 임의 인라인 간격 제거, 클래스 통일
- Test: `tests/e2e/ui-consistency.spec.ts`

**Interfaces:** 없음(시각만)

- [ ] **Step 1: 실패하는 시험** `ui-consistency.spec.ts`: 학생별 보기·확인서 목록·올리기·설정·검토(직접 입력)·코드 화면을 차례로 열고 각 화면에서 확인한다.
  - 보이는 모든 `button`, `input[type=text|number|date|search|password]`, `select`의 높이가 40~44px(체크·라디오·파일 입력 제외, 표 안 작은 버튼은 `.compact`로 32px 허용)
  - `body` 글자 16px, `line-height` 1.6
  - `.panel`의 padding이 모두 같고 24px. 이웃한 `.panel` 사이 간격도 모두 같다.
  - 모든 margin/padding/gap 값이 {0,4,8,12,16,24,32,48}px 중 하나(계산된 스타일 기준, `.panel` 안 요소들)
- [ ] **Step 2: Run** `npm run build && npx playwright test tests/e2e/ui-consistency.spec.ts --trace off` → FAIL(지금 값이 섞여 있음)
- [ ] **Step 3: 구현**
  - 1280×800 화면을 전후로 캡처해 비교한다(가짜 이름만).
  - 주요 버튼은 화면마다 하나만 `.primary`로 둔다.
  - 좁은 화면(768px)에서 표는 가로 스크롤로 깨지지 않게 한다.
- [ ] **Step 4: Run** 같은 명령 + 전체 e2e → PASS
- [ ] **Step 5: Commit** `"화면 간격·글자·버튼 규격 통일"`

### Task 6: 설명서, 배포, 실제 주소 확인

**Files:**
- Modify:
  - `docs/사용설명서.md`
    - "7. 함께 쓰기": 설치 4단계, 들어가기, 동시 고치기, 코드 바꾸기, 저장 위치 문구 "기록은 설치한 선생님 구글 드라이브에 저장되며 접속 코드를 아는 사람만 볼 수 있습니다", 학교 계정 배포 제한 안내, 공용 컴퓨터에서 기억하기 쓰지 않기
    - Code.js 링크: `https://github.com/whdtlr4979-commits/bongsa/blob/main/apps-script/Code.js`
  - `README.md`
  - `.github/workflows/pages.yml`: 바꿀 것 없으면 그대로
- Test: 전체

- [ ] **Step 1: Run** `npx tsc -p . && npm test && npm run package && npx playwright test --trace off` → 전부 PASS
- [ ] **Step 2: Commit, push** → Pages 배포 성공 확인(`gh run list`)
- [ ] **Step 3: 실제 주소 확인**: `APP_URL=https://whdtlr4979-commits.github.io/bongsa/ npx playwright test tests/e2e/shared.spec.ts tests/e2e/review.spec.ts --trace off` → PASS
- [ ] **Step 4: 실제 Apps Script는 선생님 설치 뒤 확인**: 결과 보고에 "실제 창구는 아직 시험하지 못함"을 적는다.
