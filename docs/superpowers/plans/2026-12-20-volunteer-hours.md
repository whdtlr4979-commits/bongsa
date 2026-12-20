# 학생별 봉사활동 모아보기 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 스캔한 단체봉사활동 실시 확인서 PDF를 브라우저 안에서 OCR해 학생별 봉사활동 목록·합계를 보여 주는, 설치·인터넷 없이 `index.html` 더블클릭으로 여는 오프라인 웹앱.

**Architecture:** Vite + Preact + TypeScript 정적 앱. 빌드 결과는 `dist/` 폴더(`index.html` 하나에 앱 코드를 인라인 + `ocr-src.js`). OCR은 tesseract.js를 **Blob 워커**로 돌리고, 워커 소스에 tesseract 코어(wasm 내장)와 한국어·영어 인식 데이터(base64)를 넣어 `file://`에서도 네트워크 없이 동작하게 한다. 데이터는 IndexedDB에 저장한다. 순수 로직(학번·시간·날짜 해석, 명렬표, 확인서 항목 해석, 명단 추출, 집계)은 DOM과 분리해 vitest로 시험하고, 전체 흐름은 Playwright로 `file://`에서 시험한다.

**Tech Stack:** Node 22, Vite 6, Preact 10, TypeScript 5, tesseract.js 7 + tesseract.js-core 6(simd-lstm) + @tesseract.js-data/kor·eng(4.0.0_best_int), pdfjs-dist 6, xlsx(SheetJS) 0.18.5, idb 8, vitest, Playwright(사전 설치된 Chromium 사용, `playwright install` 금지), vite-plugin-singlefile.

**Spec:** `docs/2026-12-20-design.md`

## Global Constraints

- 실행 중 네트워크 요청 0건이다. CDN, 외부 글꼴, 분석 스크립트를 쓰지 않는다. E2E에서 `file:` 이외 요청은 모두 실패로 처리한다.
- `dist/index.html`을 `file://`로 열어 최신 Chrome·Edge에서 동작해야 한다. 서버와 설치가 없다.
- UI 문구는 모두 한국어다.
- **학생 개인정보 보호**
  - 선생님이 준 실제 확인서는 저장소 밖에 둔다. 경로는 환경변수 `SAMPLES_DIR`로만 받는다.
  - 커밋, 테스트 픽스처, 로그, 스크린샷에 실제 학생 이름이나 학번을 넣지 않는다.
  - 실제 샘플 시험은 개수만 출력한다.
  - 합성 픽스처는 가짜 이름(`학생001` 등)을 쓴다.
- **학번:** 5자리 = 학년(1) + 반(2자리) + 번호(2자리). 예: 1학년 1반 14번 → `10114`
- **인정시간:** 0.5 단위 숫자. "2", "8시간", "1시간30분", "1.5" 모두 허용한다.
- 기록은 학년도(예: 2026) 단위로 나눈다.
- 합계와 엑셀 내보내기에는 `status === 'done'`인 확인서만 들어간다. 화면에는 검토 중 확인서 수를 늘 표시한다.
- 확인서를 저장할 때 빨간색·노란색 칸이 남아 있으면 경고만 하고 막지 않는다.
- 원본 쪽 이미지는 보기용 JPEG(긴 변 2000px, 품질 0.8)로 IndexedDB에 저장한다. OCR은 300dpi 렌더로 하고, 그 렌더는 저장하지 않는다.

## Review Focus

1. **명렬표 맨 위에 제목 줄이 여러 개 있는 엑셀**(NEIS 내보내기처럼 머리글이 3~5번째 줄)과 학번 없이 학년·반·번호 열만 있는 엑셀 → 앞 10줄에서 머리글을 찾아 학번을 만든다. *Task 3 테스트*
2. **같은 확인서에 같은 학번이 두 번** 나옴(2단 표 OCR 중복 등) → 검토 화면에 `duplicate`로 표시한다. 집계에서는 확인서 하나당 학생 한 번만 센다(두 행 중 큰 시간). *Task 5, Task 7 테스트*
3. **명렬표를 다시 올렸더니 저장된 학번이 사라짐**(전출) → 기록과 시간은 유지하고, 이름 자리에 "(명렬표에 없음)"을 표시한다. *Task 7 테스트*
4. **회전된 스캔 PDF**(샘플 중 `/Rotate 270` 쪽이 있음) → 바로 선 방향으로 렌더하고 OCR한다. *Task 6 테스트*
5. **PDF 여러 개 중 하나가 깨졌거나 암호가 걸림** → 그 파일만 "읽기 실패"로 표시하고 나머지는 계속 처리한다. *Task 8 테스트*

---

## 파일 구조

