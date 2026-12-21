import { useState } from 'preact/hooks';
import { BackupImport } from './Backup';
import { Brand } from './Brand';

/** 오늘 날짜 기준 학년도(3월 시작). */
export const currentSchoolYear = (d = new Date()) => (d.getMonth() < 2 ? d.getFullYear() - 1 : d.getFullYear());

export function YearSetup({ shared = false, existing, onCreate, onImported, onCancel }: { shared?: boolean; existing: number[]; onCreate: (year: number) => void; onImported: (year: number) => void; onCancel?: () => void }) {
  const [value, setValue] = useState(String(currentSchoolYear()));
  const year = Number(value);
  const valid = Number.isInteger(year) && year >= 2000 && year <= 2100;
  const dup = existing.includes(year);
  return (
    <main class="gate">
    <section class="gate-box wide">
      <Brand small={shared ? '함께 쓰기' : '혼자 쓰기'} />
      <h1>학년도 만들기</h1>
      <p>스캔한 단체봉사활동 실시 확인서를 학생별로 모아 봅니다. {shared ? '기록은 설치한 선생님 구글 드라이브에 저장되며 접속 코드를 아는 사람만 볼 수 있습니다.' : '모든 기록은 이 컴퓨터에만 저장됩니다.'}</p>
      <form onSubmit={(e) => { e.preventDefault(); if (valid && !dup) onCreate(year); }}>
        <label>
          학년도
          <input class="lg" type="number" inputMode="numeric" value={value} onInput={(e) => setValue((e.target as HTMLInputElement).value)} />
        </label>
        {dup && <p class="error">{year}학년도는 이미 있습니다.</p>}
        <div class="actions">
          <button type="submit" class="primary lg" disabled={!valid || dup}>시작하기</button>
          {onCancel && <button type="button" class="lg" onClick={onCancel}>취소</button>}
        </div>
      </form>
      <div class="restore">
        <p>다른 컴퓨터에서 쓰던 기록이 있으면 백업 파일을 불러오세요.</p>
        <BackupImport onImported={onImported} />
      </div>
    </section>
    </main>
  );
}
