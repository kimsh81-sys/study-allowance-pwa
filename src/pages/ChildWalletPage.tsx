import { getActiveChildMember, getPayoutBuckets, useAppState } from '../data/mockStore';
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
  // v2.0.21 — 자녀별(childId) 용돈·원장 분리
  const activeChild = getActiveChildMember(state);
  const myLedger = state.ledger.filter((e) => e.child_id === activeChild.id);
  const balance = computeBalance(myLedger);
  const buckets = getPayoutBuckets(state, activeChild.id);
  const ledger = [...myLedger].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const payouts = state.payoutRequests
    .filter((p) => p.child_id === activeChild.id)
    .sort((a, b) => (b.marked_sent_at ?? b.created_at).localeCompare(a.marked_sent_at ?? a.created_at));

  return (
    <div className="space-y-5">
      <section>
        <h1 className="hero-title text-[28px]">내 용돈</h1>
        <p className="mt-2 text-[15px] font-medium text-muted">{describePayoutCycle(state.rules)} · 쌓인 만큼 받아요.</p>
      </section>

      <section className="card card-pad">
        <BalanceThreeTier confirmed={balance.confirmed} pending={balance.pending} paidOut={balance.paidOut} />
      </section>

      <section className="card card-pad">
        <h2 className="section-title">보낼 용돈</h2>
        {buckets.length === 0 ? (
          <p className="mt-4 text-[14px] font-medium text-muted">아직 보낼 용돈이 없어요.</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {buckets.map((b) => (
              <li key={b.key} className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-4">
                <div>
                  <div className="text-[15px] font-bold text-ink">{b.period_label}</div>
                  <div className="mt-0.5 text-[13px] font-medium text-muted">세션 {b.sessions.length}개</div>
                </div>
                <span className="num text-[22px] font-extrabold tracking-[-0.02em] text-mint-dark">
                  {formatWon(b.amount)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card card-pad">
        <h2 className="section-title">받은 용돈</h2>
        {payouts.length === 0 ? (
          <p className="mt-4 text-[14px] font-medium text-muted">아직 받은 용돈이 없어요.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {payouts.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-4">
                <div>
                  <div className="text-[15px] font-semibold text-ink">{p.period_label}</div>
                  <div className="mt-1 text-[13px] font-medium text-muted">
                    {p.marked_sent_at ? formatKoreanDateTime(p.marked_sent_at) : '대기'}
                    {p.transfer_ref ? ` · ${p.transfer_ref}` : ''}
                  </div>
                </div>
                <span className="num text-[17px] font-bold text-ink">{formatWon(p.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card card-pad">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">포인트 원장</h2>
          <span className="text-[13px] font-semibold text-muted">수정 불가</span>
        </div>
        <ul className="mt-2 divide-y divide-line">
          {ledger.map((e) => {
            const meta = BUCKET_LABELS[e.bucket];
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
