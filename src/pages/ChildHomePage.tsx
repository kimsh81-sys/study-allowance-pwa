import { Link } from 'react-router-dom';
import { useAppState } from '../data/mockStore';
import { AdSlot } from '../components/AdSlot';
import { BalanceThreeTier } from '../components/BalanceThreeTier';
import { ConfidenceBadge } from '../components/ConfidenceBadge';
import { RuleHistoryList } from '../components/RuleHistoryList';
import { computeBalance, describePayoutCycle, getSessionPointState } from '../lib/points';
import { PRIVACY_COPY } from '../lib/privacyCopy';
import {
  formatDuration,
  formatKoreanDate,
  formatKoreanDateTime,
  formatWon,
  toDateKey,
} from '../lib/format';

/** /child — 자녀 홈 요약 */
export function ChildHomePage() {
  const state = useAppState();
  const child = state.members.find((m) => m.role === 'child');
  const balance = computeBalance(state.ledger);
  const todayKey = toDateKey(new Date());
  const todaySessions = state.sessions.filter((s) => toDateKey(new Date(s.ended_at)) === todayKey);
  const todaySeconds = todaySessions.reduce((a, s) => a + s.active_seconds, 0);
  const todayCredited = todaySessions.reduce((a, s) => a + s.credited_amount, 0);
  const recent = [...state.sessions].sort((a, b) => b.ended_at.localeCompare(a.ended_at)).slice(0, 3);

  return (
    <div className="space-y-4">
      <section className="card card-pad">
        <div className="text-xs font-semibold text-mint-dark">{formatKoreanDate(new Date())}</div>
        <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-ink">
          {child?.display_name ?? '학생'}님, 안녕하세요!
        </h1>
        <p className="num mt-1.5 text-sm text-muted">
          오늘 {formatDuration(todaySeconds)} · {formatWon(todayCredited)}
        </p>

        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Link to="/child/study" className="btn-primary !py-3 !text-sm">
            ✏️ 공부 시작하기
          </Link>
          <Link to="/child/records" className="btn-ghost !py-3 !text-sm">
            📒 기록
          </Link>
          <Link to="/child/wallet" className="btn-ghost !py-3 !text-sm">
            💰 용돈
          </Link>
        </div>
      </section>

      <section className="card card-pad">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">내 포인트</h2>
          <span className="text-[11px] text-muted">{describePayoutCycle(state.rules)}</span>
        </div>
        <div className="mt-3">
          <BalanceThreeTier
            confirmed={balance.confirmed}
            pending={balance.pending}
            paidOut={balance.paidOut}
          />
        </div>
        <p className="mt-2 text-[11px] text-muted">{PRIVACY_COPY.childPendingLine}</p>
      </section>

      <section className="card card-pad">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">최근 공부</h2>
          <Link to="/child/records" className="text-[11px] font-semibold text-info underline">
            전체
          </Link>
        </div>
        <ul className="mt-1 divide-y divide-line">
          {recent.map((s) => {
            const st = getSessionPointState(state.ledger, s);
            return (
              <li key={s.id} className="flex items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-ink">
                    {formatKoreanDateTime(s.ended_at)} · {formatDuration(s.active_seconds)}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5">
                    <ConfidenceBadge level={s.confidence_level} reason={s.confidence_reason} size="sm" />
                    <span className="text-[11px] text-muted">
                      {st === 'pending'
                        ? '확인 대기'
                        : st === 'paid_out'
                          ? '송금 완료'
                          : st === 'deducted'
                            ? '차감'
                            : '확정'}
                    </span>
                  </div>
                </div>
                <span className="num shrink-0 text-sm font-bold text-ink">{formatWon(s.credited_amount)}</span>
              </li>
            );
          })}
          {recent.length === 0 && <li className="py-3 text-xs text-muted">아직 기록이 없어요</li>}
        </ul>
      </section>

      <section className="card card-pad">
        <h2 className="section-title">규칙 변경</h2>
        <div className="mt-2">
          <RuleHistoryList limit={2} />
        </div>
      </section>

      <AdSlot placement="child-home" />
    </div>
  );
}
