import type { Certificate } from '../model/types';
import { activitiesOf, crossDuplicates, type StudentSummary } from '../domain/aggregate';
import { originalPdfName, certLabel } from '../export/pdf';
import { OriginalViewer } from './OriginalViewer';

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const period = (s: string | null, e: string | null) => (!s ? '날짜 없음' : e && e !== s ? `${s} ~ ${e}` : s);
const CATEGORY = { 교육과정내: '교육과정 내', 교육과정외: '교육과정 외' } as const;

/** 숫자 칸 네 개짜리 요약 줄 [이름, 값, 단위] */
export function Stats({ items, wide = false }: { items: [string, string, string][]; wide?: boolean }) {
  return (
    <dl class={wide ? 'stats info' : 'stats'}>
      {items.map(([label, value, unit]) => (
        <div class="stat"><dt>{label}</dt><dd class="tnum">{value}<small>{unit}</small></dd></div>
      ))}
    </dl>
  );
}

export function StudentDetail({ student, certs, onBack, onOpenCert, viewing, onView }: {
  student: StudentSummary; certs: Certificate[]; onBack: () => void; onOpenCert: (id: string) => void;
  /** 오른쪽에 원문을 펼친 확인서 */
  viewing?: Certificate; onView: (id: string | null) => void;
}) {
  const acts = activitiesOf(student.id, certs);
  const byId = new Map(certs.map((c) => [c.id, c]));
  const dups = crossDuplicates(certs);
  return (
    <>
      <div class="head">
        <div class="head-txt">
          <p class="sub tnum">{student.id}</p>
          <h1>{student.name || student.id}</h1>
        </div>
        <div class="head-nav"><button onClick={onBack}>학생 목록으로</button></div>
      </div>
      <Stats items={[['합계', fmt(student.hours), '시간'], ['교육과정 내', fmt(student.hoursIn), '시간'], ['교육과정 외', fmt(student.hoursOut), '시간'], ['활동', String(student.count), '건']]} />
      <div class={viewing ? 'act-body with-viewer' : 'act-body'}>
      <div class="act-classes">
      {acts.length === 0
        ? <section class="panel"><p class="empty">확인 완료된 봉사활동이 없습니다.</p></section>
        : (
          <ul class="entries" aria-label="봉사활동 내역">
            {acts.map((a) => (
              <li class="entry">
                <div class="entry-top">
                  <div class="entry-title">
                    <h3>{a.header.content || <span class="muted">내용 없음</span>}</h3>
                    <p class="tnum">{period(a.header.startDate, a.header.endDate)}</p>
                  </div>
                  <span class="entry-hours tnum">{fmt(a.hours)}<small>시간</small></span>
                </div>
                <div class="meta">
                  {a.header.place && <span>장소 <b>{a.header.place}</b></span>}
                  {a.header.org && <span>기관 <b>{a.header.org}</b></span>}
                  {a.header.area && <span>영역 <b>{a.header.area}</b></span>}
                  {a.header.category && <span>구분 <b>{CATEGORY[a.header.category]}</b></span>}
                  {dups.has(`${student.id}|${a.certId}`) && <span class="chip orange">중복 의심</span>}
                  {byId.get(a.certId)?.pageIds.length
                    ? <button type="button" class="compact push" aria-pressed={viewing?.id === a.certId} onClick={() => onView(a.certId)}>원본 보기</button>
                    : <span class="muted manual-note push">직접 입력</span>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      {viewing && (
        <OriginalViewer key={viewing.id} cert={viewing} title={`${period(viewing.header.startDate, viewing.header.endDate)} 확인서 원문`}
          fileName={originalPdfName(viewing.header.startDate, viewing.header.content, certLabel(viewing.participants.map((p) => p.studentId)))}
          onClose={() => onView(null)} onOpenCert={onOpenCert} />
      )}
      </div>
    </>
  );
}
