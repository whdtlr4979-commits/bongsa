import type { Certificate } from '../model/types';
import { getStore } from '../store/current';

export const periodText = (c: Certificate) => {
  const { startDate: s, endDate: e } = c.header;
  if (!s) return '날짜 없음';
  return e && e !== s ? `${s} ~ ${e}` : s;
};

export function CertList({ certs, onOpen, onChange, onManual }: { certs: Certificate[]; onOpen: (id: string) => void; onChange: () => void; onManual: () => void }) {
  const sorted = [...certs].sort((a, b) => (a.header.startDate ?? '').localeCompare(b.header.startDate ?? '') || a.createdAt.localeCompare(b.createdAt));
  async function remove(c: Certificate) {
    if (!confirm(`"${c.header.content || c.fileName}" 확인서를 지울까요? 이 확인서의 봉사시간이 학생 합계에서 빠집니다.`)) return;
    await getStore().deleteCert(c);
    onChange();
  }
  return (
    <section class="panel">
      <div class="panel-head">
        <h2>확인서 목록</h2>
        <button onClick={onManual}>직접 입력</button>
      </div>
      {sorted.length === 0
        ? <p class="empty">아직 올린 확인서가 없습니다. 확인서 올리기 탭에서 PDF를 올려 주세요.</p>
        : (
          <table class="list">
            <thead><tr><th>기간</th><th>활동 내용</th><th class="num">인원</th><th>상태</th><th></th></tr></thead>
            <tbody>
              {sorted.map((c) => (
                <tr>
                  <td class="nowrap">{periodText(c)}</td>
                  <td>{c.header.content || <span class="muted">{c.fileName}</span>}</td>
                  <td class="num">{c.participants.length}</td>
                  <td>{c.status === 'done' ? <span class="badge done">확인 완료</span> : <span class="badge review">검토 중</span>}</td>
                  <td class="nowrap"><button onClick={() => onOpen(c.id)}>열기</button> <button class="quiet" onClick={() => remove(c)}>삭제</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
    </section>
  );
}
