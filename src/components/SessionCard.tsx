import { useState } from 'react';
import { deleteProofAction, openDisputeAction, useAppState } from '../data/mockStore';
import {
  formatDotDate,
  formatDuration,
  formatKoreanDateTime,
  formatWon,
} from '../lib/format';
import { getSessionPointState, getTimerPreset, type SessionPointState } from '../lib/points';
import type { StudySession } from '../types/v18';
import { ConfidenceBadge } from './ConfidenceBadge';

const POINT_STATE_META: Record<SessionPointState, { label: string; cls: string }> = {
  pending: { label: '확인 대기', cls: 'bg-info-soft text-blue-800' },
  on_hold: { label: '이의신청 보류', cls: 'bg-warn-soft text-warn-dark' },
  confirmed: { label: '확정', cls: 'bg-okay-soft text-okay-dark' },
  paid_out: { label: '송금 완료', cls: 'bg-okay-soft text-okay-dark' },
  deducted: { label: '차감됨', cls: 'bg-danger-soft text-danger' },
  none: { label: '적립 없음', cls: 'bg-slate-100 text-muted' },
};

interface SessionCardProps {
  session: StudySession;
  /** 자녀 중단 수단: 저장된 증거 삭제 버튼 노출 */
  allowDeleteProof?: boolean;
  highlight?: boolean;
}

/**
 * 세션 카드 — 자녀의 '내 기록'과 방금 끝난 세션 결과에 공통 사용.
 * 신뢰도 배지(양호/확인 필요), 결과 인증(보관 기간·삭제 예정일), 1줄 이의신청 UI를 포함한다.
 */
