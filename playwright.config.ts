import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 180_000,
  workers: 2,
  use: {
    trace: 'off',
    viewport: { width: 1400, height: 900 },
    // 리눅스 Chromium은 로캘이 UTF-8이 아니면 한글 내려받기 파일 이름을 'download'로 바꾼다(Windows는 해당 없음).
    launchOptions: { env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } },
  },
});
