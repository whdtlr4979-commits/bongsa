import type { Certificate } from '../model/types';
import { activitiesOf, crossDuplicates, type StudentSummary } from '../domain/aggregate';

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const period = (s: string | null, e: string | null) => (!s ? '날짜 없음' : e && e !== s ? `${s} ~ ${e}` : s);
const CATEGORY = { 교육과정내: '교육과정 내', 교육과정외: '교육과정 외' } as const;

export function StudentDetail({ student, certs, onBack, onOpenCert }: { student: StudentSummary; certs: Certificate[]; onBack: () => void; onOpenCert: (id: string) => void }) {
  const acts = activitiesOf(student.id, certs);
  const dups = crossDuplicates(certs);
  return (
    <section class="panel">
      <button class="quiet back" onClick={onBack}>학생 목록으로</button>
      <h2>{student.id} {student.name}</h2>
      <p class="totals">
        <strong>합계 {fmt(student.hours)}시간</strong>
        <span>교육과정 내 {fmt(student.hoursIn)}시간</span>
        <span>교육과정 외 {fmt(student.hoursOut)}시간</span>
        <span>{student.count}건</span>
      </p>
      {acts.length === 0
        ? <p class="empty">확인 완료된 봉사활동이 없습니다.</p>
        : (
          <div class="scroll">
            <table class="list" aria-label="봉사활동 내역">
              <thead><tr><th>기간</th><th>활동 내용</th><th>장소</th><th>기관</th><th>영역</th><th>구분</th><th class="num">인정시간</th><th></th></tr></thead>
              <tbody>
                {acts.map((a) => (
                  <tr>
                    <td class="nowrap">{period(a.header.startDate, a.header.endDate)}</td>
                    <td>{a.header.content || <span class="muted">내용 없음</span>}{dups.has(`${student.id}|${a.certId}`) && <span class="chip orange dup">중복 의심</span>}</td>
                    <td>{a.header.place}</td>
                    <td>{a.header.org}</td>
                    <td class="nowrap">{a.header.area ?? ''}</td>
                    <td class="nowrap">{a.header.category ? CATEGORY[a.header.category] : ''}</td>
                    <td class="num">{fmt(a.hours)}</td>
                    <td><button onClick={() => onOpenCert(a.certId)}>원본 보기</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </section>
  );
}
