import { useState } from 'react';
import {
  approvePendingBatchAction,
  approveSessionAction,
  deductSessionAction,
  getActiveChildMember,
  getPayoutBuckets,
  markPayoutSentAction,
  useAppState,
} from '../data/mockStore';
import { isPendingMember } from '../lib/family';
import { ConfidenceBadge } from '../components/ConfidenceBadge';
import { GongbuyongMascot, DinoSilhouette } from '../components/GongbuyongMascot';
import { ParentPromisesPanel } from '../components/ParentPromisesPanel';
import { QuoteBanner } from '../components/QuoteBanner';
import { TransferHelperCard } from '../components/TransferHelperCard';
import { computeBalance, getTimerPreset } from '../lib/points';
import { formatFocusMetrics } from '../lib/focusPose';
import { formatDuration, formatKoreanDateTime, formatNumber, formatWon } from '../lib/format';
import { formatWeekOfMonth, getSettlementSummary, getStudyPeriodSummary } from '../lib/insights';
import { PRIVACY_COPY } from '../lib/privacyCopy';
import type { PayoutBucket, StudySession } from '../types/v18';

function pendingNetOf(ledger: { session_id: string | null; bucket: string; amount: number }[], sessionId: string): number {
  return ledger
    .filter((e) => e.session_id === sessionId && e.bucket === 'pending')
    .reduce((sum, e) => sum + e.amount, 0);
}

function CheckCircle() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      <circle cx="12" cy="12" r="9" />
      <path d="m8.2 12.4 2.5 2.5 5-5.2" />
    </svg>
  );
}

