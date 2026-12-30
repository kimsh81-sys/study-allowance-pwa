import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  approveSessionAction,
  deductSessionAction,
  getPayoutBuckets,
  markPayoutSentAction,
  useAppState,
} from '../data/mockStore';
import { BalanceThreeTier } from '../components/BalanceThreeTier';
import { ConfidenceBadge } from '../components/ConfidenceBadge';
import { TransferHelperCard } from '../components/TransferHelperCard';
import { computeBalance, getTimerPreset } from '../lib/points';
import { formatFocusMetrics } from '../lib/focusPose';
import { formatDuration, formatKoreanDateTime, formatWon } from '../lib/format';
import { PRIVACY_COPY } from '../lib/privacyCopy';
import type { PayoutBucket, StudySession } from '../types/v18';

function pendingNetOf(ledger: { session_id: string | null; bucket: string; amount: number }[], sessionId: string): number {
  return ledger
    .filter((e) => e.session_id === sessionId && e.bucket === 'pending')
    .reduce((sum, e) => sum + e.amount, 0);
}

/** 확인 필요 세션 1건 — 승인 / 차감 */
function ReviewCard({ session }: { session: StudySession }) {
  const state = useAppState();
  const [mode, setMode] = useState<'idle' | 'deduct'>('idle');
  const [deductAmount, setDeductAmount] = useState(0);
  const [memo, setMemo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const proof = session.proof_id ? state.proofs.find((p) => p.id === session.proof_id) : undefined;
  const preset = getTimerPreset(session.timer_mode);
  const pendingNet = pendingNetOf(state.ledger, session.id);
  const maxDeduct = Math.max(0, session.credited_amount);

  const run = (fn: () => void, successText: string) => {
    try {
      fn();
      setError(null);
      setDone(successText);
      setMode('idle');
    } catch (err) {
      setError(err instanceof Error ? err.message : '처리하지 못했어요.');
    }
  };

  return (
    <article className="card card-pad" data-testid="review-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs text-muted">
            {formatKoreanDateTime(session.ended_at)} · {formatDuration(session.active_seconds)} · {preset.label}
            {session.lecture_mode ? ' · PC 인강' : ''}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <ConfidenceBadge level={session.confidence_level} reason={session.confidence_reason} size="sm" />
            <span className="chip bg-info-soft text-blue-800">확인 대기</span>
          </div>
        </div>
        <div className="num shrink-0 text-right text-xl font-extrabold text-ink">
          {formatWon(session.credited_amount)}
        </div>
      </div>

      <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2.5 text-xs">
        {proof && !proof.deleted_at ? (
          <div className="text-ink">
            <span className="mr-1">{proof.proof_type === 'photo' ? '📷' : '📝'}</span>
            {proof.proof_type === 'photo' ? (
              <span className="font-semibold">{proof.photo_name}</span>
            ) : (
              <span>“{proof.summary_text}”</span>
            )}
          </div>
        ) : proof && proof.deleted_at ? (
          <div className="text-muted">인증 삭제됨</div>
        ) : session.screen_verified ? (
          <div className="text-ink" data-testid="review-focus-metrics">
            <span className="mr-1">📷</span>
            {session.focus_metrics ? formatFocusMetrics(session.focus_metrics) : '화면 인증(웹캠)으로 확인'}
          </div>
        ) : session.focus_metrics ? (
          <div className="text-warn-dark" data-testid="review-focus-metrics">
            <span className="mr-1">📷</span>
            {formatFocusMetrics(session.focus_metrics)}
          </div>
        ) : (
          <div className="text-warn-dark">결과 인증 없음</div>
        )}
      </div>

      {done && <p className="mt-2 rounded-xl bg-okay-soft px-3 py-2 text-xs font-medium text-okay-dark">{done}</p>}
      {error && <p className="mt-2 rounded-xl bg-danger-soft px-3 py-2 text-xs font-medium text-danger">{error}</p>}

      {!done && pendingNet > 0 && (
        <div className="mt-3">
          {mode !== 'deduct' ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className="btn-primary !text-xs"
                onClick={() => run(() => approveSessionAction(session.id), '승인했어요')}
                data-testid="approve-session"
              >
                승인
              </button>
              <button
                type="button"
                className="btn-ghost !text-xs"
                onClick={() => {
                  setMode('deduct');
                  setDeductAmount(0);
                  setMemo('');
                  setError(null);
                }}
              >
                차감
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-line bg-slate-50 p-3">
              <label className="label" htmlFor={`deduct-${session.id}`}>
                차감 금액 (최대 {formatWon(maxDeduct)})
              </label>
              <input
                id={`deduct-${session.id}`}
                type="number"
                min={1}
                max={maxDeduct}
                step={10}
                className="input num"
                value={deductAmount || ''}
                placeholder="0"
                onChange={(e) => setDeductAmount(Math.max(0, Math.min(maxDeduct, Number(e.target.value) || 0)))}
              />
              <label className="label mt-2" htmlFor={`deduct-memo-${session.id}`}>
                사유
              </label>
              <input
                id={`deduct-memo-${session.id}`}
                className="input"
                placeholder="예: 인증 없음"
                maxLength={60}
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
              />
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button type="button" className="btn-soft !text-xs" onClick={() => setMode('idle')}>
                  취소
                </button>
                <button
                  type="button"
                  className="btn-amber !text-xs"
                  disabled={deductAmount <= 0}
                  onClick={() =>
                    run(
                      () => deductSessionAction(session.id, deductAmount, memo.trim() || '부모 차감', new Date()),
                      `${formatWon(deductAmount)} 차감 · ${formatWon(maxDeduct - deductAmount)} 확정`,
                    )
                  }
                >
                  차감 확정
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

/** /parent/payouts — 송금 대기 */
export function ParentReviewPage() {
  const state = useAppState();
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  const balance = computeBalance(state.ledger);
  const buckets = getPayoutBuckets(state);

  const reviewSessions = [...state.sessions]
    .filter((s) => !s.payout_request_id && pendingNetOf(state.ledger, s.id) > 0)
    .sort((a, b) => b.ended_at.localeCompare(a.ended_at));

  const totalToSend = buckets.reduce((sum, b) => sum + b.amount, 0);
  const sentHistory = [...state.payoutRequests]
    .filter((p) => p.status === 'marked_sent')
    .sort((a, b) => (b.marked_sent_at ?? '').localeCompare(a.marked_sent_at ?? ''))
    .slice(0, 5);

  const handleMarkSent = (bucket: PayoutBucket, payload: { method: 'manual_transfer' | 'toss_sdk'; transferRef: string | null }) => {
    try {
      markPayoutSentAction(bucket, payload, new Date());
      setSendError(null);
      setSentNotice(`${formatWon(bucket.amount)} 송금 완료`);
      window.setTimeout(() => setSentNotice(null), 4000);
    } catch (err) {
      const message = err instanceof Error ? err.message : '처리하지 못했어요.';
      setSendError(message);
      throw err;
    }
  };

  return (
    <div className="space-y-4">
      <section className="card card-pad">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-ink">송금 대기</h1>
            <p className="num mt-0.5 text-xs text-muted">
              확인 필요 {reviewSessions.length} · 묶음 {buckets.length}
            </p>
          </div>
          <Link to="/parent/rules" className="btn-ghost !px-3 !py-1.5 !text-[11px]">
            송금 주기
          </Link>
        </div>

        <div className="mt-3">
          <BalanceThreeTier variant="compact" confirmed={balance.confirmed} pending={balance.pending} />
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-muted">{PRIVACY_COPY.aggregateShort}</p>

        <div className="mt-3 rounded-2xl bg-okay-soft/60 px-4 py-3.5">
          <div className="text-[11px] font-semibold text-okay-dark">보낼 금액</div>
          <div className="num mt-0.5 text-3xl font-extrabold tracking-tight text-ink">
            {formatWon(totalToSend)}
          </div>
          <div className="mt-1 text-[11px] text-subink">직접 송금 후 체크</div>
        </div>

        {sentNotice && (
          <p className="mt-2 rounded-xl bg-okay-soft px-3 py-2 text-xs font-semibold text-okay-dark">{sentNotice}</p>
        )}
        {sendError && <p className="mt-2 rounded-xl bg-danger-soft px-3 py-2 text-xs font-semibold text-danger">{sendError}</p>}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">확인 필요</h2>
          <span className="num text-[11px] text-muted">{reviewSessions.length}건</span>
        </div>
        <p className="px-1 text-[11px] leading-relaxed text-muted" data-testid="parent-pending-note">
          {PRIVACY_COPY.parentPendingNote}
        </p>
        {reviewSessions.length === 0 ? (
          <div className="card card-pad text-center text-xs text-muted">확인할 세션이 없어요</div>
        ) : (
          reviewSessions.map((s) => <ReviewCard key={s.id} session={s} />)
        )}
      </section>

      <section className="space-y-3">
        <h2 className="section-title">송금 묶음</h2>
        {buckets.length === 0 ? (
          <div className="card card-pad text-center text-xs text-muted">보낼 금액이 없어요</div>
        ) : (
          buckets.map((b) => (
            <TransferHelperCard
              key={b.key}
              amount={b.amount}
              periodLabel={b.period_label}
              sessionCount={b.sessions.length}
              bank={state.bankAccount.bank}
              accountNumber={state.bankAccount.accountNumber}
              holder={state.bankAccount.holder}
              tossDeepLinkBase={state.bankAccount.tossDeepLinkBase}
              onMarkSent={(payload) => handleMarkSent(b, payload)}
            />
          ))
        )}
      </section>

      {sentHistory.length > 0 && (
        <section className="card card-pad">
          <h2 className="section-title">최근 송금</h2>
          <ul className="mt-1 divide-y divide-line">
            {sentHistory.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 py-2.5">
                <div>
                  <div className="text-xs font-semibold text-ink">{p.period_label}</div>
                  <div className="text-[11px] text-muted">
                    {p.marked_sent_at ? formatKoreanDateTime(p.marked_sent_at) : '-'}
                    {p.transfer_ref ? ` · ${p.transfer_ref}` : ''}
                  </div>
                </div>
                <span className="num text-sm font-bold text-ink">{formatWon(p.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
