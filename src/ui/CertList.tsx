import type { Certificate } from '../model/types';
import { useState } from 'preact/hooks';
import { getStore } from '../store/current';
import { CodeError, ConflictError } from '../store/types';
import { sortCerts, type CertSort } from '../domain/certSort';

export const periodText = (c: Certificate) => {
  const { startDate: s, endDate: e } = c.header;
  if (!s) return '날짜 없음';
  return e && e !== s ? `${s} ~ ${e}` : s;
};

export function CertList({ certs, onOpen, onChange, onManual }: { certs: Certificate[]; onOpen: (id: string) => void; onChange: () => void; onManual: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<CertSort>('date');
  const sorted = sortCerts(certs, sort);
  async function remove(c: Certificate) {
    if (!confirm(`"${c.header.content || c.fileName}" 확인서를 지울까요? 이 확인서의 봉사시간이 학생 합계에서 빠집니다.`)) return;
    setError(null);
    try {
      await getStore().deleteCert(c);
    } catch (e) {
      if (e instanceof ConflictError) setError('다른 선생님이 먼저 이 확인서를 고쳤습니다. 목록을 새로 불러왔으니 다시 확인한 뒤 지워 주세요.');
      else if (!(e instanceof CodeError)) setError(`지우지 못했습니다. ${(e as Error).message}`);
    }
    onChange();
  }
  return (
    <section class="panel">
      <div class="panel-head">
        <h2>확인서 목록</h2>
        <div class="actions">
          <label class="inline">정렬<select class="compact" aria-label="정렬" value={sort} onChange={(e) => setSort((e.target as HTMLSelectElement).value as CertSort)}>
            <option value="date">날짜순</option>
            <option value="file">파일 이름순</option>
          </select></label>
          <button onClick={onManual}>직접 입력</button>
        </div>
      </div>
      {error && <p class="error" role="alert">{error}</p>}
      {sorted.length === 0
        ? <p class="empty">아직 올린 확인서가 없습니다. 확인서 올리기 탭에서 PDF를 올려 주세요.</p>
        : (
          <table class="list certs" aria-label="확인서 목록">
            <thead><tr><th>기간</th><th>파일</th><th>활동 내용</th><th class="num">인원</th><th>상태</th><th><span class="sr">할 일</span></th></tr></thead>
            <tbody>
              {sorted.map((c) => (
                <tr>
                  <td class="nowrap">{periodText(c)}</td>
                  <td class="file">{c.manual ? <span class="muted">직접 입력</span> : c.fileName}</td>
                  <td>{c.header.content || <span class="muted">내용 없음</span>}</td>
                  <td class="num">{c.participants.length}</td>
                  <td>{c.status === 'done' ? <span class="badge done">확인 완료</span> : <span class="badge todo">검토 중</span>}</td>
                  <td class="nowrap"><button onClick={() => onOpen(c.id)}>열기</button> <button class="quiet" onClick={() => remove(c)}>삭제</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
    </section>
  );
}
