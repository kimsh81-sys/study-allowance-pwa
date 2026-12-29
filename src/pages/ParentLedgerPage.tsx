import { useMemo, useState } from 'react';
import { useAppState } from '../data/mockStore';
import { BalanceThreeTier } from '../components/BalanceThreeTier';
import { calcCapUsage, computeBalance } from '../lib/points';
import {
  formatKoreanDateTime,
  formatSignedWon,
  formatWon,
} from '../lib/format';
import type { LedgerBucket, LedgerEntryType } from '../types/v18';

type BucketFilter = 'all' | LedgerBucket;

const BUCKET_FILTERS: { key: BucketFilter; label: string }[] = [
  { key: 'all', label: '전체' },
  { key: 'confirmed', label: '확정' },
  { key: 'pending', label: '확인 대기' },
  { key: 'on_hold', label: '이의신청 보류' },
  { key: 'paid_out', label: '송금 완료' },
];

const BUCKET_META: Record<LedgerBucket, { label: string; cls: string }> = {
  confirmed: { label: '확정', cls: 'bg-okay-soft text-okay-dark' },
  pending: { label: '확인 대기', cls: 'bg-info-soft text-blue-800' },
  on_hold: { label: '이의신청 보류', cls: 'bg-warn-soft text-warn-dark' },
  paid_out: { label: '송금 완료', cls: 'bg-okay-soft text-okay-dark' },
};

const ENTRY_LABELS: Record<LedgerEntryType, string> = {
  auto_credit: '자동 적립',
  review_approve: '확인 후 확정',
  dispute_hold: '이의신청 보류 이동',
  dispute_release: '이의신청 해결 확정',
  deduction: '차감',
  payout: '송금 완료 처리',
  adjustment: '조정',
};

/** /parent/ledger — 정산 원장 (append-only) + 상한 사용량 + Phase 1 지표 계측 현황 */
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

  // 로컬 이벤트 기준 계측 미리보기 (실제 집계는 phase1_weekly_metrics 뷰)
  const metrics = useMemo(() => {
    const ev = state.metricsEvents;
    const sessions = ev.filter((e) => e.event_type === 'session_completed');
    const needsReview = sessions.filter((e) => e.payload.confidence === 'needs_review').length;
    const disputes = ev.filter((e) => e.event_type === 'dispute_opened').length;
    const payouts = ev.filter((e) => e.event_type === 'payout_marked_sent').length;
    const capReached = ev.filter((e) => e.event_type === 'cap_reached').length;
    return {
      sessions: sessions.length,
      needsReview,
      disputes,
      disputeRate: needsReview > 0 ? Math.round((disputes / needsReview) * 100) : 0,
      payouts,
      capReached,
    };
  }, [state.metricsEvents]);

  const payouts = [...state.payoutRequests].sort((a, b) =>
    (b.marked_sent_at ?? b.created_at).localeCompare(a.marked_sent_at ?? a.created_at),
  );

  return (
    <div className="space-y-4">
      <section className="card card-pad">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-ink">정산 원장</h1>
            <p className="mt-0.5 text-xs text-muted">
              append-only 원장 · 자녀의 ‘내 용돈’ 탭과 완전히 같은 내역이에요 (양쪽 동일 데이터 공개 원칙)
            </p>
          </div>
          <span className="chip bg-slate-100 text-subink">수정·삭제 불가 · 반대 기입만 가능</span>
        </div>

        <div className="mt-3">
          <BalanceThreeTier
            confirmed={balance.confirmed}
            pending={balance.pending}
            onHold={balance.onHold}
            paidOut={balance.paidOut}
          />
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <div className="flex items-baseline justify-between text-[11px] font-semibold text-subink">
              <span>이번 주 상한 사용</span>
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
              <span>이번 달 상한 사용</span>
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

      {/* 원장 */}
      <section className="card card-pad">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="section-title">포인트 원장 ({ledger.length}건)</h2>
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

        <ul className="mt-2 divide-y divide-line">
          {ledger.map((e) => {
            const meta = BUCKET_META[e.bucket];
            return (
              <li key={e.id} className="flex items-start justify-between gap-3 py-2.5">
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
          {ledger.length === 0 && <li className="py-3 text-center text-xs text-muted">이 버킷의 원장 기록이 없어요.</li>}
        </ul>
      </section>

      {/* 송금 이력 */}
      <section className="card card-pad">
        <h2 className="section-title">송금 완료 이력 (payout_requests)</h2>
        <ul className="mt-2 divide-y divide-line">
          {payouts.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 py-2.5">
              <div>
                <div className="text-xs font-semibold text-ink">
                  {p.period_label} · {p.payout_cycle === 'daily' ? '매일' : '주 1회'} · 세션 {p.session_ids.length}개
                </div>
                <div className="text-[11px] text-muted">
                  {p.status === 'marked_sent' ? '송금 완료 체크' : p.status === 'pending' ? '대기' : '취소'} ·{' '}
                  {p.marked_sent_at ? formatKoreanDateTime(p.marked_sent_at) : '-'} · {p.method} ·{' '}
                  {p.transfer_ref ?? '메모 없음'}
                </div>
              </div>
              <span className="num text-sm font-bold text-ink">{formatWon(p.amount)}</span>
            </li>
          ))}
          {payouts.length === 0 && <li className="py-3 text-center text-xs text-muted">아직 송금 완료 이력이 없어요.</li>}
        </ul>
      </section>

      {/* Phase 1 지표 계측 */}
      <section className="card card-pad">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">Phase 1 지표 계측 (로컬 이벤트 미리보기)</h2>
          <span className="chip bg-slate-100 text-subink">{state.metricsEvents.length} events</span>
        </div>
        <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
          모든 클릭·종료·확정·송금이 phase1_metrics_events에 쌓입니다. SQL 뷰 <b>phase1_weekly_metrics</b>가 ① 2주차
          승인→실제 송금 완료 가족 비율, ② 상한 소진 후 복귀율, ③ 이의신청 비율을 가족·주 단위로 집계해요.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-xl bg-slate-50 px-3 py-2">
            <div className="text-[11px] text-muted">완료 세션</div>
            <div className="num text-lg font-extrabold text-ink">{metrics.sessions}</div>
          </div>
          <div className="rounded-xl bg-slate-50 px-3 py-2">
            <div className="text-[11px] text-muted">확인 필요 세션</div>
            <div className="num text-lg font-extrabold text-ink">{metrics.needsReview}</div>
          </div>
          <div className="rounded-xl bg-slate-50 px-3 py-2">
            <div className="text-[11px] text-muted">이의신청 비율</div>
            <div className="num text-lg font-extrabold text-warn-dark">{metrics.disputeRate}%</div>
          </div>
          <div className="rounded-xl bg-slate-50 px-3 py-2">
            <div className="text-[11px] text-muted">상한 도달 · 송금 체크</div>
            <div className="num text-lg font-extrabold text-ink">
              {metrics.capReached} · {metrics.payouts}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
