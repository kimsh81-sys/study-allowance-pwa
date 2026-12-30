import { Link } from 'react-router-dom';
import { useAppState } from '../data/mockStore';
import { AdSlot } from '../components/AdSlot';
import { BalanceThreeTier } from '../components/BalanceThreeTier';
import { ConfidenceBadge } from '../components/ConfidenceBadge';
import { GongbuyongMascot } from '../components/GongbuyongMascot';
import { RuleHistoryList } from '../components/RuleHistoryList';
import { computeBalance, getSessionPointState } from '../lib/points';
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
    <div className="space-y-5">
      {/* 오늘의 기록 히어로 */}
      <section className="rounded-[24px] bg-slate-50 px-6 pb-6 pt-7">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[13px] font-bold text-mint-dark">{formatKoreanDate(new Date())}</p>
            <h1 className="mt-2 text-[27px] font-extrabold leading-[1.24] tracking-[-0.03em] text-ink">
              {child?.display_name ?? '학생'}님, 오늘도
              <br />
              시작해 볼까요?
            </h1>
          </div>
          <GongbuyongMascot variant="reading" className="h-16 w-16 shrink-0" labelled />
        </div>

        <div className="mt-7 flex items-end justify-between gap-4">
          <div>
            <p className="text-[13px] font-semibold text-muted">오늘 집중한 시간</p>
            <p className="num mt-1.5 text-[40px] font-extrabold leading-none tracking-[-0.03em] text-ink">
              {formatDuration(todaySeconds)}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-[13px] font-semibold text-muted">오늘 쌓인 용돈</p>
            <p className="num mt-1.5 text-[22px] font-extrabold leading-none tracking-[-0.02em] text-mint-dark">
              {formatWon(todayCredited)}
            </p>
          </div>
        </div>

        <Link to="/child/study" className="btn-primary btn-lg mt-7">
          공부 시작하기
        </Link>
      </section>

      {/* 내 용돈 */}
      <section className="card card-pad">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">내 용돈</h2>
          <Link to="/child/wallet" className="text-[14px] font-semibold text-mint-dark">
            내역 ›
          </Link>
        </div>
        <div className="mt-5">
          <BalanceThreeTier confirmed={balance.confirmed} pending={balance.pending} paidOut={balance.paidOut} />
        </div>
        <p className="mt-5 text-[13px] font-medium leading-relaxed text-muted">{PRIVACY_COPY.childPendingLine}</p>
      </section>

      {/* 최근 공부 */}
      <section className="card card-pad">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">최근 공부</h2>
          <Link to="/child/records" className="text-[14px] font-semibold text-mint-dark">
            전체 ›
          </Link>
        </div>
        <ul className="mt-2 divide-y divide-line">
          {recent.map((s) => {
            const st = getSessionPointState(state.ledger, s);
            return (
              <li key={s.id} className="flex items-center justify-between gap-3 py-4">
                <div className="min-w-0">
                  <div className="text-[15px] font-semibold text-ink">
                    {formatKoreanDateTime(s.ended_at)} · {formatDuration(s.active_seconds)}
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <ConfidenceBadge level={s.confidence_level} reason={s.confidence_reason} size="sm" />
                    <span className="text-[13px] font-medium text-muted">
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
                <span className="num shrink-0 text-[17px] font-bold text-ink">{formatWon(s.credited_amount)}</span>
              </li>
            );
          })}
          {recent.length === 0 && (
            <li className="py-5 text-center text-[14px] font-medium text-muted">아직 기록이 없어요.</li>
          )}
        </ul>
      </section>

      {/* 규칙 변경 */}
      <section className="card card-pad">
        <h2 className="section-title">최근 바뀐 규칙</h2>
        <div className="mt-2">
          <RuleHistoryList limit={2} />
        </div>
      </section>

      <AdSlot placement="child-home" />
    </div>
  );
}
