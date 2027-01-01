import { useMemo, useState } from 'react';
import { getActiveChildMember, useAppState } from '../data/mockStore';
import { BalanceThreeTier } from '../components/BalanceThreeTier';
import { QuoteBanner } from '../components/QuoteBanner';
import { calcCapUsage, computeBalance } from '../lib/points';
import { capPercent, formatCapProgress } from '../lib/allowancePresets';
import { formatDuration, formatKoreanDateTime, formatSignedWon, formatWon } from '../lib/format';
import { getStudyPeriodSummary } from '../lib/insights';
import type { LedgerBucket, LedgerEntryType } from '../types/v18';

type BucketFilter = 'all' | LedgerBucket;

const BUCKET_FILTERS: { key: BucketFilter; label: string }[] = [
  { key: 'all', label: '전체' },
  { key: 'confirmed', label: '확정' },
  { key: 'pending', label: '확인 대기' },
  { key: 'paid_out', label: '송금 완료' },
];

const BUCKET_META: Record<LedgerBucket, { label: string; cls: string }> = {
  confirmed: { label: '확정', cls: 'bg-okay-soft text-okay-dark' },
  pending: { label: '확인 대기', cls: 'bg-info-soft text-blue-800' },
  paid_out: { label: '송금 완료', cls: 'bg-okay-soft text-okay-dark' },
};

const ENTRY_LABELS: Record<LedgerEntryType, string> = {
  auto_credit: '자동 적립',
  review_approve: '확정',
  deduction: '차감',
  payout: '송금',
  adjustment: '조정',
};

