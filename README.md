# 봉사활동 모아보기

스캔한 「학교교육계획에 의한 단체봉사활동 실시 확인서」 PDF를 브라우저 안에서 읽어(OCR) 학생마다 봉사활동과 시간을 모아 보여 주는 웹앱입니다.

- **사이트**: https://whdtlr4979-commits.github.io/bongsa/
- **사용 설명서**: [docs/사용설명서.md](docs/사용설명서.md)

확인서·명렬표·학생 기록은 브라우저(IndexedDB)에만 저장되고 어디로도 전송되지 않습니다. 글자 읽기(tesseract.js)와 PDF 그리기(pdf.js)도 모두 브라우저 안에서 돌고, 필요한 데이터는 앱 파일에 들어 있습니다.

**함께 쓰기**(선택): 주소에 `?s=<배포 ID>`를 붙여 열면, 확인서·명렬표·원본 이미지를 브라우저 대신 선생님이 설치한 구글 Apps Script 기록 창구([apps-script/Code.js](apps-script/Code.js))에 저장해 여러 선생님이 접속 코드로 함께 씁니다. 글자 읽기는 그때도 브라우저 안에서 합니다. 설치 방법은 사용 설명서 「7. 함께 쓰기」에 있습니다.

- 사이트가 요청하는 곳은 `https://script.google.com/macros/s/<배포 ID>/exec` 하나입니다(혼자 쓰기는 0건).
- 접속 코드는 salt를 붙인 SHA-256 값만 스크립트 속성에 저장합니다. 틀린 코드는 2초 늦게 답하고, 10분에 30번 넘게 틀리면 10분 동안 모두 막습니다.
- 확인서마다 판(version)이 있어 동시에 고치면 뒤 저장을 거절합니다.

## 개발

```bash
npm ci
npm run build      # dist/index.html, dist/ocr-src.js
npm run package    # 봉사활동모아보기.zip (오프라인용 묶음) + dist/사용설명서.html
npm test           # 단위 시험 (vitest)
npm run e2e        # 화면 시험 (Playwright, dist를 file://로 연다)
```

`APP_URL=http://127.0.0.1:8000/ npm run e2e`처럼 주소를 주면 웹 서버에 올린 상태로 시험합니다.

`apps-script/Code.js`는 `tests/gas/`의 가짜 구글 서비스 위에서 그대로 돌려 시험합니다(`tests/unit/apps-script.test.ts`). 화면 시험은 `script.google.com` 요청을 가로채 같은 파일로 답합니다(`tests/e2e/shared.spec.ts`).

실제 확인서로 인식 정도를 재려면 `SAMPLES_DIR=/경로 node scripts/sample-accuracy.mjs` (개수만 출력). 실제 확인서는 저장소에 넣지 마세요.

## 사이트 배포

`main`에 올리면 `.github/workflows/pages.yml`이 빌드해 GitHub Pages로 내보냅니다. 처음 한 번은 저장소 **Settings → Pages → Source**를 **GitHub Actions**로 바꿔야 합니다.