/** 확인 필요 세션 1건 — 승인 / 차감 (v2.0.24: 일괄 승인용 체크박스 포함) */
function ReviewCard({
  session,
  selected = false,
  onToggleSelected,
}: {
  session: StudySession;
  selected?: boolean;
  onToggleSelected?: () => void;
}) {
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
      <label className="mb-2 flex min-h-[32px] cursor-pointer items-center gap-2 text-[13px] font-bold text-muted">
        <input
          type="checkbox"
          checked={selected}
          onChange={onToggleSelected}
          data-testid={`review-select-${session.id}`}
          className="h-5 w-5 accent-mint"
        />
        선택
      </label>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[14px] font-medium text-muted">
            {formatKoreanDateTime(session.ended_at)} · {formatDuration(session.active_seconds)} · {preset.label}
            {session.lecture_mode ? ' · PC 인강' : ''}
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <ConfidenceBadge level={session.confidence_level} reason={session.confidence_reason} size="sm" />
            <span className="chip bg-warn-soft px-2.5 py-1 text-[12px] text-warn-dark">확인 대기</span>
          </div>
        </div>
        <div className="num shrink-0 text-right text-[22px] font-extrabold leading-none tracking-[-0.02em] text-ink">
          {formatWon(session.credited_amount)}
        </div>
      </div>

      <div className="mt-4 rounded-2xl bg-slate-50 px-4 py-3 text-[14px] font-medium">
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

      {done && <p className="mt-3 rounded-2xl bg-okay-soft px-4 py-3 text-[14px] font-semibold text-okay-dark">{done}</p>}
      {error && <p className="mt-3 rounded-2xl bg-danger-soft px-4 py-3 text-[14px] font-semibold text-danger">{error}</p>}

      {!done && pendingNet > 0 && (
        <div className="mt-4">
          {mode !== 'deduct' ? (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                className="btn-primary !min-h-[52px]"
                onClick={() => run(() => approveSessionAction(session.id), '승인했어요')}
                data-testid="approve-session"
              >
                승인
              </button>
              <button
                type="button"
                className="btn-ghost !min-h-[52px]"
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
            <div className="rounded-2xl bg-slate-50 p-4">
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
              <label className="label mt-3" htmlFor={`deduct-memo-${session.id}`}>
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
              <div className="mt-3 grid grid-cols-2 gap-3">
                <button type="button" className="btn-soft !min-h-[48px]" onClick={() => setMode('idle')}>
                  취소
                </button>
                <button
                  type="button"
                  className="btn-amber !min-h-[48px]"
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

/** /parent/payouts — 이번 주 정산서 (부모 기본 화면) */
export function ParentReviewPage() {
  const state = useAppState();
  const [sentNotice, setSentNotice] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  // v2.0.21 — 자녀가 2명 이상이면 정산서를 자녀별(childId)로 나눠서 본다
  const [pickedChildId, setPickedChildId] = useState<string | null>(null);
  // v2.0.24 — 전체 선택 · 전체/선택 승인
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);
  const [bulkError, setBulkError] = useState<string | null>(null);

  const now = new Date();
  const joinedChildren = state.members.filter((m) => m.role === 'child' && !isPendingMember(m));
  const parentMember = state.members.find((m) => m.role === 'parent');
  const childId = joinedChildren.some((c) => c.id === pickedChildId)
    ? (pickedChildId as string)
    : joinedChildren[0]?.id ?? getActiveChildMember(state).id;
  const child = joinedChildren.find((c) => c.id === childId) ?? getActiveChildMember(state);
  const childSessions = state.sessions.filter((s) => s.child_id === child.id);
  const childLedger = state.ledger.filter((e) => e.child_id === child.id);
  const balance = computeBalance(childLedger);
  const buckets = getPayoutBuckets(state, child.id);
  const settlement = getSettlementSummary(childSessions, childLedger, state.proofs);
  const weekLabel = formatWeekOfMonth(now);

  const reviewSessions = [...childSessions]
    .filter((s) => !s.payout_request_id && pendingNetOf(childLedger, s.id) > 0)
    .sort((a, b) => b.ended_at.localeCompare(a.ended_at));
  const pendingChangeRequests = state.promiseChangeRequests.filter(
    (r) => r.child_id === child.id && r.status === 'pending',
  );
  const pendingChoreProofs = state.choreProofs.filter(
    (p) => p.child_id === child.id && p.status === 'pending' && p.photo_data_url,
  );
  const bulkKeys = [
    ...reviewSessions.map((s) => `session:${s.id}`),
    ...pendingChangeRequests.map((r) => `change:${r.id}`),
    ...pendingChoreProofs.map((p) => `chore:${p.id}`),
  ];
  const selectedBulkKeys = bulkKeys.filter((k) => selectedKeys.has(k));
  const allBulkSelected = bulkKeys.length > 0 && selectedBulkKeys.length === bulkKeys.length;
  const periodSummary = getStudyPeriodSummary(childSessions, now, child.id);

  const toggleBulkKey = (key: string) => {
    setBulkNotice(null);
    setBulkError(null);
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleAllBulk = () => {
    setBulkNotice(null);
    setBulkError(null);
    setSelectedKeys(allBulkSelected ? new Set() : new Set(bulkKeys));
  };

  const handleBulkApprove = () => {
    const targetKeys = selectedBulkKeys.length > 0 ? selectedBulkKeys : bulkKeys;
    if (targetKeys.length === 0) return;
    try {
      const res = approvePendingBatchAction(
        {
          sessionIds: targetKeys.filter((k) => k.startsWith('session:')).map((k) => k.slice('session:'.length)),
          promiseChangeRequestIds: targetKeys
            .filter((k) => k.startsWith('change:'))
            .map((k) => k.slice('change:'.length)),
          choreProofIds: targetKeys.filter((k) => k.startsWith('chore:')).map((k) => k.slice('chore:'.length)),
        },
        new Date(),
      );
      setSelectedKeys(new Set());
      setBulkError(null);
      setBulkNotice(`${res.approvedCount}건 승인했어요`);
    } catch (err) {
      setBulkNotice(null);
      setBulkError(err instanceof Error ? err.message : '승인하지 못했어요.');
    }
  };

  const totalToSend = buckets.reduce((sum, b) => sum + b.amount, 0);
  const sentHistory = state.payoutRequests
    .filter((p) => p.status === 'marked_sent' && p.child_id === child.id)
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

  /** CTA — 확인 필요 세션이 있으면 승인 섹션으로, 없으면 송금 묶음으로 안내 */
  const handleApproveSend = () => {
    const targetId = reviewSessions.length > 0 ? 'parent-review' : 'parent-payout';
    document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-5">
      {/* 정산서 헤더 */}
      <section>
        <div className="flex items-start justify-between gap-3">
          <h1 className="hero-title text-[30px]">이번 주 정산서</h1>
          <div className="flex shrink-0 items-center gap-2 pt-0.5">
            <span className="text-[14px] font-semibold text-muted">{weekLabel}</span>
            <span className="flex items-center gap-1.5">
              <DinoSilhouette className="h-6 w-6 text-mint" />
              <span className="text-[14px] font-extrabold tracking-[-0.02em] text-ink">공부용</span>
            </span>
          </div>
        </div>

        <div className="mt-2 flex items-end justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold text-muted">{child?.display_name ?? '자녀'} · 승인 대기 금액</p>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span
                className="num text-[54px] font-extrabold leading-none tracking-[-0.045em] text-ink"
                data-testid="settlement-total"
              >
                {formatNumber(settlement.totalAmount)}
              </span>
              <span className="text-[27px] font-extrabold tracking-[-0.02em] text-ink">원</span>
            </div>
          </div>
          {/* 승인 대기 금액 우측 — ~78px 체크리스트(장부) 든 전신 아기 공룡 */}
          <GongbuyongMascot
            variant="goal"
            className="-mr-0.5 h-[78px] w-[78px] shrink-0"
            testId="settlement-dino"
            labelled
          />
        </div>
        {joinedChildren.length >= 2 && (
          <div className="mt-5 flex flex-wrap gap-2" data-testid="parent-child-filter" role="tablist" aria-label="자녀 선택">
            {joinedChildren.map((c) => {
              const selected = c.id === child.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setPickedChildId(c.id)}
                  className={`min-h-[44px] rounded-full px-5 text-[15px] font-extrabold transition ${
                    selected ? 'pill-active' : 'bg-slate-50 text-subink hover:bg-slate-100'
                  }`}
                  data-testid={`parent-child-chip-${c.id}`}
                >
                  {c.display_name}
                </button>
              );
            })}
          </div>
        )}
        <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] font-semibold text-subink">
          <span>
            총 순공{' '}
            <span className="num font-bold text-ink">
              {settlement.totalSeconds > 0 ? formatDuration(settlement.totalSeconds) : '0분'}
            </span>
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-500">
            ·
          </span>
          <span>
            인증 세션 <span className="num font-bold text-ink">{settlement.sessionCount}회</span>
          </span>
          {settlement.pendingCount > 0 && (
            <>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-500">
                ·
              </span>
              <span className="inline-flex items-center gap-1.5 text-warn-dark" data-testid="settlement-pending">
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-warn" />
                확인 대기 <span className="num">{settlement.pendingCount}건</span>
              </span>
            </>
          )}
        </p>
      </section>

      {/* v2.0.24 — 활성 자녀 기준 오늘 · 이번 주 공부 요약 (KST 월~일) */}
      <section className="grid grid-cols-2 gap-3" data-testid="study-period-summary">
        <div className="card rounded-[22px] px-4 py-4" data-testid="today-study-card">
          <p className="text-[13px] font-bold text-muted">오늘 공부</p>
          <p className="num mt-2 text-[28px] font-extrabold leading-none tracking-[-0.03em] text-ink" data-testid="today-study-time">
            {periodSummary.todaySeconds > 0 ? formatDuration(periodSummary.todaySeconds) : '0분'}
          </p>
          <p className="num mt-1.5 text-[16px] font-extrabold text-mint-dark" data-testid="today-study-amount">
            {formatWon(periodSummary.todayAmount)}
          </p>
        </div>
        <div className="card rounded-[22px] px-4 py-4" data-testid="week-study-card">
          <p className="text-[13px] font-bold text-muted">이번 주 공부</p>
          <p className="num mt-2 text-[28px] font-extrabold leading-none tracking-[-0.03em] text-ink" data-testid="week-study-time">
            {periodSummary.weekSeconds > 0 ? formatDuration(periodSummary.weekSeconds) : '0분'}
          </p>
          <p className="num mt-1.5 text-[16px] font-extrabold text-mint-dark" data-testid="week-study-amount">
            {formatWon(periodSummary.weekAmount)}
          </p>
        </div>
      </section>

      {/* v2.0.22 — 부모용 핫 한 줄 글귀 (진입·자녀 전환 시 로테이션, ❤️ 좋아요) */}
      <QuoteBanner
        audience="parent"
        ownerId={parentMember?.id ?? 'parent'}
        rotateKey={child.id}
        testId="quote-banner-parent"
      />

      {/* v2.0.22 — 자녀의 사전 약속 변경 제안·기타 사진 인증 (1탭 승인/거절) */}
      <ParentPromisesPanel
        childId={child.id}
        selectedIds={selectedKeys}
        onToggleSelected={toggleBulkKey}
      />

      {/* 과목별 내역 카드 */}
      <section className="card rounded-[28px] px-6 py-5" data-testid="settlement-breakdown">
        {settlement.bySubject.length === 0 ? (
          <p className="py-6 text-center text-[14px] font-medium text-muted">정산할 기록이 없어요.</p>
        ) : (
          <ul className="divide-y divide-line">
            {settlement.bySubject.map((row) => (
              <li key={row.subject} className="flex items-center justify-between gap-3 py-4">
                <span className="w-14 text-[16px] font-extrabold tracking-[-0.01em] text-ink">{row.subject}</span>
                <span className="num flex-1 text-center text-[14px] font-semibold text-muted">
                  {formatDuration(row.seconds)}
                </span>
                <span className="num text-[18px] font-extrabold tracking-[-0.02em] text-ink">
                  {formatWon(row.amount)}
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center gap-2 border-t border-line pt-4 text-[13px] font-semibold text-subink">
          <CheckCircle />
          <span>
            평균 집중률 <span className="num">{settlement.avgFocusPct}%</span> ·{' '}
            <span className={settlement.signalCount > 0 ? 'text-warn-dark' : undefined}>
              {settlement.signalCount === 0 ? '이상 신호 없음' : `이상 신호 ${settlement.signalCount}건`}
            </span>
          </span>
        </div>
      </section>

      <p className="px-1 text-center text-[12px] font-medium leading-relaxed text-muted">
        수동 송금 기록 · 승인 후 토스/계좌로 직접 보내기
      </p>

      <button
        type="button"
        onClick={handleApproveSend}
        data-testid="approve-send-cta"
        className="cta-emerald relative flex min-h-[60px] w-full items-center justify-center rounded-[20px] px-6 text-[17px] font-extrabold tracking-[-0.01em] shadow-mint transition active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
      >
        승인하고 보내기
        <span
          aria-hidden="true"
          className="absolute right-3.5 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-[18px] font-bold leading-none"
        >
          →
        </span>
      </button>

      {sentNotice && (
        <p className="rounded-2xl bg-okay-soft px-4 py-3 text-[14px] font-semibold text-okay-dark">{sentNotice}</p>
      )}
      {sendError && <p className="rounded-2xl bg-danger-soft px-4 py-3 text-[14px] font-semibold text-danger">{sendError}</p>}

      {/* 확인 필요 */}
      <section id="parent-review" className="scroll-mt-20 space-y-4 pt-2">
        <div className="flex items-center justify-between gap-2 px-1">
          <h2 className="section-title">확인 필요</h2>
          <span className="num text-[14px] font-semibold text-muted">{reviewSessions.length}건</span>
        </div>
        <p className="px-1 text-[14px] font-medium leading-relaxed text-muted" data-testid="parent-pending-note">
          {PRIVACY_COPY.parentPendingNote}
        </p>
        {bulkKeys.length > 0 && (
          <div className="card card-pad space-y-3" data-testid="review-bulk-bar">
            <div className="flex items-center justify-between gap-2">
              <label className="flex min-h-[40px] cursor-pointer items-center gap-2 text-[14px] font-extrabold text-ink">
                <input
                  type="checkbox"
                  checked={allBulkSelected}
                  onChange={toggleAllBulk}
                  data-testid="review-select-all"
                  className="h-5 w-5 accent-mint"
                />
                전체 선택
              </label>
              <span className="num text-[13px] font-semibold text-muted">승인 대기 {bulkKeys.length}건</span>
            </div>
            <button
              type="button"
              onClick={handleBulkApprove}
              data-testid="review-bulk-approve"
              className="btn-primary !min-h-[52px] w-full"
            >
              {selectedBulkKeys.length > 0
                ? `선택 승인 (${selectedBulkKeys.length}건)`
                : `전체 승인 (${bulkKeys.length}건)`}
            </button>
          </div>
        )}
        {bulkNotice && (
          <p
            role="status"
            data-testid="review-bulk-toast"
            className="rounded-2xl bg-okay-soft px-4 py-3 text-[14px] font-semibold text-okay-dark"
          >
            {bulkNotice}
          </p>
        )}
        {bulkError && (
          <p
            role="alert"
            data-testid="review-bulk-error"
            className="rounded-2xl bg-danger-soft px-4 py-3 text-[14px] font-semibold text-danger"
          >
            {bulkError}
          </p>
        )}
        {reviewSessions.length === 0 ? (
          <div className="card card-pad py-10 text-center text-[14px] font-medium text-muted">확인할 세션이 없어요.</div>
        ) : (
          reviewSessions.map((s) => (
            <ReviewCard
              key={s.id}
              session={s}
              selected={selectedKeys.has(`session:${s.id}`)}
              onToggleSelected={() => toggleBulkKey(`session:${s.id}`)}
            />
          ))
        )}
      </section>

      {/* 송금 묶음 */}
      <section id="parent-payout" className="scroll-mt-20 space-y-4 pt-2">
        <div className="flex items-center justify-between gap-2 px-1">
          <h2 className="section-title">송금 묶음</h2>
          <span className="num text-[14px] font-semibold text-muted">보낼 금액 {formatWon(totalToSend)}</span>
        </div>
        {buckets.length === 0 ? (
          <div className="card card-pad py-10 text-center text-[14px] font-medium text-muted">보낼 금액이 없어요.</div>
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
        <p className="px-1 text-[13px] font-medium text-muted">확정 용돈 {formatWon(balance.confirmed)} · 확인 대기 {formatWon(balance.pending)}</p>
      </section>

      {sentHistory.length > 0 && (
        <section className="card card-pad">
          <h2 className="section-title">최근 송금</h2>
          <ul className="mt-2 divide-y divide-line">
            {sentHistory.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-4">
                <div>
                  <div className="text-[15px] font-semibold text-ink">{p.period_label}</div>
                  <div className="mt-1 text-[13px] font-medium text-muted">
                    {p.marked_sent_at ? formatKoreanDateTime(p.marked_sent_at) : '-'}
                    {p.transfer_ref ? ` · ${p.transfer_ref}` : ''}
                  </div>
                </div>
                <span className="num text-[17px] font-bold text-ink">{formatWon(p.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