/** /parent/ledger — 용돈 내역 */
export function ParentLedgerPage() {
  const state = useAppState();
  const parentMember = state.members.find((m) => m.role === 'parent');
  const [filter, setFilter] = useState<BucketFilter>('all');

  const balance = computeBalance(state.ledger);
  const now = new Date();
  const usage = calcCapUsage(state.sessions, now);
  const activeChild = getActiveChildMember(state);
  const periodSummary = getStudyPeriodSummary(
    state.sessions.filter((s) => s.child_id === activeChild.id),
    now,
    activeChild.id,
  );
  const ledger = useMemo(() => {
    const sorted = [...state.ledger].sort((a, b) => b.created_at.localeCompare(a.created_at));
    return filter === 'all' ? sorted : sorted.filter((e) => e.bucket === filter);
  }, [state.ledger, filter]);

  const weekPct = capPercent(usage.weekUsed, state.rules.weekly_cap);
  const monthPct = capPercent(usage.monthUsed, state.rules.monthly_cap);

  const metrics = useMemo(() => {
    const ev = state.metricsEvents;
    const sessions = ev.filter((e) => e.event_type === 'session_completed');
    const needsReview = sessions.filter((e) => e.payload.confidence === 'needs_review').length;
    const payouts = ev.filter((e) => e.event_type === 'payout_marked_sent').length;
    const capReached = ev.filter((e) => e.event_type === 'cap_reached').length;
    return { sessions: sessions.length, needsReview, payouts, capReached };
  }, [state.metricsEvents]);

  const payouts = [...state.payoutRequests].sort((a, b) =>
    (b.marked_sent_at ?? b.created_at).localeCompare(a.marked_sent_at ?? a.created_at),
  );

  return (
    <div className="space-y-5">
      <section>
        <p className="text-[13px] font-bold text-mint-dark">용돈 기록</p>
        <div className="mt-1.5 flex items-center justify-between gap-3">
          <h1 className="hero-title text-[28px]">용돈 내역</h1>
          <span className="rounded-full bg-slate-50 px-3 py-1.5 text-[13px] font-semibold leading-none text-muted">
            수정 불가
          </span>
        </div>
      </section>

      {/* v2.0.25 — 주요 탭 공통 명언 배너 (정산서와 같은 부모용 풀) */}
      <QuoteBanner audience="parent" ownerId={parentMember?.id ?? 'parent'} testId="quote-banner-parent-ledger" />

      {/* v2.0.24 — 활성 자녀 기준 오늘 · 이번 주 공부 요약 (KST 월~일) */}
      <section className="grid grid-cols-2 gap-3" data-testid="ledger-study-period-summary">
        <div className="card rounded-[22px] px-4 py-4" data-testid="ledger-today-study-card">
          <p className="text-[13px] font-bold text-muted">오늘 공부</p>
          <p className="num mt-2 text-[28px] font-extrabold leading-none tracking-[-0.03em] text-ink" data-testid="ledger-today-study-time">
            {periodSummary.todaySeconds > 0 ? formatDuration(periodSummary.todaySeconds) : '0분'}
          </p>
          <p className="num mt-1.5 text-[16px] font-extrabold text-mint-dark" data-testid="ledger-today-study-amount">
            {formatWon(periodSummary.todayAmount)}
          </p>
        </div>
        <div className="card rounded-[22px] px-4 py-4" data-testid="ledger-week-study-card">
          <p className="text-[13px] font-bold text-muted">이번 주 공부</p>
          <p className="num mt-2 text-[28px] font-extrabold leading-none tracking-[-0.03em] text-ink" data-testid="ledger-week-study-time">
            {periodSummary.weekSeconds > 0 ? formatDuration(periodSummary.weekSeconds) : '0분'}
          </p>
          <p className="num mt-1.5 text-[16px] font-extrabold text-mint-dark" data-testid="ledger-week-study-amount">
            {formatWon(periodSummary.weekAmount)}
          </p>
        </div>
      </section>

      <section className="card card-pad">
        <BalanceThreeTier confirmed={balance.confirmed} pending={balance.pending} paidOut={balance.paidOut} />

        <div className="mt-5 space-y-4">
          <div>
            <div className="flex items-baseline justify-between text-[13px] font-semibold text-subink">
              <span>이번 주 한도</span>
              <span className="num">
                {formatCapProgress(usage.weekUsed, state.rules.weekly_cap)}
              </span>
            </div>
            <div className="meter-track mt-2 h-2 overflow-hidden rounded-full">
              <div className="meter-fill h-full rounded-full" style={{ width: `${weekPct}%` }} />
            </div>
          </div>
          <div>
            <div className="flex items-baseline justify-between text-[13px] font-semibold text-subink">
              <span>이번 달 한도</span>
              <span className="num">
                {formatCapProgress(usage.monthUsed, state.rules.monthly_cap)}
              </span>
            </div>
            <div className="meter-track mt-2 h-2 overflow-hidden rounded-full">
              <div className="meter-fill-alt h-full rounded-full" style={{ width: `${monthPct}%` }} />
            </div>
          </div>
        </div>
      </section>

      <section className="card card-pad">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="section-title">용돈 내역</h2>
        </div>
        <div className="no-scrollbar -mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1">
          {BUCKET_FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`min-h-[44px] shrink-0 rounded-full px-4 text-[14px] font-semibold transition ${
                filter === f.key ? 'bg-ink text-white' : 'bg-slate-50 text-subink hover:bg-slate-100'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <ul className="mt-2 divide-y divide-line">
          {ledger.map((e) => {
            const meta = BUCKET_META[e.bucket];
            return (
              <li key={e.id} className="flex items-start justify-between gap-3 py-3.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[15px] font-semibold text-ink">{ENTRY_LABELS[e.entry_type]}</span>
                    <span className={`chip px-2.5 py-1 text-[12px] ${meta.cls}`}>{meta.label}</span>
                  </div>
                  <div className="mt-1 text-[13px] font-medium text-muted">
                    {formatKoreanDateTime(e.created_at)}
                    {e.memo ? ` · ${e.memo}` : ''}
                  </div>
                </div>
                <span
                  className={`num shrink-0 text-[16px] font-bold ${
                    e.amount > 0 ? 'text-mint-dark' : e.amount < 0 ? 'text-danger' : 'text-muted'
                  }`}
                >
                  {formatSignedWon(e.amount)}
                </span>
              </li>
            );
          })}
          {ledger.length === 0 && (
            <li className="py-8 text-center text-[14px] font-medium text-muted">기록이 없어요.</li>
          )}
        </ul>
      </section>

      <section className="card card-pad">
        <h2 className="section-title">송금 이력</h2>
        <ul className="mt-2 divide-y divide-line">
          {payouts.map((p) => (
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
          {payouts.length === 0 && (
            <li className="py-8 text-center text-[14px] font-medium text-muted">송금 이력이 없어요.</li>
          )}
        </ul>
      </section>

      <section className="card card-pad">
        <h2 className="section-title">기록 지표</h2>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl bg-slate-50 px-4 py-4">
            <div className="text-[13px] font-semibold text-muted">완료 세션</div>
            <div className="num mt-1.5 text-[26px] font-extrabold leading-none tracking-[-0.02em] text-ink">
              {metrics.sessions}
            </div>
          </div>
          <div className="rounded-2xl bg-slate-50 px-4 py-4">
            <div className="text-[13px] font-semibold text-muted">확인 필요</div>
            <div className="num mt-1.5 text-[26px] font-extrabold leading-none tracking-[-0.02em] text-ink">
              {metrics.needsReview}
            </div>
          </div>
          <div className="rounded-2xl bg-slate-50 px-4 py-4">
            <div className="text-[13px] font-semibold text-muted">상한 도달</div>
            <div className="num mt-1.5 text-[26px] font-extrabold leading-none tracking-[-0.02em] text-ink">
              {metrics.capReached}
            </div>
          </div>
          <div className="rounded-2xl bg-slate-50 px-4 py-4">
            <div className="text-[13px] font-semibold text-muted">송금 체크</div>
            <div className="num mt-1.5 text-[26px] font-extrabold leading-none tracking-[-0.02em] text-ink">
              {metrics.payouts}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
