import { deleteProofAction, useAppState } from '../data/mockStore';
import { formatDotDate, formatDuration, formatKoreanDateTime, formatWon } from '../lib/format';
import { getSessionPointState, getTimerPreset, type SessionPointState } from '../lib/points';
import { formatFocusMetrics } from '../lib/focusPose';
import type { StudySession } from '../types/v18';
import { ConfidenceBadge } from './ConfidenceBadge';

const POINT_STATE_META: Record<SessionPointState, { label: string; cls: string }> = {
  pending: { label: '확인 대기', cls: 'bg-info-soft text-blue-800' },
  confirmed: { label: '확정', cls: 'bg-okay-soft text-okay-dark' },
  paid_out: { label: '송금 완료', cls: 'bg-okay-soft text-okay-dark' },
  deducted: { label: '차감', cls: 'bg-danger-soft text-danger' },
  none: { label: '적립 없음', cls: 'bg-slate-100 text-muted' },
};

interface SessionCardProps {
  session: StudySession;
  allowDeleteProof?: boolean;
  highlight?: boolean;
}

/** 세션 카드 — 신뢰도 배지, 결과 인증, 포인트 상태 */
export function SessionCard({ session, allowDeleteProof = false, highlight = false }: SessionCardProps) {
  const state = useAppState();
  const proof = session.proof_id ? state.proofs.find((p) => p.id === session.proof_id) : undefined;
  const preset = getTimerPreset(session.timer_mode);
  const pointState = getSessionPointState(state.ledger, session);
  const stateMeta = POINT_STATE_META[pointState];

  const handleDeleteProof = () => {
    if (!proof) return;
    if (!window.confirm('이 결과 인증을 삭제할까요?')) return;
    deleteProofAction(proof.id);
  };

  const isExpired = proof ? new Date(proof.expires_at).getTime() < Date.now() : false;

  return (
    <article
      className={`card card-pad ${highlight ? 'border-mint/40 ring-2 ring-mint/10' : ''}`}
      data-testid="session-card"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[14px] font-medium text-muted">
            {formatKoreanDateTime(session.ended_at)} · {formatDuration(session.active_seconds)}
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span className="chip bg-slate-100 px-2.5 py-1 text-[12px] text-subink">{preset.label}</span>
            {session.lecture_mode && <span className="chip bg-info-soft px-2.5 py-1 text-[12px] text-blue-800">PC 인강</span>}
            <ConfidenceBadge level={session.confidence_level} reason={session.confidence_reason} size="sm" />
            <span className={`chip px-2.5 py-1 text-[12px] ${stateMeta.cls}`}>{stateMeta.label}</span>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="num text-[22px] font-extrabold leading-none tracking-[-0.02em] text-ink">
            {formatWon(session.credited_amount)}
          </div>
          {session.capped_amount > 0 && (
            <div className="num mt-1.5 text-[13px] font-semibold text-warn-dark">
              상한 초과 {formatWon(session.capped_amount)}
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 rounded-2xl bg-slate-50 px-4 py-3">
        {proof && !proof.deleted_at ? (
          <div>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 text-[14px] font-medium text-ink">
                <span className="mr-1" aria-hidden="true">
                  {proof.proof_type === 'photo' ? '📷' : '📝'}
                </span>
                {proof.proof_type === 'photo' ? (
                  <span className="font-semibold">{proof.photo_name}</span>
                ) : (
                  <span>“{proof.summary_text}”</span>
                )}
              </div>
              {allowDeleteProof && (
                <button
                  type="button"
                  className="shrink-0 text-[13px] font-semibold text-muted underline hover:text-danger"
                  onClick={handleDeleteProof}
                >
                  삭제
                </button>
              )}
            </div>
            {proof.photo_data_url && (
              <img
                src={proof.photo_data_url}
                alt="결과 인증 사진"
                className="mt-2 max-h-40 rounded-xl border border-line object-contain"
              />
            )}
            <div className="num mt-1.5 text-[13px] text-muted">
              {isExpired ? '삭제 예정' : `${formatDotDate(proof.expires_at)} 삭제`}
            </div>
          </div>
        ) : proof && proof.deleted_at ? (
          <div className="text-[14px] font-medium text-muted">인증이 삭제됐어요</div>
        ) : session.screen_verified ? (
          <div className="text-[14px] font-medium text-ink" data-testid="session-focus-metrics">
            <span className="mr-1" aria-hidden="true">
              📷
            </span>
            {session.focus_metrics ? formatFocusMetrics(session.focus_metrics) : '화면 인증으로 확인'}
          </div>
        ) : session.focus_metrics ? (
          <div className="text-[14px] font-medium text-warn-dark" data-testid="session-focus-metrics">
            <span className="mr-1" aria-hidden="true">
              📷
            </span>
            {formatFocusMetrics(session.focus_metrics)}
          </div>
        ) : (
          <div className="text-[14px] font-medium text-warn-dark">결과 인증 없음</div>
        )}
      </div>
    </article>
  );
}