```
volunteer-hours/
  package.json, tsconfig.json, vite.config.ts, vitest.config.ts, playwright.config.ts, .gitignore
  scripts/build-ocr-src.mjs     # dist/ocr-src.js 생성 (워커 소스 + 언어데이터 인라인)
  scripts/ocr-worker-shim.js    # 워커 안 fetch 가로채기 (언어데이터 제공)
  scripts/package-zip.mjs       # dist → 봉사활동모아보기.zip
  scripts/sample-accuracy.mjs   # SAMPLES_DIR 실제 샘플 개수 측정 (개인정보 출력 금지)
  src/
    model/types.ts              # 모든 도메인 타입
    domain/ids.ts               # 학번 조합·분해·후보 제안
    domain/hours.ts             # 인정시간 해석
    domain/dates.ts             # 봉사기간·확인일 해석
    roster/parseRoster.ts       # 시트 행 → 명렬표
    roster/readSheet.ts         # 파일 → 시트 행 (SheetJS)
    extract/header.ts           # 윗부분 OCR 줄 → CertHeader
    extract/participants.ts     # OCR 단어 상자 → 참여자 행
    ocr/engine.ts               # Blob 워커 tesseract 래퍼
    pdf/render.ts               # pdf.js 렌더 (fake worker)
    extract/pipeline.ts         # PDF 하나 → 확인서 초안
    store/db.ts                 # IndexedDB
    domain/aggregate.ts         # 학생별 집계·중복 의심
    export/excel.ts             # 엑셀 내보내기
    export/backup.ts            # 백업·복원
    ui/App.tsx, ui/YearSetup.tsx, ui/Upload.tsx, ui/Review.tsx, ui/PageViewer.tsx,
    ui/Students.tsx, ui/StudentDetail.tsx, ui/CertList.tsx, ui/styles.css
    main.tsx, index.html
  tests/unit/*.test.ts
  tests/fixtures/make-synthetic.ts   # 가짜 이름 확인서 PDF·명렬표 생성
  tests/e2e/*.spec.ts
  docs/
```

---

### Task 1: 뼈대 + 오프라인 OCR 엔진 + file:// 스모크 시험

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `playwright.config.ts`, `.gitignore`(`node_modules`, `dist`, `*.zip`, `samples/`), `index.html`, `src/main.tsx`, `src/ui/App.tsx`
- Create: `scripts/build-ocr-src.mjs`, `scripts/ocr-worker-shim.js`, `src/ocr/engine.ts`
- Test: `tests/e2e/offline-ocr.spec.ts`

**Interfaces:**
- Produces:
  - `interface OcrWord { text: string; conf: number; bbox: { x0: number; y0: number; x1: number; y1: number } }`
  - `interface OcrResult { text: string; words: OcrWord[]; lines: { text: string; bbox: OcrWord['bbox'] }[] }`
  - `createOcr(): Promise<Ocr>`
  - `interface Ocr { recognize(img: HTMLCanvasElement | ImageBitmap, opts?: { psm?: number; whitelist?: string }): Promise<OcrResult>; terminate(): Promise<void> }`
  - `npm run build` → `dist/index.html` + `dist/ocr-src.js`

