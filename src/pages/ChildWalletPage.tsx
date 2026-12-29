import { getPayoutBuckets, useAppState } from '../data/mockStore';
import { AdSlot } from '../components/AdSlot';
import { BalanceThreeTier } from '../components/BalanceThreeTier';
import { RuleHistoryList } from '../components/RuleHistoryList';
import { computeBalance, describePayoutCycle } from '../lib/points';
import { formatKoreanDateTime, formatSignedWon, formatWon } from '../lib/format';
import type { LedgerBucket, LedgerEntryType } from '../types/v18';

const BUCKET_LABELS: Record<LedgerBucket, { label: string; cls: string }> = {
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

/** /child/wallet — 내 용돈 */
export function ChildWalletPage() {
  const state = useAppState();
  const balance = computeBalance(state.ledger);
  const buckets = getPayoutBuckets(state);
  const ledger = [...state.ledger].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const payouts = [...state.payoutRequests].sort((a, b) =>
    (b.marked_sent_at ?? b.created_at).localeCompare(a.marked_sent_at ?? a.created_at),
  );

  return (
    <div className="space-y-4">
      <section className="card card-pad">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-xl font-extrabold tracking-tight text-ink">내 용돈</h1>
          <span className="text-[11px] text-muted">{describePayoutCycle(state.rules)}</span>
        </div>
        <div className="mt-3">
          <BalanceThreeTier
            confirmed={balance.confirmed}
            pending={balance.pending}
            paidOut={balance.paidOut}
          />
        </div>
      </section>

      <section className="card card-pad">
        <h2 className="section-title">보낼 용돈</h2>
        {buckets.length === 0 ? (
          <p className="mt-2 text-xs text-muted">아직 보낼 용돈이 없어요</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {buckets.map((b) => (
              <li key={b.key} className="flex items-center justify-between gap-2 rounded-xl border border-line px-3 py-2.5">
                <div>
                  <div className="text-xs font-semibold text-ink">{b.period_label}</div>
                  <div className="text-[11px] text-muted">세션 {b.sessions.length}개</div>
                </div>
                <span className="num text-lg font-extrabold text-okay-dark">{formatWon(b.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card card-pad">
        <h2 className="section-title">받은 용돈</h2>
        {payouts.length === 0 ? (
          <p className="mt-2 text-xs text-muted">아직 받은 용돈이 없어요</p>
        ) : (
          <ul className="mt-1 divide-y divide-line">
            {payouts.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 py-2.5">
                <div>
                  <div className="text-xs font-semibold text-ink">{p.period_label}</div>
                  <div className="text-[11px] text-muted">
                    {p.marked_sent_at ? formatKoreanDateTime(p.marked_sent_at) : '대기'}
                    {p.transfer_ref ? ` · ${p.transfer_ref}` : ''}
                  </div>
                </div>
                <span className="num text-sm font-bold text-ink">{formatWon(p.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card card-pad">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">포인트 원장</h2>
          <span className="chip bg-slate-100 text-subink">수정 불가</span>
        </div>
        <ul className="mt-1 divide-y divide-line">
          {ledger.map((e) => {
            const meta = BUCKET_LABELS[e.bucket];
            return (
              <li key={e.id} className="flex items-start justify-between gap-2 py-2">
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
        </ul>
      </section>

      <section className="card card-pad">
        <h2 className="section-title">규칙 변경</h2>
        <div className="mt-2">
          <RuleHistoryList />
        </div>
      </section>

      <AdSlot placement="child-wallet" />
    </div>
  );
}
