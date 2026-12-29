import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  approveSessionAction,
  deductSessionAction,
  getPayoutBuckets,
  markPayoutSentAction,
  resolveDisputeAction,
  useAppState,
} from '../data/mockStore';
import { BalanceThreeTier } from '../components/BalanceThreeTier';
import { ConfidenceBadge } from '../components/ConfidenceBadge';
import { TransferHelperCard } from '../components/TransferHelperCard';
import { computeBalance, describePayoutCycle, getTimerPreset } from '../lib/points';
import {
  formatDotDate,
  formatDuration,
  formatKoreanDateTime,
  formatWon,
} from '../lib/format';
import type { PayoutBucket, StudySession } from '../types/v18';

function pendingNetOf(ledger: { session_id: string | null; bucket: string; amount: number }[], sessionId: string): number {
  return ledger
    .filter((e) => e.session_id === sessionId && e.bucket === 'pending')
    .reduce((sum, e) => sum + e.amount, 0);
}

/** 확인 필요 세션 1건 — 승인 / 차감 / 이의신청 해결 */
function ReviewCard({ session }: { session: StudySession }) {
  const state = useAppState();
  const [mode, setMode] = useState<'idle' | 'deduct' | 'adjust'>('idle');
  const [deductAmount, setDeductAmount] = useState(0);
  const [memo, setMemo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const proof = session.proof_id ? state.proofs.find((p) => p.id === session.proof_id) : undefined;
  const preset = getTimerPreset(session.timer_mode);
  const pendingNet = pendingNetOf(state.ledger, session.id);
  const disputed = session.dispute_status === 'open';
  const maxDeduct = Math.max(0, session.credited_amount - 0);

  const run = (fn: () => void, successText: string) => {
    try {
      fn();
      setError(null);
      setDone(successText);
      setMode('idle');
    } catch (err) {
      setError(err instanceof Error ? err.message : '처리에 실패했어요.');
    }
  };

  return (
    <article className="card card-pad" data-testid="review-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs text-muted">
            {formatKoreanDateTime(session.ended_at)} · {formatDuration(session.active_seconds)} · {preset.label}
            {session.lecture_mode ? ' · PC 인강 모드' : ''}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <ConfidenceBadge level={session.confidence_level} reason={session.confidence_reason} />
            {disputed ? (
              <span className="chip bg-warn-soft text-warn-dark">이의신청 진행 중 · 차감 보류</span>
            ) : (
              <span className="chip bg-info-soft text-blue-800">확인 대기</span>
            )}
          </div>
        </div>
        <div className="num shrink-0 text-right text-lg font-extrabold text-ink">
          {formatWon(session.credited_amount)}
        </div>
      </div>

      <p className="mt-1.5 text-[11px] text-muted">판정 사유: {session.confidence_reason}</p>

      {/* 증거 */}
      <div className="mt-2 rounded-xl border border-line bg-slate-50 px-3 py-2 text-xs">
        {proof && !proof.deleted_at ? (
          <>
            <div className="text-ink">
              <span className="mr-1">{proof.proof_type === 'photo' ? '📷' : '📝'}</span>
              {proof.proof_type === 'photo' ? (
                <span className="font-semibold">푼 문제 사진: {proof.photo_name}</span>
              ) : (
                <span>“{proof.summary_text}”</span>
              )}
            </div>
            <div className="num mt-1 text-[11px] text-muted">
              자녀 본인 확인 {formatKoreanDateTime(proof.child_confirmed_at)} · 보관 {proof.retention_days}일 · 삭제 예정일{' '}
              {formatDotDate(proof.expires_at)}
            </div>
          </>
        ) : proof && proof.deleted_at ? (
          <div className="text-muted">자녀가 증거를 삭제했어요.</div>
        ) : (
          <div className="text-warn-dark">결과 인증 없음 — 세션 종료 시 10초 인증을 남기지 않았어요.</div>
        )}
      </div>

      {/* 자녀 이의신청 */}
      {disputed && (
        <div className="mt-2 rounded-xl border border-warn/30 bg-warn-soft/60 px-3 py-2 text-xs">
          <div className="font-bold text-warn-dark">자녀 1줄 이의신청</div>
          <div className="mt-0.5 text-ink">“{session.dispute_note}”</div>
          <div className="mt-1 text-[11px] leading-relaxed text-warn-dark">
            이의신청 중에는 포인트 확정 차감이 보류돼요. 아래에서 인용(전액) 또는 조정(일부 차감)을 골라 해결해 주세요.
          </div>
        </div>
      )}

      {done && <p className="mt-2 rounded-xl bg-okay-soft px-3 py-2 text-xs font-medium text-okay-dark">{done}</p>}
      {error && <p className="mt-2 rounded-xl bg-danger-soft px-3 py-2 text-xs font-medium text-danger">{error}</p>}

      {/* 부모 액션 */}
      {!done && !disputed && pendingNet > 0 && (
        <div className="mt-3">
          {mode !== 'deduct' ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                className="btn-primary !text-xs"
                onClick={() => run(() => approveSessionAction(session.id), '전액 확정했어요.')}
                data-testid="approve-session"
              >
                그대로 승인 (전액 확정)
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
                차감 후 확정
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
                placeholder="예: 500"
                onChange={(e) => setDeductAmount(Math.max(0, Math.min(maxDeduct, Number(e.target.value) || 0)))}
              />
              <label className="label mt-2" htmlFor={`deduct-memo-${session.id}`}>
                차감 사유 (자녀 화면에 그대로 보여요)
              </label>
              <input
                id={`deduct-memo-${session.id}`}
                className="input"
                placeholder="예: 결과 인증이 없어서 일부만 인정"
                maxLength={60}
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
              />
              <div className="mt-2 flex justify-end gap-2">
                <button type="button" className="btn-soft !text-xs" onClick={() => setMode('idle')}>
                  취소
                </button>
                <button
                  type="button"
                  className="btn-amber !text-xs"
                  disabled={deductAmount <= 0}
                  onClick={() =>
                    run(
                      () => deductSessionAction(session.id, deductAmount, memo.trim() || '부모님 차감', new Date()),
                      `${formatWon(deductAmount)} 차감하고 ${formatWon(maxDeduct - deductAmount)}을 확정했어요.`,
                    )
                  }
                >
                  차감하고 확정
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {!done && disputed && (
        <div className="mt-3">
          {mode !== 'adjust' ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                className="btn-primary !text-xs"
                onClick={() =>
                  run(
                    () => resolveDisputeAction(session.id, 'uphold', 0, '이의신청 인용 — 전액 확정', new Date()),
                    '이의신청을 인용하고 전액 확정했어요.',
                  )
                }
                data-testid="uphold-dispute"
              >
                이의신청 인용 (전액 확정)
              </button>
              <button
                type="button"
                className="btn-ghost !text-xs"
                onClick={() => {
                  setMode('adjust');
                  setDeductAmount(0);
                  setMemo('');
                  setError(null);
                }}
              >
                조정 후 확정 (일부 차감)
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-line bg-slate-50 p-3">
              <div className="text-[11px] text-muted">이의신청을 해결하면 그때 차감이 적용돼요.</div>
              <label className="label mt-2" htmlFor={`adjust-${session.id}`}>
                차감 금액 (최대 {formatWon(maxDeduct)})
              </label>
              <input
                id={`adjust-${session.id}`}
                type="number"
                min={0}
                max={maxDeduct}
                step={10}
                className="input num"
                value={deductAmount || ''}
                placeholder="0이면 전액 인정"
                onChange={(e) => setDeductAmount(Math.max(0, Math.min(maxDeduct, Number(e.target.value) || 0)))}
              />
              <label className="label mt-2" htmlFor={`adjust-memo-${session.id}`}>
                자녀에게 남길 말 (선택)
              </label>
              <input
                id={`adjust-memo-${session.id}`}
                className="input"
                placeholder="예: 오답노트 본 것 인정, 일부만 차감했어"
                maxLength={60}
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
              />
              <div className="mt-2 flex justify-end gap-2">
                <button type="button" className="btn-soft !text-xs" onClick={() => setMode('idle')}>
                  취소
                </button>
                <button
                  type="button"
                  className="btn-amber !text-xs"
                  onClick={() =>
                    run(
                      () => resolveDisputeAction(session.id, 'adjust', deductAmount, memo.trim(), new Date()),
                      deductAmount > 0
                        ? `${formatWon(deductAmount)} 차감하고 ${formatWon(maxDeduct - deductAmount)}을 확정했어요.`
                        : '이의신청을 해결하고 전액 확정했어요.',
                    )
                  }
                >
                  조정하고 확정
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

/** /parent/payouts — 송금 대기: 확인 필요 세션 + 송금 주기별 묶음 + 송금 완료 체크 */
export function ParentReviewPage() {
  const state = useAppState();
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  const balance = computeBalance(state.ledger);
  const buckets = getPayoutBuckets(state);
  const child = state.members.find((m) => m.role === 'child');

  const reviewSessions = [...state.sessions]
    .filter((s) => {
      if (s.dispute_status === 'open') return true;
      if (s.payout_request_id) return false;
      return pendingNetOf(state.ledger, s.id) > 0;
    })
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
      setSentNotice(`${formatWon(bucket.amount)} 송금 완료 체크됨 — 자녀 화면에 “부모님이 보냈어요”로 표시돼요.`);
      window.setTimeout(() => setSentNotice(null), 4000);
    } catch (err) {
      const message = err instanceof Error ? err.message : '송금 완료 처리에 실패했어요.';
      setSendError(message);
      throw err;
    }
  };

  return (
    <div className="space-y-4">
      {/* 요약 */}
      <section className="card card-pad">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-ink">송금 대기</h1>
            <p className="mt-0.5 text-xs text-muted">
              확인 필요 {reviewSessions.filter((s) => s.dispute_status !== 'open').length}건 · 이의신청{' '}
              {reviewSessions.filter((s) => s.dispute_status === 'open').length}건 · 송금 묶음 {buckets.length}개
            </p>
          </div>
          <Link to="/parent/rules" className="btn-ghost !px-3 !py-1.5 !text-[11px]">
            송금 주기 바꾸기
          </Link>
        </div>

        <div className="mt-3">
          <BalanceThreeTier variant="compact" confirmed={balance.confirmed} pending={balance.pending} onHold={balance.onHold} />
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-okay-soft/50 px-3 py-2.5">
          <div>
            <div className="text-[11px] font-semibold text-okay-dark">지금 송금할 금액 ({describePayoutCycle(state.rules)})</div>
            <div className="num text-xl font-extrabold text-ink">{formatWon(totalToSend)}</div>
          </div>
          <div className="text-right text-[11px] leading-relaxed text-subink">
            실제 송금은 부모님이 토스/은행 앱에서 직접 해요.
            <br />
            보낸 뒤 아래 <b>송금 완료 체크</b>만 눌러 주세요.
          </div>
        </div>

        {sentNotice && (
          <p className="mt-2 rounded-xl bg-okay-soft px-3 py-2 text-xs font-semibold text-okay-dark">{sentNotice}</p>
        )}
        {sendError && <p className="mt-2 rounded-xl bg-danger-soft px-3 py-2 text-xs font-semibold text-danger">{sendError}</p>}
      </section>

      {/* 확인 필요 세션 */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">확인 필요 세션 · 이의신청</h2>
          <span className="text-[11px] text-muted">자녀 화면과 같은 기록을 보고 결정해요</span>
        </div>
        {reviewSessions.length === 0 ? (
          <div className="card card-pad text-center text-xs text-muted">
            지금 확인할 세션이 없어요. 자녀가 결과 인증을 남기면 대부분 ‘신뢰도 양호’로 자동 확정돼요.
          </div>
        ) : (
          reviewSessions.map((s) => <ReviewCard key={s.id} session={s} />)
        )}
      </section>

      {/* 송금 묶음 */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">송금 묶음 ({state.rules.payout_cycle === 'daily' ? '매일' : '주 1회'})</h2>
          <span className="text-[11px] text-muted">확정 잔액만 송금 대상이에요</span>
        </div>
        {buckets.length === 0 ? (
          <div className="card card-pad text-center text-xs text-muted">
            지금 송금할 확정 금액이 없어요. 자녀가 공부를 마치면 여기에 묶음으로 모여요.
          </div>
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
        <p className="text-[11px] leading-relaxed text-muted">
          아이 이름: {child?.display_name ?? '자녀'} · 확인 대기·이의신청 보류 금액은 송금 묶음에 들어가지 않아요.
        </p>
      </section>

      {/* 최근 송금 완료 */}
      {sentHistory.length > 0 && (
        <section className="card card-pad">
          <h2 className="section-title">최근 송금 완료</h2>
          <ul className="mt-2 divide-y divide-line">
            {sentHistory.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 py-2.5">
                <div>
                  <div className="text-xs font-semibold text-ink">
                    {p.period_label} · 세션 {p.session_ids.length}개
                  </div>
                  <div className="text-[11px] text-muted">
                    {p.marked_sent_at ? formatKoreanDateTime(p.marked_sent_at) : '-'} · {p.transfer_ref ?? '직접 송금'} ·
                    manual_transfer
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