검증된 방식(recon에서 Chromium file://로 확인함):
- `ocr-src.js`는 `window.__OCR_WORKER_SRC = "<문자열>"`을 정의한다.
- 그 문자열은 다음 순서로 이어 붙인다.
  1. `self.__LANG={kor:"<base64>",eng:"<base64>"}`
  2. shim: URL이 `offline-lang/<code>.traineddata`와 맞으면 `self.fetch`가 `__LANG`에서 디코딩한 `Response`를 돌려준다.
  3. `tesseract-core-simd-lstm.wasm.js`
  4. `self.TesseractCore=TesseractCore;`
  5. `tesseract.js/dist/worker.min.js`
- `createWorker('kor+eng', 1, { workerPath: blobURL(__OCR_WORKER_SRC), workerBlobURL: false, cacheMethod: 'none', corePath: 'inline.js', langPath: 'https://offline-lang' })`로 만든다.
- `{code,data}` 형태로 언어를 넘기는 방식은 tesseract.js 7 버그로 쓸 수 없다(`initialize`가 `l.data`로 join함).
- `tesseract.min.js`는 앱 번들에 import해서 쓴다. `index.html`에서 `ocr-src.js`를 일반 `<script src>`로 먼저 불러온다.

- [ ] **Step 1: Write the failing test** `tests/e2e/offline-ocr.spec.ts`
  - 테스트 `offline OCR works from file://`
    - `page.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : (blocked.push(r.request().url()), r.abort()))`
    - `file://${dist}/index.html?selftest=1`을 연다.
    - 앱은 selftest 모드에서 캔버스에 `10114 봉사활동 8시간`을 그려 OCR하고, 결과를 `window.__SELFTEST`에 넣는다.
    - `expect(await page.evaluate(() => window.__SELFTEST)).toContain('10114')`
    - `toContain('봉사활동')`
    - `expect(blocked).toEqual([])`
- [ ] **Step 2: Run** `npm run build && npx playwright test tests/e2e/offline-ocr.spec.ts --trace off`. Expected: FAIL(빌드 산출물 또는 selftest 없음).
- [ ] **Step 3: Implement** `scripts/build-ocr-src.mjs`, `scripts/ocr-worker-shim.js`, `src/ocr/engine.ts`, selftest 분기(`main.tsx`).
  - `vite.config.ts`: `vite-plugin-singlefile`, `base: './'`.
  - `build` 스크립트: `vite build && node scripts/build-ocr-src.mjs`.
- [ ] **Step 4: Run** 같은 명령. Expected: PASS, `blocked` 빈 배열.
- [ ] **Step 5: Commit** `git init`(최초 1회) 후 `git add -A && git commit -m "오프라인 OCR 엔진과 빌드 뼈대"`

### Task 2: 학번·인정시간·날짜 해석

**Files:**
- Create: `src/model/types.ts`, `src/domain/ids.ts`, `src/domain/hours.ts`, `src/domain/dates.ts`
- Test: `tests/unit/ids.test.ts`, `tests/unit/hours.test.ts`, `tests/unit/dates.test.ts`

**Interfaces:**
- Produces (`src/model/types.ts`):
  ```ts
  export type StudentId = string; // /^[1-3](0[1-9]|1[0-9])(0[1-9]|[1-4][0-9])$/
  export interface Student { id: StudentId; name: string }
  export interface Roster { students: Student[]; sourceFile: string; importedAt: string }
  export type Category = '교육과정내' | '교육과정외' | null;
  export type Area = '이웃돕기' | '환경보호' | '캠페인' | null;
  export interface CertHeader { category: Category; area: Area; startDate: string | null; endDate: string | null; timeText: string; org: string; contact: string; place: string; content: string; confirmDate: string | null; declaredTotal: number | null }
  export type RowFlag = 'ok' | 'unknown-id' | 'no-hours' | 'duplicate';
  export interface Participant { studentId: string; hours: number | null; flag: RowFlag; suggestions: StudentId[]; box?: { page: number; x0: number; y0: number; x1: number; y1: number } }
  export interface Certificate { id: string; year: number; fileName: string; pageIds: string[]; header: CertHeader; participants: Participant[]; status: 'review' | 'done'; manual: boolean; createdAt: string; updatedAt: string }
  export interface SchoolYear { year: number; roster: Roster | null; lastChangeAt: string | null; lastBackupAt: string | null }
  ```
- Produces:
  - `composeId(grade: number, cls: number, no: number): StudentId | null`
  - `splitId(id: StudentId): { grade: number; cls: number; no: number }`
  - `isValidIdShape(s: string): boolean`
  - `suggestIds(raw: string, known: Set<StudentId>): StudentId[]` — 한 자리만 다른 학번 후보, 최대 3개, 학번순
  - `parseHours(text: string): number | null`
  - `parseDateRange(text: string, fallbackYear: number): { start: string | null; end: string | null; timeText: string }`
  - `parseSingleDate(text: string): string | null`
  - 날짜는 모두 `YYYY-MM-DD` 형식이다.

- [ ] **Step 1: Write the failing tests** (기대값 그대로)
  - `composeId(1,1,14)==='10114'`, `composeId(2,10,15)==='21015'`, `composeId(4,1,1)===null`, `composeId(1,0,3)===null`
  - `suggestIds('10115', new Set(['10114','10116','20115']))` → `['10114','10116','20115']`
  - `suggestIds('99999', new Set(['10114']))` → `[]`
  - `parseHours('2')===2`, `('8시간')===8`, `(' 1시간 ')===1`, `('1시간30분')===1.5`, `('1.5')===1.5`, `('')===null`, `('가')===null`, `('2.3')===null`(0.5 단위 아님)
  - `parseDateRange('2026년 3월 11일~3월 13일',2026)` → `{start:'2026-03-11',end:'2026-03-13'}`
  - `parseDateRange('2026 년 9 월 19일(13:00-17:00)',2026)` → `{start:'2026-09-19',end:'2026-09-19',timeText:'13:00-17:00'}`
  - `parseDateRange('2026 년 3 월 16 일부터 2026 년 7 월 21 일까지',2026)` → `{start:'2026-03-16',end:'2026-07-21'}`
  - `parseDateRange('2026년 3월 4일',2026)` → 시작·끝 모두 `'2026-03-04'`
  - `parseSingleDate('2026 년 8 월 14 일')==='2026-08-14'`
- [ ] **Step 2: Run** `npx vitest run tests/unit` → FAIL
- [ ] **Step 3: Implement.** 날짜는 OCR 공백과 오인식에 관대하게 만든다. `년/월/일` 사이 공백, `.` 구분, 물결표·하이픈·`부터…까지`를 모두 받는다.
- [ ] **Step 4: Run** → PASS
- [ ] **Step 5: Commit** `"학번·시간·날짜 해석"`

### Task 3: 명렬표 가져오기

**Files:**
- Create: `src/roster/parseRoster.ts`, `src/roster/readSheet.ts`
- Test: `tests/unit/roster.test.ts`

**Interfaces:**
- Consumes: `composeId`, `isValidIdShape`, `Student`
- Produces:
  - `interface ColumnMapping { headerRow: number; id?: number; grade?: number; cls?: number; no?: number; name: number }`
  - `detectMapping(rows: string[][]): ColumnMapping | null`
    - 앞 10줄에서 머리글을 찾는다.
    - 이름 열: `성명|이름`
    - 학번 열: `학번`
    - 학년·반·번호 열: `학년`, `반`, `번호|번`
  - `parseRosterRows(rows: string[][], mapping: ColumnMapping): { students: Student[]; skipped: number[] }` — 빈 줄과 형식이 틀린 줄은 줄 번호를 `skipped`에 넣는다. 학번이 중복되면 뒤의 것을 버리고 `skipped`에 넣는다.
  - `readSheetRows(file: File): Promise<string[][]>` — 첫 시트, 모든 칸을 문자열로 읽는다(.xlsx/.xls/.csv).

- [ ] **Step 1: Write the failing tests**
  - 머리글이 1행이고 `['학번','성명']`인 경우 → `{headerRow:0,id:0,name:1}`. 두 학생을 해석한다.
  - **Review Focus 1:**
    - 제목 줄 3개 뒤에 `['학년','반','번호','성명']`이 온다 → `headerRow:3`.
    - 행 `['1','1','14','학생001']` → `{id:'10114',name:'학생001'}`
    - 숫자 칸 `'01'`도 같게 처리한다.
  - 머리글이 없으면 → `null`
  - 학번 `'1011'`(4자리) 행 → `skipped`에 포함
- [ ] **Step 2: Run** → FAIL
- [ ] **Step 3: Implement** (`xlsx`의 `read(arrayBuffer)` + `sheet_to_json(ws,{header:1,raw:false,defval:''})`)
- [ ] **Step 4: Run** → PASS
- [ ] **Step 5: Commit** `"명렬표 가져오기"`

### Task 4: 확인서 윗부분 항목 해석

**Files:**
- Create: `src/extract/header.ts`
- Test: `tests/unit/header.test.ts`

**Interfaces:**
- Consumes: `parseDateRange`, `parseSingleDate`, `CertHeader`
- Produces: `parseHeader(lines: string[], year: number): { header: CertHeader; uncertain: (keyof CertHeader)[] }`
  - 입력은 OCR이 읽은 윗부분 줄들이고, 위에서 아래 순서다.
  - **라벨 → 값:** 라벨을 찾아 같은 줄의 나머지를 값으로 쓴다. 라벨은 공백 무시하고 일부만 맞아도 된다.
    - `단체봉사 구분` → category
    - `인적 사항` → declaredTotal (`총\s*(\d+)\s*명`, 없으면 `외\s*(\d+)\s*명`+1)
    - `봉사활동 기간` → 날짜 범위
    - `봉사활동 기관` → org (같은 줄의 `기관 연락처` 뒤는 contact)
    - `봉사 영역` → area
    - `활동 장소` → place
    - `활동 내용` → content
    - 마지막 날짜 줄 → confirmDate
  - **체크 판정:** 선택지 이름 바로 뒤 괄호 안에 `○ O o 0 ● ◯ V v ✓` 중 하나가 있으면 선택된 것이다.
    - 선택이 정확히 하나면 그 값을 쓴다.
    - 0개나 2개 이상이면 null로 두고 `uncertain`에 넣는다.
  - 값을 못 찾은 항목도 `uncertain`에 넣는다.

- [ ] **Step 1: Write the failing tests** (합성 OCR 줄, 학생 이름 없음)
  - 줄 `['단체봉사 구분 정규교육과정 내 봉사활동 ( ) / 정규교육과정 외의 봉사활동 (O)', '인적 사항 OO고등학교 1학년 1반 학생001 외 51명(총 52명)', '봉사활동 기간 2026년 3월 11일~3월 13일', '봉사활동 기관 OO고등학교 기관 연락처 063-000-0000', '봉사 영역 이웃돕기활동( ) 환경보호활동( ) 캠페인활동( ○ )', '활동 장소 OO고등학교', '활동 내용 수학의 날 체험 부스 기획 및 운영', '2026년 3월 18일']`
  - 기대값:
    - `category:'교육과정외'`, `area:'캠페인'`, `declaredTotal:52`
    - `startDate:'2026-03-11'`, `endDate:'2026-03-13'`
    - `org:'OO고등학교'`, `contact:'063-000-0000'`, `content:'수학의 날 체험 부스 기획 및 운영'`
    - `confirmDate:'2026-03-18'`, `uncertain:[]`
  - `'(●)'`도 선택으로 본다. 두 괄호가 모두 비면 category null, `uncertain`에 `'category'`
  - `'외 10 명(총 11 명)'` → 11, `'외 9명'`만 있으면 → 10
- [ ] **Step 2: Run** → FAIL
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run** → PASS
- [ ] **Step 5: Commit** `"확인서 윗부분 항목 해석"`

### Task 5: 참여자 명단 추출과 명렬표 대조

**Files:**
- Create: `src/extract/participants.ts`
- Test: `tests/unit/participants.test.ts`

**Interfaces:**
- Consumes: `OcrWord`, `composeId`, `isValidIdShape`, `parseHours`, `suggestIds`, `Participant`
- Produces:
  - `extractParticipants(pages: { page: number; words: OcrWord[] }[], known: Set<StudentId>): Participant[]` — 읽은 순서(쪽 → 위에서 아래 → 왼쪽에서 오른쪽)를 유지한다.
  - `flagRows(rows: Participant[], known: Set<StudentId>): Participant[]` — flag와 suggestions를 다시 계산한다. 검토 화면에서 고칠 때마다 쓴다.

알고리즘(시그니처만으로 정해지지 않는 부분):
1. **줄 묶기:** 단어 상자의 세로 중심이 중앙값 높이의 0.6배 이내면 같은 줄로 묶는다.
2. **5자리 학번형 단어가 있는 줄**(표 모양 2·3): 각 학번 토큰마다, 오른쪽에서 다음 학번 토큰 전까지 `parseHours`가 숫자를 돌려주는 첫 토큰을 시간으로 쓴다. 이름 토큰은 버린다.
3. **학번형 토큰이 없는 줄**(표 모양 1: 학년·반·번호·성명·시간 2단): 정수 토큰을 왼쪽부터 훑는다.
   - 연속한 세 정수 `(g∈1..3, c∈1..19, n∈1..49)`를 찾아 `composeId`로 학번을 만든다.
   - 그 뒤 이름 토큰 하나를 건너뛰고, 다음 숫자형 토큰을 시간으로 쓴다.
   - 한 줄에서 여러 번 반복한다.
4. **판정:**
   - 머리글 줄(`학번|학년|성명|인정시간`이 들어간 줄)은 건너뛴다.
   - 학번이 `known`에 없으면 `unknown-id`로 두고 `suggestIds`로 후보를 채운다.
   - 시간을 못 읽으면 `no-hours`
   - 같은 확인서에 두 번째로 나온 학번은 `duplicate`
   - `box`는 학번 토큰 상자다.

- [ ] **Step 1: Write the failing tests** (합성 `OcrWord` 배열, helper `w(text,x0,y0)`로 높이 20 상자 생성)
  - **모양 2:** 한 줄에 `10114 학생001 2 10806 학생002 2 30113 학생003 2`, known에 세 학번 모두 있음 → 세 행, 모두 `ok`, hours 2
  - **모양 1:** 한 줄에 `1 9 7 학생004 4 2 10 15 학생005 4` → `['10907','21015']`, hours 4
  - **모양 1, 시간 칸 "8시간":** `1 8 5 학생006 8시간` → hours 8
  - 머리글 줄 `학번 성명 인정시간 학번 성명 인정시간`은 무시한다.
  - known에 없는 `10115`(known `10114`) → `unknown-id`, suggestions `['10114']`
  - 시간 칸이 비어 있음 → `no-hours`
  - **Review Focus 2:** 같은 학번이 두 줄에 나옴 → 두 번째 행이 `duplicate`
  - `flagRows`: `unknown-id` 행의 studentId를 `10114`로 고친 뒤 → `ok`
- [ ] **Step 2: Run** → FAIL
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run** → PASS
- [ ] **Step 5: Commit** `"참여자 명단 추출과 명렬표 대조"`

### Task 6: PDF 렌더 + 처리 파이프라인 + 합성 픽스처 + 실제 샘플 측정

**Files:**
- Create: `src/pdf/render.ts`, `src/extract/pipeline.ts`, `tests/fixtures/make-synthetic.ts`, `scripts/sample-accuracy.mjs`
- Test: `tests/e2e/pipeline.spec.ts`

**Interfaces:**
- Consumes: `createOcr`, `parseHeader`, `extractParticipants`, `Certificate`
- Produces:
  - `renderPdf(data: ArrayBuffer, dpi: number): Promise<{ canvases: HTMLCanvasElement[] }>`
    - pdf.js는 fake worker로 돌린다(`import 'pdfjs-dist/build/pdf.worker.mjs'`로 `globalThis.pdfjsWorker`를 설정).
    - 쪽 회전(`/Rotate`)을 반영한다.
  - `toViewJpeg(c: HTMLCanvasElement): Promise<{ blob: Blob; width: number; height: number }>` — 긴 변 2000px, 품질 0.8
  - `processPdf(file: File, ocr: Ocr, known: Set<StudentId>, year: number, onProgress: (p: { page: number; pages: number; stage: 'render' | 'ocr' }) => void): Promise<{ draft: Omit<Certificate, 'id' | 'pageIds' | 'createdAt' | 'updatedAt'>; pageImages: { blob: Blob; width: number; height: number }[]; uncertain: (keyof CertHeader)[] }>`
    - **1쪽:** 전체를 OCR한 뒤 `봉사활동 참여자 명단` 줄을 기준으로 나눈다. 그 위의 줄들은 `parseHeader`로, 아래 단어들은 명단으로 넘긴다.
    - **2쪽부터:** 전체를 명단으로 본다. 단, 1쪽에 `후면 참고`(공백 무시)가 있으면 모양 3으로 보고 2쪽부터는 OCR하지 않는다. 이미지만 저장하고 명단은 비워 둔다(선생님 결정: 모양 3 명단은 자동으로 읽지 않음).
    - **작은 글씨 대응:** 쪽의 단어 높이 중앙값이 20px 미만이면 2배 확대해 다시 OCR한다.
    - 명단 단어의 `box`는 보기용 JPEG 좌표로 환산해 저장한다.
  - **합성 픽스처:** `makeSyntheticPdf(kind: 1 | 2, students: { id: string; name: string; hours: number }[]): Promise<Buffer>`
    - Playwright로 확인서 양식 HTML(가짜 학교명·가짜 이름)을 렌더한다.
    - 그 결과를 150dpi 이미지만 든 PDF로 만들어 스캔본을 흉내 낸다.
    - `makeSyntheticRosterXlsx(students): Buffer`도 만든다.

- [ ] **Step 1: Write the failing test** `tests/e2e/pipeline.spec.ts`. 앱의 `?selftest=pipeline` 훅으로 `processPdf`를 호출한다.
  - 모양 2, 가짜 학생 30명, 시간 2 → `ok` 행이 27개 이상이고 `declaredTotal === 30`
  - 모양 1, 10명, `8시간` → `ok` 행이 9개 이상
  - **Review Focus 4:** `/Rotate 90`을 넣은 모양 2 PDF → 같은 기준 통과
  - `category`, `area`, `startDate`가 합성값과 같다.
- [ ] **Step 2: Run** `npm run build && npx playwright test tests/e2e/pipeline.spec.ts --trace off` → FAIL
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run** → PASS
- [ ] **Step 5: 실제 샘플 측정**
  - `SAMPLES_DIR=<경로> node scripts/sample-accuracy.mjs`
  - 파일마다 다음만 출력한다: 학번형 행 수, `declaredTotal`, 고유 학번 수, 시간 읽은 비율.
  - 학번 자체, 이름, OCR 원문은 출력하지 않는다.
  - 목표: 모양 1·2 샘플 3개는 고유 학번 수가 `declaredTotal`의 90% 이상. 모양 3(학년 전체 축소 명단)은 선생님 결정으로 자동 인식 대상이 아니며 측정에서 뺀다.
  - 미달하면 원인(전처리, 확대 배율, `psm`)을 조정하고 결과 숫자를 커밋 메시지에 남긴다.
- [ ] **Step 6: Commit** `"PDF 처리 파이프라인과 합성 픽스처"`

### Task 7: 저장소와 학생별 집계

**Files:**
- Create: `src/store/db.ts`, `src/domain/aggregate.ts`
- Test: `tests/unit/aggregate.test.ts`, `tests/unit/db.test.ts`(`fake-indexeddb`)

**Interfaces:**
- Consumes: 모든 모델 타입
- Produces:
  - `db.ts`:
    - `listYears(): Promise<SchoolYear[]>`
    - `getYear(y)`, `saveYear(y: SchoolYear)`
    - `listCerts(year): Promise<Certificate[]>`, `saveCert(c)`, `deleteCert(id)` — 쪽 이미지도 함께 지운다.
    - `savePage(blob, w, h): Promise<string>`, `getPage(id): Promise<{ blob: Blob; width: number; height: number }>`
    - `saveCert`와 `deleteCert`는 해당 연도의 `lastChangeAt`을 갱신한다.
  - `aggregate.ts`:
    - `interface StudentSummary { id: StudentId; name: string; inRoster: boolean; count: number; hours: number; hoursIn: number; hoursOut: number }`
    - `interface Activity { certId: string; header: CertHeader; hours: number }`
    - `summarize(roster: Roster | null, certs: Certificate[]): StudentSummary[]`
      - `done` 확인서만 센다.
      - 확인서 하나당 학생 한 번만 센다(중복 행은 큰 시간).
      - `hours === null` 행은 0으로 센다.
      - 명렬표에 있는데 활동이 0건인 학생도 포함한다.
      - 명렬표에 없는 학번도 `inRoster:false`, `name:'(명렬표에 없음)'`으로 포함한다.
      - 학번순으로 정렬한다.
    - `activitiesOf(id, certs): Activity[]` — `done`만, `startDate`순
    - `crossDuplicates(certs): Set<string>` — `${studentId}|${certId}` 키. 같은 학생, 같은 `startDate`, 같은 `content`(공백 무시)가 서로 다른 확인서에 있는 경우.
    - `pendingCount(certs): number`

- [ ] **Step 1: Write the failing tests**
  - `done` 2건 + `review` 1건 → review 건의 시간이 합계에 없고, `pendingCount === 1`
  - 교육과정내 2h, 교육과정외 4h → `hours:6`, `hoursIn:2`, `hoursOut:4`
  - **Review Focus 2:** 한 확인서에 같은 학번 2h·4h → 4h 한 번만 센다.
  - **Review Focus 3:** 명렬표에 없는 학번 `30101` 활동 → `{inRoster:false,name:'(명렬표에 없음)',hours:...}`
  - 활동 없는 명렬표 학생 → `count:0`, `hours:0`으로 목록에 있다.
  - `crossDuplicates`: 같은 날짜·내용 확인서 두 장에 같은 학생 → 두 키 모두 포함
  - db: 확인서를 저장하고 다시 불러오면 같다. `deleteCert` 뒤 `getPage`는 reject한다. 저장 뒤 `lastChangeAt`이 갱신된다.
- [ ] **Step 2: Run** → FAIL
- [ ] **Step 3: Implement** (`idb` 사용, 스토어 `years`·`certs`(index `year`)·`pages`)
- [ ] **Step 4: Run** → PASS
- [ ] **Step 5: Commit** `"저장소와 학생별 집계"`

### Task 8: 화면 1 — 학년도·명렬표, 확인서 올리기

**Files:**
- Create: `src/ui/App.tsx`(탭: 학생별 보기 · 확인서 목록 · 확인서 올리기 · 설정), `src/ui/YearSetup.tsx`, `src/ui/Upload.tsx`, `src/ui/styles.css`
- Test: `tests/e2e/upload.spec.ts`

**Interfaces:**
- Consumes: `readSheetRows`, `detectMapping`, `parseRosterRows`, `processPdf`, `db.*`
- Produces: 업로드가 끝나면 `status:'review'` 확인서들이 저장되고, 첫 확인서의 검토 화면(Task 9)으로 이동한다.

화면 규칙:
- **학년도:** 처음 열면 학년도(기본: 올해)를 묻는다. 학년도 선택 드롭다운과 "새 학년도"를 둔다.
- **명렬표:**
  - 열을 자동으로 찾으면 "학생 N명을 불러왔습니다(건너뛴 줄 M개)"를 표시한다.
  - 못 찾으면 첫 10줄 미리보기와 열 선택 드롭다운(학번 또는 학년·반·번호, 이름)을 보여 준다.
  - 명렬표가 없으면 업로드 탭을 막고 "먼저 명렬표를 올려 주세요"를 표시한다.
  - 설정 탭에 [명렬표 다시 올리기]를 둔다. 새 명렬표로 바꿔도 저장된 확인서는 건드리지 않는다(학번으로 연결).
- **업로드:**
  - 끌어다 놓기와 파일 선택을 지원한다. 여러 개를 받고 하나씩 차례로 처리한다.
  - 파일별 상태: 대기 / 읽는 중(쪽 i/n) / 완료(학생 N명, 확인 필요 K칸) / 읽기 실패(사유)
  - OCR 엔진은 한 번만 만들어 재사용한다.

- [ ] **Step 1: Write the failing test** (가짜 명렬표 xlsx, 합성 PDF 사용)
  - 명렬표를 올린 뒤 "학생 40명을 불러왔습니다"가 나온다.
  - 합성 PDF 2개와 깨진 PDF 1개(임의 바이트)를 올린다. **Review Focus 5:** 깨진 파일 행에 "읽기 실패"가 나오고 나머지 두 행은 "완료"다.
  - 새로고침 뒤 확인서 목록에 2건(검토 중)이 남아 있다(IndexedDB 유지).
  - 네트워크 차단 목록이 비어 있다.
- [ ] **Step 2: Run** → FAIL
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run** → PASS
- [ ] **Step 5: Commit** `"학년도·명렬표·업로드 화면"`

### Task 9: 화면 2 — 확인서 검토

**Files:**
- Create: `src/ui/Review.tsx`, `src/ui/PageViewer.tsx`
- Test: `tests/e2e/review.spec.ts`

**Interfaces:**
- Consumes: `flagRows`, `db.getPage/saveCert`, `splitId`, `Roster`
- Produces: `<Review certId={string} onDone={() => void} />`. 수동 입력에도 재사용한다. 확인서가 없으면 이미지 패널을 숨긴다.

화면 규칙:
- **왼쪽 `PageViewer`:** 쪽 넘김, 확대(맞춤 / 100% / 200%), 끌어서 이동. 선택된 행의 `box`를 반투명 노랑으로 강조한다.
- **오른쪽 위:** 윗부분 항목 입력칸.
  - 구분과 영역은 라디오, 날짜는 date 입력.
  - `uncertain` 항목은 노란 테두리로 표시한다.
- **오른쪽 아래:** 참여자 표.
  - 열: 학번(입력), 이름(명렬표, 없으면 빨간 "명렬표에 없음"), 인정시간(입력), 상태.
  - `unknown-id` 행은 빨간색이고 후보 버튼(예: "10114 학생001로 바꾸기")을 보여 준다.
  - `no-hours`는 노란색, `duplicate`는 주황색 + "중복" 표시.
  - 칸을 고칠 때마다 `flagRows`로 다시 판정한다.
- **도구 줄**
  - [행 추가]
  - [모두 N시간으로 채우기]: N은 가장 많은 시간값. 빈 칸만 채운다.
  - [학년·반 일괄 추가]: 학년(1~3), 반(전체 또는 1~), 시간을 넣으면 명렬표 학생 중 아직 없는 학번만 추가한다.
  - [선택 행 삭제]
  - [이 쪽부터 새 확인서로 나누기]: 현재 쪽 이후를 새 `review` 확인서로 옮긴다. 윗부분 항목은 빈 값이고, 해당 쪽의 행도 함께 옮긴다.
- **검산 줄:** "총 M명 기재 / 명단 K명"(다르면 빨간색), 빨간·노란·주황 칸 개수
- **저장 버튼**
  - [검토 중으로 저장]
  - [확인 완료]: 빨간·노란·주황 칸이 남으면 `confirm("확인이 필요한 칸이 N개 있습니다. 그래도 완료할까요?")`
  - 저장하면 다음 검토 중 확인서로 이동한다.

- [ ] **Step 1: Write the failing test**
  - 합성 확인서의 한 행 학번을 명렬표에 없는 값으로 바꾼다 → 빨간색과 후보 버튼이 나온다. 후보를 누르면 `ok`가 된다.
  - [학년·반 일괄 추가]로 1학년 2반(가짜 명렬표 20명) → 기존 행과 겹치지 않는 학번만 추가된다.
  - 노란 칸이 남은 채로 [확인 완료] → confirm 대화상자가 나오고, 수락하면 상태가 `done`이 된다.
  - 2쪽짜리 합성 PDF에서 2쪽 [나누기] → 확인서 목록이 2건이 된다.
- [ ] **Step 2: Run** → FAIL
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run** → PASS
- [ ] **Step 5: Commit** `"확인서 검토 화면"`

### Task 10: 화면 3 — 학생별 보기, 확인서 목록, 수동 입력

**Files:**
- Create: `src/ui/Students.tsx`, `src/ui/StudentDetail.tsx`, `src/ui/CertList.tsx`
- Test: `tests/e2e/students.spec.ts`

**Interfaces:**
- Consumes: `summarize`, `activitiesOf`, `crossDuplicates`, `pendingCount`, `<Review>`

화면 규칙:
- **학생별 보기**
  - 맨 위에 "검토 중인 확인서 N건(합계에 미포함)" 배너를 띄운다. N>0일 때만 보이고, 누르면 확인서 목록으로 간다.
  - 필터: 학년, 반, 검색(이름·학번)
  - 정렬: 학번순 / 시간 많은순 / 시간 적은순
  - 표 열: 학번, 이름, 건수, 합계 시간, 교육과정 내/외. 0시간 학생은 회색으로 표시한다.
- **학생 상세**
  - 표 열: 기간, 활동 내용, 장소, 기관, 영역, 구분, 인정시간, [원본 보기]
  - `crossDuplicates`에 걸린 행은 "중복 의심" 배지를 단다.
  - 아래에 합계와 내/외 소계를 표시한다.
- **확인서 목록:** 기간순이다. 열은 활동 내용, 인원, 상태, [열기], [삭제(확인 대화상자)]. [직접 입력]을 누르면 `manual:true`인 빈 확인서로 `<Review>`를 연다.

- [ ] **Step 1: Write the failing test**
  - 완료 확인서 2건(같은 학생 2h + 4h) → 학생 행 합계가 6이고, 상세에 2행이 있다.
  - 검토 중 1건이 있으면 배너에 "1건"이 나온다.
  - 수동 입력으로 학생 1명에게 3h를 넣고 완료 → 합계에 반영된다.
  - 시간 많은순으로 정렬하면 첫 행이 최다 시간 학생이다.
- [ ] **Step 2: Run** → FAIL
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run** → PASS
- [ ] **Step 5: Commit** `"학생별 보기·확인서 목록·수동 입력"`

### Task 11: 엑셀 내보내기, 백업·복원

**Files:**
- Create: `src/export/excel.ts`, `src/export/backup.ts`
- Modify: `src/ui/Students.tsx`([엑셀로 내보내기]), `src/ui/App.tsx`(설정 탭의 [백업 저장]·[백업 불러오기], 상단 "백업 필요" 표시)
- Test: `tests/unit/excel.test.ts`, `tests/e2e/backup.spec.ts`

**Interfaces:**
- Consumes: `summarize`, `activitiesOf`, `db.*`
- Produces:
  - `buildWorkbook(summaries: StudentSummary[], certs: Certificate[], roster: Roster | null): Uint8Array`
    - 시트 「학생별 합계」: 학번, 이름, 건수, 합계 시간, 교육과정 내, 교육과정 외
    - 시트 「활동 내역」: 학번, 이름, 시작일, 종료일, 활동 내용, 장소, 기관, 영역, 구분, 인정시간
    - 넘겨받은 `summaries`(현재 필터 적용분)의 학생만 넣는다.
    - 파일명: `봉사활동_${year}학년도_${YYYYMMDD}.xlsx`
  - `exportBackup(year: number): Promise<Blob>` — JSON `{ format: 'volunteer-hours-backup', version: 1, year, roster, certs, pages: { id, width, height, jpegBase64 }[] }`
  - `importBackup(file: File): Promise<{ year: number; certs: number }>`
    - 같은 학년도가 있으면 `confirm("2026학년도 기록을 백업 내용으로 바꿀까요?")` 뒤 교체한다.
    - 형식이 다르면 "백업 파일이 아닙니다" 오류를 낸다.
  - "백업 필요": `lastChangeAt > lastBackupAt`일 때 상단에 표시한다.

- [ ] **Step 1: Write the failing tests**
  - `buildWorkbook` 결과를 `xlsx.read`로 다시 읽으면 시트 이름 두 개와 머리글 행이 위와 같다. 합계 시트 값이 `summarize`와 같다.
  - e2e: 데이터 입력 → 백업 저장(다운로드 이벤트) → IndexedDB 삭제 후 새로고침 → 백업 불러오기 → 학생 합계와 원본 보기 이미지가 복원된다.
  - 다른 JSON 파일을 불러오면 "백업 파일이 아닙니다"가 나온다.
- [ ] **Step 2: Run** → FAIL
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run** → PASS
- [ ] **Step 5: Commit** `"엑셀 내보내기와 백업·복원"`

### Task 12: 배포 묶음과 사용 설명서

**Files:**
- Create: `scripts/package-zip.mjs`, `docs/사용설명서.md`(이 파일은 zip 안에 `사용설명서.html`로도 넣는다)
- Test: `tests/e2e/full-flow.spec.ts`

**Interfaces:**
- Produces: `npm run package` → `봉사활동모아보기.zip`
  - 담는 파일: `index.html`, `ocr-src.js`, `사용설명서.html`
  - 설명서 내용: 압축 풀기 → `index.html` 더블클릭(Chrome/Edge) → 명렬표 → 확인서 → 검토 → 학생별 보기·엑셀, 백업 권장, "데이터는 이 컴퓨터 브라우저에만 저장되며 외부로 전송되지 않습니다", 브라우저 방문 기록·사이트 데이터를 지우면 기록이 사라질 수 있다는 주의

- [ ] **Step 1: Write the failing test** `full-flow.spec.ts`
  - zip을 임시 폴더에 풀고 그 안의 `index.html`을 `file://`로 연다.
  - 명렬표 → 합성 PDF 2종(모양 1·2) 업로드 + 명단이 빈 확인서 1장(모양 3 대용)을 [학년·반 일괄 추가]로 처리 → 모두 완료 → 학생별 합계가 합성 정답과 같다 → 엑셀 다운로드
  - 전 과정에서 네트워크 차단 목록이 비어 있다.
- [ ] **Step 2: Run** → FAIL
- [ ] **Step 3: Implement**
- [ ] **Step 4: Run** `npm run package && npx playwright test --trace off`(전체) + `npx vitest run` → 모두 PASS
- [ ] **Step 5: 실제 샘플 재측정** `SAMPLES_DIR=... node scripts/sample-accuracy.mjs` — 개수만 기록한다.
- [ ] **Step 6: Commit** `"배포 묶음과 사용 설명서"`
