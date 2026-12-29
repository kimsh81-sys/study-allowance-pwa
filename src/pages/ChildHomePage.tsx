import { Link } from 'react-router-dom';
import { useAppState } from '../data/mockStore';
import { BalanceThreeTier } from '../components/BalanceThreeTier';
import { ConfidenceBadge } from '../components/ConfidenceBadge';
import { RuleHistoryList } from '../components/RuleHistoryList';
import { computeBalance, describePayoutCycle, getSessionPointState } from '../lib/points';
import {
  formatDuration,
  formatKoreanDate,
  formatKoreanDateTime,
  formatWon,
  toDateKey,
} from '../lib/format';

/** /child — 자녀 홈 요약 (3탭: 공부 · 내 기록 · 내 용돈 으로 이어지는 입구) */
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
        <div className="text-xs font-semibold text-okay-dark">{formatKoreanDate(new Date())}</div>
        <h1 className="mt-0.5 text-xl font-extrabold tracking-tight text-ink">
          {child?.display_name ?? '학생'}, 오늘도 화이팅!
        </h1>
        <p className="num mt-1 text-xs text-muted">
          오늘 {formatDuration(todaySeconds)} 공부 · {formatWon(todayCredited)} 적립 · 세션 {todaySessions.length}개
        </p>

        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Link to="/child/study" className="btn-primary !py-3 !text-sm">
            ✏️ 공부 시작하기
          </Link>
          <Link to="/child/records" className="btn-ghost !py-3 !text-sm">
            📒 내 기록 보기
          </Link>
          <Link to="/child/wallet" className="btn-ghost !py-3 !text-sm">
            💰 내 용돈 보기
          </Link>
        </div>
      </section>

      <section className="card card-pad">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">내 포인트</h2>
          <Link to="/child/wallet" className="text-[11px] font-semibold text-info underline">
            자세히 보기
          </Link>
        </div>
        <div className="mt-3">
          <BalanceThreeTier
            confirmed={balance.confirmed}
            pending={balance.pending}
            onHold={balance.onHold}
            paidOut={balance.paidOut}
          />
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-muted">
          송금 주기: <b className="text-subink">{describePayoutCycle(state.rules)}</b> · 실제 송금은 부모님이 토스/은행으로
          직접 보내고 ‘송금 완료 체크’를 해요.
        </p>
      </section>

      <section className="card card-pad">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">최근 공부 기록</h2>
          <Link to="/child/records" className="text-[11px] font-semibold text-info underline">
            전체 보기
          </Link>
        </div>
        <ul className="mt-2 divide-y divide-line">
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
                        : st === 'on_hold'
                          ? '이의신청 보류'
                          : st === 'paid_out'
                            ? '송금 완료'
                            : st === 'deducted'
                              ? '차감됨'
                              : '확정'}
                    </span>
                  </div>
                </div>
                <span className="num shrink-0 text-sm font-bold text-ink">{formatWon(s.credited_amount)}</span>
              </li>
            );
          })}
          {recent.length === 0 && <li className="py-3 text-xs text-muted">아직 공부 기록이 없어요. 첫 타이머를 시작해 봐요!</li>}
        </ul>
      </section>

      <section className="card card-pad">
        <h2 className="section-title">최근 규칙 변경</h2>
        <p className="mt-0.5 text-[11px] text-muted">주/월 상한·단가·송금 주기는 부모님과 함께 정하고, 변경 이력을 양쪽이 똑같이 봐요.</p>
        <div className="mt-2">
          <RuleHistoryList limit={3} />
        </div>
      </section>
    </div>
  );
}
