import { useMemo, useState } from 'react';
import { useAppState } from '../data/mockStore';
import { BalanceThreeTier } from '../components/BalanceThreeTier';
import { calcCapUsage, computeBalance } from '../lib/points';
import { formatKoreanDateTime, formatSignedWon, formatWon } from '../lib/format';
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

/** /parent/ledger — 정산 원장 */
export function ParentLedgerPage() {
  const state = useAppState();
  const [filter, setFilter] = useState<BucketFilter>('all');

  const balance = computeBalance(state.ledger);
  const usage = calcCapUsage(state.sessions, new Date());
  const ledger = useMemo(() => {
    const sorted = [...state.ledger].sort((a, b) => b.created_at.localeCompare(a.created_at));
    return filter === 'all' ? sorted : sorted.filter((e) => e.bucket === filter);
  }, [state.ledger, filter]);

  const weekPct = state.rules.weekly_cap > 0 ? Math.min(100, Math.round((usage.weekUsed / state.rules.weekly_cap) * 100)) : 100;
  const monthPct =
    state.rules.monthly_cap > 0 ? Math.min(100, Math.round((usage.monthUsed / state.rules.monthly_cap) * 100)) : 100;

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
    <div className="space-y-4">
      <section className="card card-pad">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-xl font-extrabold tracking-tight text-ink">정산 원장</h1>
          <span className="chip bg-slate-100 text-subink">수정 불가</span>
        </div>

        <div className="mt-3">
          <BalanceThreeTier
            confirmed={balance.confirmed}
            pending={balance.pending}
            paidOut={balance.paidOut}
          />
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <div>
            <div className="flex items-baseline justify-between text-[11px] font-semibold text-subink">
              <span>이번 주</span>
              <span className="num">
                {formatWon(usage.weekUsed)} / {formatWon(state.rules.weekly_cap)}
              </span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-okay" style={{ width: `${weekPct}%` }} />
            </div>
          </div>
          <div>
            <div className="flex items-baseline justify-between text-[11px] font-semibold text-subink">
              <span>이번 달</span>
              <span className="num">
                {formatWon(usage.monthUsed)} / {formatWon(state.rules.monthly_cap)}
              </span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-info" style={{ width: `${monthPct}%` }} />
            </div>
          </div>
        </div>
      </section>

      <section className="card card-pad">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="section-title">포인트 원장</h2>
          <div className="flex flex-wrap gap-1.5">
            {BUCKET_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setFilter(f.key)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  filter === f.key ? 'bg-ink text-white' : 'bg-slate-100 text-subink hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <ul className="mt-1 divide-y divide-line">
          {ledger.map((e) => {
            const meta = BUCKET_META[e.bucket];
            return (
              <li key={e.id} className="flex items-start justify-between gap-3 py-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-ink">{ENTRY_LABELS[e.entry_type]}</span>
                    <span className={`chip !px-2 !py-0.5 !text-[10px] ${meta.cls}`}>{meta.label}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-muted">
                    {formatKoreanDateTime(e.created_at)}
                    {e.memo ? ` · ${e.memo}` : ''}
                  </div>
                </div>
                <span
                  className={`num shrink-0 text-sm font-bold ${
                    e.amount > 0 ? 'text-okay-dark' : e.amount < 0 ? 'text-danger' : 'text-muted'
                  }`}
                >
                  {formatSignedWon(e.amount)}
                </span>
              </li>
            );
          })}
          {ledger.length === 0 && <li className="py-3 text-center text-xs text-muted">기록이 없어요</li>}
        </ul>
      </section>

      <section className="card card-pad">
        <h2 className="section-title">송금 이력</h2>
        <ul className="mt-1 divide-y divide-line">
          {payouts.map((p) => (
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
          {payouts.length === 0 && <li className="py-3 text-center text-xs text-muted">송금 이력이 없어요</li>}
        </ul>
      </section>

      <section className="card card-pad">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">지표</h2>
          <span className="num chip bg-slate-100 text-subink">{state.metricsEvents.length}</span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-xl bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] text-muted">완료 세션</div>
            <div className="num text-xl font-extrabold text-ink">{metrics.sessions}</div>
          </div>
          <div className="rounded-xl bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] text-muted">확인 필요</div>
            <div className="num text-xl font-extrabold text-ink">{metrics.needsReview}</div>
          </div>
          <div className="rounded-xl bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] text-muted">상한 도달</div>
            <div className="num text-xl font-extrabold text-ink">{metrics.capReached}</div>
          </div>
          <div className="rounded-xl bg-slate-50 px-3 py-2.5">
            <div className="text-[11px] text-muted">송금 체크</div>
            <div className="num text-xl font-extrabold text-ink">{metrics.payouts}</div>
          </div>
        </div>
      </section>
    </div>
  );
}