export function SessionCard({ session, allowDeleteProof = false, highlight = false }: SessionCardProps) {
  const state = useAppState();
  const [disputing, setDisputing] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const proof = session.proof_id ? state.proofs.find((p) => p.id === session.proof_id) : undefined;
  const preset = getTimerPreset(session.timer_mode);
  const pointState = getSessionPointState(state.ledger, session);
  const stateMeta = POINT_STATE_META[pointState];
  const canDispute =
    session.dispute_status === 'none' &&
    (pointState === 'pending' || pointState === 'confirmed') &&
    session.credited_amount > 0;

  const submitDispute = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      openDisputeAction(session.id, note);
      setDisputing(false);
      setNote('');
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '이의신청을 보내지 못했어요.');
    }
  };

  const handleDeleteProof = () => {
    if (!proof) return;
    if (!window.confirm('이 결과 인증을 삭제할까요? 삭제하면 다시 볼 수 없어요.')) return;
    deleteProofAction(proof.id);
  };

  const isExpired = proof ? new Date(proof.expires_at).getTime() < Date.now() : false;

  return (
    <article
      className={`card card-pad ${highlight ? 'border-okay/50 ring-2 ring-okay/15' : ''}`}
      data-testid="session-card"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs text-muted">
            {formatKoreanDateTime(session.ended_at)} · {formatDuration(session.active_seconds)}
            {session.paused_seconds >= 60 ? ` · 잠깐 쉬기 ${formatDuration(session.paused_seconds)}` : ''}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span className="chip bg-slate-100 text-subink">{preset.label}</span>
            {session.timer_mode === 'custom' && session.planned_focus_min != null && (
              <span className="chip bg-slate-100 text-subink">
                {session.planned_focus_min}분/{session.planned_break_min ?? 0}분
              </span>
            )}
            {session.lecture_mode && <span className="chip bg-info-soft text-blue-800">PC 인강 모드</span>}
            {session.screen_shared && <span className="chip bg-slate-100 text-subink">화면 공유(선택)</span>}
            <ConfidenceBadge level={session.confidence_level} reason={session.confidence_reason} size="sm" />
            <span className={`chip ${stateMeta.cls}`}>{stateMeta.label}</span>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="num text-lg font-extrabold tracking-tight text-ink">
            {formatWon(session.credited_amount)}
          </div>
          {session.capped_amount > 0 && (
            <div className="num text-[11px] font-medium text-warn-dark">
              상한으로 {formatWon(session.capped_amount)} 제외
            </div>
          )}
          {!session.auto_credited && session.credited_amount === 0 && (
            <div className="text-[11px] text-muted">자동 적립 없음</div>
          )}
        </div>
      </div>

      <p className="mt-1.5 text-[11px] text-muted">
        {session.confidence_level === 'good' ? '신뢰도 양호' : '확인 필요'} 사유: {session.confidence_reason}
      </p>

      {/* 결과 인증 (증거 중심) */}
      <div className="mt-2.5 rounded-xl border border-line bg-slate-50 px-3 py-2">
        {proof && !proof.deleted_at ? (
          <div>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 text-xs text-ink">
                <span className="mr-1" aria-hidden="true">
                  {proof.proof_type === 'photo' ? '📷' : '📝'}
                </span>
                {proof.proof_type === 'photo' ? (
                  <span className="font-semibold">푼 문제 사진: {proof.photo_name}</span>
                ) : (
                  <span>“{proof.summary_text}”</span>
                )}
              </div>
              {allowDeleteProof && (
                <button
                  type="button"
                  className="shrink-0 text-[11px] font-semibold text-muted underline hover:text-danger"
                  onClick={handleDeleteProof}
                >
                  증거 삭제
                </button>
              )}
            </div>
            {proof.photo_data_url && (
              <img
                src={proof.photo_data_url}
                alt="결과 인증 사진"
                className="mt-2 max-h-40 rounded-lg border border-line object-contain"
              />
            )}
            <div className="num mt-1 text-[11px] text-muted">
              보관 {proof.retention_days}일 · {isExpired ? '보관 기간 만료(삭제 예정)' : `삭제 예정일 ${formatDotDate(proof.expires_at)}`}
            </div>
          </div>
        ) : proof && proof.deleted_at ? (
          <div className="text-xs text-muted">
            증거가 삭제됐어요 (자녀 요청 · {formatKoreanDateTime(proof.deleted_at)})
          </div>
        ) : (
          <div className="text-xs text-warn-dark">
            결과 인증 없음 — ‘확인 필요’로 적립되어 부모님 확인을 기다려요
          </div>
        )}
      </div>

      {/* 1줄 이의신청 */}
      {session.dispute_status === 'open' && (
        <div className="mt-2.5 rounded-xl border border-warn/30 bg-warn-soft/60 px-3 py-2">
          <div className="text-xs font-bold text-warn-dark">이의신청 중 · 포인트 확정 차감 보류</div>
          <div className="mt-0.5 text-xs text-ink">“{session.dispute_note}”</div>
          <div className="mt-1 text-[11px] leading-relaxed text-warn-dark">
            이의신청이 해결될 때까지 차감이 보류되고, 부모님이 내용을 확인해 전액 인정 또는 조정 중에 골라요.
          </div>
        </div>
      )}
      {session.dispute_status === 'resolved_uphold' && (
        <div className="mt-2.5 rounded-xl border border-okay/30 bg-okay-soft/50 px-3 py-2 text-xs text-okay-dark">
          이의신청 인용 — 전액 확정됐어요.
          {session.parent_resolution_note ? ` (${session.parent_resolution_note})` : ''}
        </div>
      )}
      {session.dispute_status === 'resolved_adjust' && (
        <div className="mt-2.5 rounded-xl border border-line bg-slate-50 px-3 py-2 text-xs text-subink">
          이의신청 조정 완료 — 일부 차감 후 확정됐어요.
          {session.parent_resolution_note ? ` (${session.parent_resolution_note})` : ''}
        </div>
      )}

      {pointState === 'pending' && session.dispute_status === 'none' && (
        <p className="mt-2 text-[11px] text-muted">
          부모님이 확인하면 확정돼요. 결과가 억울하면 1줄 이의신청을 남길 수 있어요.
        </p>
      )}

      {canDispute && !disputing && (
        <button
          type="button"
          className="mt-2 text-xs font-semibold text-info underline underline-offset-2"
          onClick={() => {
            setDisputing(true);
            setError(null);
          }}
        >
          결과가 억울해요 · 1줄 이의신청
        </button>
      )}

      {disputing && (
        <form className="mt-2 space-y-2" onSubmit={submitDispute}>
          <label className="label" htmlFor={`dispute-${session.id}`}>
            이의신청 이유 (한 줄, 80자 이내)
          </label>
          <input
            id={`dispute-${session.id}`}
            className="input"
            placeholder="예: 쉬는 시간에 오답노트를 보고 있었어요"
            maxLength={80}
            autoFocus
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-muted">신청하면 부모님이 차감하기 전에 꼭 확인해요.</span>
            <div className="flex gap-2">
              <button type="button" className="btn-soft !px-3 !py-1.5 !text-xs" onClick={() => setDisputing(false)}>
                취소
              </button>
              <button
                type="submit"
                className="btn-amber !px-3 !py-1.5 !text-xs"
                disabled={note.trim().length === 0}
                data-testid="submit-dispute"
              >
                이의신청 보내기
              </button>
            </div>
          </div>
          {error && <p className="text-xs font-medium text-danger">{error}</p>}
        </form>
      )}
    </article>
  );
}
