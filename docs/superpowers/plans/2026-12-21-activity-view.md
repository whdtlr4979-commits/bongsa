# 활동별 보기 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 활동(같은 시작일 + 같은 활동 내용)을 골라 참여 학생을 반별 카드로 보는 「활동별 보기」 탭.

**Architecture:** 저장 형식은 그대로. 순수 함수 `groupActivities`가 확인서들을 활동·반으로 묶고, `Activities` 화면이 학생별 보기와 같은 왼쪽 목록 + 오른쪽 내용 모양으로 그린다. 학생 이름을 누르면 App이 학생별 보기 탭으로 바꾸며 그 학생을 연다.

**Tech Stack:** Preact + TS, vitest, Playwright.

**Spec:** docs/superpowers/specs/2026-12-21-activity-view-design.md

## Global Constraints
- 가짜 이름만(학생NNNN). 실제 학생 정보는 시험·기록에 쓰지 않는다.
- 혼자 쓰기는 네트워크 요청 0.
- ui-consistency 규격(높이 36/30/44/40, 간격 4px 체계, 주요 단추 화면당 하나 이하)을 새 화면도 지킨다.
- 묶는 기준은 `crossDuplicates`와 같다: `startDate` + `content`의 공백 제거.

## Review Focus
- 명렬표에 없는 학번이 검토 중 확인서에 남아 있을 때 → 보이지 않아야 한다(명렬표가 있을 때).
- 같은 활동 안 두 확인서에 같은 학생 → 인원은 한 번만 센다.
- 인정시간 빈 칸(null) → 0으로 더하고 표에는 "시간 없음".
- 활동 내용이 빈 확인서 → "내용 없음"으로 한 묶음(같은 날끼리).
- 명렬표가 없을 때 → 학번만으로 보인다(이름 빈 칸).

---

### Task 1: groupActivities

**Files:** Create `src/domain/activities.ts`; Test `tests/unit/activities.test.ts`

**Interfaces — Produces:**
```ts
export interface ActivityRow { studentId: string; name: string; hours: number | null; certId: string; pending: boolean }
export interface ClassGroup { grade: number; cls: number; rows: ActivityRow[]; count: number; hours: number; certIds: string[]; pending: boolean }
export interface ActivityGroup { key: string; content: string; startDate: string | null; endDate: string | null; places: string[];
  certIds: string[]; pending: boolean; classes: ClassGroup[]; count: number; hours: number }
export function groupActivities(certs: Certificate[], roster: Roster | null): ActivityGroup[]
```
- count/hours: 확인 완료 확인서의 행만(같은 학번은 활동 안에서 한 번, 시간은 확인서별 합). pending: 검토 중 확인서가 하나라도 있으면 true.
- 반 카드 rows: 학번순, 같은 확인서 안 같은 학번은 큰 시간 하나. 반은 학년·반 순. 활동은 시작일 → 내용 순.

- [ ] Step 1: 테스트 — 반마다 따로 낸 확인서 2장이 한 활동·두 반으로 묶임(count, hours, certIds); 검토 중 확인서 행은 pending이고 합계에서 빠짐; 명렬표 밖 학번 제외; null 시간; 두 확인서에 같은 학생은 count 1.
- [ ] Step 2: `npx vitest run tests/unit/activities.test.ts` → FAIL(모듈 없음)
- [ ] Step 3: 구현
- [ ] Step 4: 같은 명령 → PASS
- [ ] Step 5: 커밋

### Task 2: 활동별 보기 화면

**Files:** Create `src/ui/Activities.tsx`; Modify `src/ui/App.tsx`, `src/ui/Students.tsx`(focus prop), `src/ui/styles.css`, `docs/사용설명서.md`, `tests/e2e/ui-consistency.spec.ts`(화면 추가); Test `tests/e2e/activities.spec.ts`

**Interfaces — Consumes:** `groupActivities`. Produces: `Activities({ year, certs, onOpenCert, onOpenStudent })`, `Students`에 `focus?: string | null`.

- [ ] Step 1: e2e — 1반·3반이 「환경 정화」 2026-04-01을 따로 냄 + 검토 중 확인서 하나:
  - 탭 「활동별 보기」 → 왼쪽(complementary 「활동 목록」)에 활동 단추 2개.
  - 「환경 정화」를 누르면 h1 「환경 정화」, 반 카드 region 「1학년 1반」, 「1학년 3반」; 요약 칸 참여 인원 `3명`, 확인서 `2장`.
  - 검토 중 활동 단추에 「검토 중」.
  - 반 카드의 학생 이름을 누르면 학생별 보기 탭이 선택되고 h1에 그 이름.
  - ui-consistency 화면 목록에 「활동별 보기」 추가.
- [ ] Step 2: `npm run build && npx playwright test tests/e2e/activities.spec.ts` → FAIL
- [ ] Step 3: 구현(학생별 보기와 같은 `.split`/`.side`/`.stu`/`.head`/`Stats` 사용, 반 카드는 `.panel` + 표)
- [ ] Step 4: 전체 `npm test`, `npm run build`, `npx playwright test --trace off` → 모두 통과
- [ ] Step 5: 커밋, main 합치기, 배포, APP_URL로 확인
