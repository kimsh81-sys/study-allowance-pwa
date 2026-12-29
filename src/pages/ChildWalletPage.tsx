import { getPayoutBuckets, useAppState } from '../data/mockStore';
import { BalanceThreeTier } from '../components/BalanceThreeTier';
import { RuleHistoryList } from '../components/RuleHistoryList';
import { computeBalance, describePayoutCycle } from '../lib/points';
import {
  formatKoreanDateTime,
  formatSignedWon,
  formatWon,
} from '../lib/format';
import type { LedgerBucket, LedgerEntryType } from '../types/v18';

const BUCKET_LABELS: Record<LedgerBucket, { label: string; cls: string }> = {
  confirmed: { label: '확정', cls: 'bg-okay-soft text-okay-dark' },
  pending: { label: '확인 대기', cls: 'bg-info-soft text-blue-800' },
  on_hold: { label: '이의신청 보류', cls: 'bg-warn-soft text-warn-dark' },
  paid_out: { label: '송금 완료', cls: 'bg-okay-soft text-okay-dark' },
};

const ENTRY_LABELS: Record<LedgerEntryType, string> = {
  auto_credit: '자동 적립',
  review_approve: '부모님 확인 후 확정',
  dispute_hold: '이의신청 보류 이동',
  dispute_release: '이의신청 해결 확정',
  deduction: '차감',
  payout: '송금 완료 처리',
  adjustment: '조정',
};

/** /child/wallet — 내 용돈: 3단계 잔액, 송금 완료 현황, append-only 원장, 규칙 변경 이력 */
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
        <h1 className="text-lg font-extrabold tracking-tight text-ink">내 용돈</h1>
        <p className="mt-0.5 text-xs text-muted">
          {describePayoutCycle(state.rules)} · 용돈은 부모님이 직접 토스/은행으로 보내요. 이 앱은 돈을 보관하지 않아요.
        </p>
        <div className="mt-3">
          <BalanceThreeTier
            confirmed={balance.confirmed}
            pending={balance.pending}
            onHold={balance.onHold}
            paidOut={balance.paidOut}
          />
        </div>
        <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-subink">
          📌 기본 무료예요. 향후 별도 ‘정산·기록 서비스 이용료’가 생기더라도 <b>용돈 송금액에서 차감하지 않아요.</b>
        </p>
      </section>

      {/* 아직 송금 전인 묶음 */}
      <section className="card card-pad">
        <h2 className="section-title">아직 송금 전인 용돈</h2>
        {buckets.length === 0 ? (
          <p className="mt-1 text-xs text-muted">확정됐지만 아직 송금 전인 금액이 없어요.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {buckets.map((b) => (
              <li key={b.key} className="flex items-center justify-between gap-2 rounded-xl border border-line px-3 py-2.5">
                <div>
                  <div className="text-xs font-semibold text-ink">{b.period_label}</div>
                  <div className="text-[11px] text-muted">세션 {b.sessions.length}개 · 부모님이 송금하면 여기서 사라져요</div>
                </div>
                <span className="num text-base font-extrabold text-okay-dark">{formatWon(b.amount)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-[11px] text-muted">
          송금 주기: <b className="text-subink">{describePayoutCycle(state.rules)}</b> · 주 1회(weekly)가 기본이고 매일(daily)도
          고를 수 있어요.
        </p>
      </section>

      {/* 송금 완료 내역 */}
      <section className="card card-pad">
        <h2 className="section-title">부모님이 보낸 용돈</h2>
        {payouts.length === 0 ? (
          <p className="mt-1 text-xs text-muted">아직 송금 완료된 내역이 없어요.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {payouts.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 py-2.5">
                <div>
                  <div className="text-xs font-semibold text-ink">
                    {p.period_label} · 세션 {p.session_ids.length}개
                  </div>
                  <div className="text-[11px] text-muted">
                    {p.status === 'marked_sent' ? '부모님이 보냈어요 ✓' : p.status === 'pending' ? '송금 대기' : '취소됨'}
                    {p.marked_sent_at ? ` · ${formatKoreanDateTime(p.marked_sent_at)}` : ''}
                    {p.transfer_ref ? ` · ${p.transfer_ref}` : ''}
                  </div>
                </div>
                <span className="num text-sm font-bold text-ink">{formatWon(p.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* append-only 원장 */}
      <section className="card card-pad">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">포인트 원장</h2>
          <span className="chip bg-slate-100 text-subink">append-only · 수정·삭제 불가</span>
        </div>
        <p className="mt-0.5 text-[11px] text-muted">부모님의 ‘정산 원장’ 탭과 완전히 같은 내역이에요.</p>
        <ul className="mt-2 divide-y divide-line">
          {ledger.map((e) => {
            const meta = BUCKET_LABELS[e.bucket];
            return (
              <li key={e.id} className="flex items-start justify-between gap-2 py-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-ink">{ENTRY_LABELS[e.entry_type]}</span>
                    <span className={`chip !px-2 !py-0.5 !text-[10px] ${meta.cls}`}>{meta.label}</span>
                    {e.auto_credited && (
                      <span className="chip !px-2 !py-0.5 !text-[10px] bg-okay-soft text-okay-dark">자동 적립</span>
                    )}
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

      {/* 규칙 변경 이력 (양쪽 노출) */}
      <section className="card card-pad">
        <h2 className="section-title">규칙 변경 이력</h2>
        <p className="mt-0.5 text-[11px] text-muted">
          단가·주/월 상한·송금 주기가 바뀌면 부모님과 내 화면에 똑같이 남아요.
        </p>
        <div className="mt-2">
          <RuleHistoryList />
        </div>
      </section>
    </div>
  );
}
