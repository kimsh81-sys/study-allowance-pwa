import { GongbuyongMascot } from '../components/GongbuyongMascot';
import { SquatPosturePanel } from '../components/SquatPosturePanel';
import { formatNumber, formatWon } from '../lib/format';
import {
  EXERCISE_COPY,
  formatSquatAppliedRule,
  formatSquatProgress,
  isZeroSquatReward,
  stepSquatReps,
  summarizeSquat,
} from '../lib/exercise';
import { useSquatLocalState } from '../lib/useSquatLocalState';

/**
 * /child/mission — 미션용 (`미션하면 용돈줌`) v2.0.10
 * · 스쿼트 10개 단위 적립 (10개 미만 미적립): Math.floor(reps/10) × 10개당 금액
 * · 하루 상한 기본 100개 — 하루 누적은 자녀 기기 로컬 날짜(YYYY-MM-DD) 기준으로
 *   localStorage에 저장되고, 세션을 나눠 해도 같은 날이면 합산된다.
 * · 상한 도달 시 "오늘은 여기까지" — 추가로 세어도 연습 기록만 남고 적립은 늘지 않는다.
 * · v2.0.9: 보상 조건 설정 UI(단가 칩·직접 입력·하루 상한 수정)를 전부 부모 `규칙` 화면으로 옮겼다.
 *   학생 화면은 부모가 정한 `적용 기준` 한 줄과 오늘 누적·금액·진행도만 읽기 전용으로 보여 준다.
 * · v2.0.10: 마스코트를 운동 머리끈 공룡(mascot-workout.png)으로 바꿨다.
 * · v2.0.5: 온디바이스 카메라 자세 판독(PoseLandmarker)으로 스쿼트 횟수를 자동으로 센다.
 *   사진 촬영·저장 없음.
 */
export function ChildMissionPage() {
  const { state, applyToday, resetToday } = useSquatLocalState();
  const summary = summarizeSquat(state.reps, state.rewardPer10, state.dailyCapReps);

  const addReps = (delta: number) => applyToday((prev) => stepSquatReps(prev, delta));

  return (
    <div className="space-y-5">
      {/* 서비스 헤더 + 응원하는 전신 공룡 */}
      <section className="flex items-start justify-between gap-3 px-1 pt-0.5">
        <div className="min-w-0">
          <p className="text-[13px] font-bold text-mint-dark">오늘의 미션</p>
          <h1 className="hero-title mt-1.5 text-[32px]">{EXERCISE_COPY.title}</h1>
        </div>
        <GongbuyongMascot variant="workout" className="h-[88px] w-[88px] shrink-0" labelled />
      </section>

      {/* 한 박스에: 누적 횟수 + 오늘 쌓은 운동 용돈 + 적용 기준 + 진행도 */}
      <section className="card card-pad" data-testid="squat-progress-card">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
          <p className="text-[15px] font-semibold text-muted">오늘 쌓은 운동 용돈</p>
          <span className="num inline-flex items-center rounded-full bg-mint-soft px-3 py-1.5 text-[12px] font-bold leading-none text-mint-dark">
            오늘 {summary.reps}개
          </span>
        </div>
        <div className="mt-1.5 flex items-baseline gap-1.5">
          <span
            className="num text-[56px] font-extrabold leading-none tracking-[-0.045em] text-ink"
            data-testid="squat-earned"
          >
            {formatNumber(summary.earned)}
          </span>
          <span className="text-[28px] font-extrabold tracking-[-0.02em] text-ink">원</span>
        </div>

        {/* 부모 규칙에서 정한 현재 적용 기준 — 읽기 전용 한 줄 */}
        <p
          className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] font-semibold text-subink"
          data-testid="squat-applied-rule"
        >
          <span className="font-medium text-muted">적용 기준</span>
          <span aria-hidden="true" className="h-1 w-1 rounded-full bg-slate-300" />
          <span className="num">{formatSquatAppliedRule(state.rewardPer10, state.dailyCapReps)}</span>
        </p>

        {/* 오늘 진행도 — {todayReps}/{capReps}개 · {todayEarned}/{maxDailyReward}원 */}
        <div className="mt-5 border-t border-line pt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
            <h2 className="text-[15px] font-bold text-ink">오늘 진행도</h2>
            <span className="num text-[15px] font-extrabold text-ink" data-testid="squat-progress">
              {formatSquatProgress(summary, state.rewardPer10)}
            </span>
          </div>
          <div className="mt-2.5 h-3 overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all ${summary.capReached ? 'bg-warn' : 'cta-emerald'}`}
              style={{ width: `${Math.round(summary.capProgress * 100)}%` }}
            />
          </div>
          {summary.capReached ? (
            <div className="mt-3.5 rounded-2xl bg-warn-soft px-4 py-3" data-testid="squat-cap-reached">
              <p className="text-[16px] font-extrabold text-warn-dark">{EXERCISE_COPY.capReached}</p>
              <p className="mt-1 text-[13px] font-medium leading-relaxed text-subink">
                {isZeroSquatReward(state.rewardPer10)
                  ? '하루 상한을 채웠어요. 더 세어도 연습 기록만 남아요.'
                  : EXERCISE_COPY.capReachedNote}
              </p>
            </div>
          ) : isZeroSquatReward(state.rewardPer10) ? (
            <p className="mt-3 text-[14px] font-medium text-muted">
              하루 상한까지 <span className="num font-bold text-subink">{summary.repsToCap}개</span> 남았어요 · 기록만 쌓여요
            </p>
          ) : (
            <p className="mt-3 text-[14px] font-medium text-muted">
              하루 상한까지 <span className="num font-bold text-subink">{summary.repsToCap}개</span> 남았어요 · 다음{' '}
              <span className="num">{formatWon(state.rewardPer10)}</span>까지{' '}
              <span className="num font-bold text-subink">{summary.repsToNext}개</span>
            </p>
          )}
        </div>
      </section>

      {/* 스쿼트 자세 판독기 — 부모 미션용과 같은 패널을 쓴다 (자녀 화면에는 사진 설정·저장 UI 없음) */}
      <SquatPosturePanel
        prefix="squat"
        reps={state.reps}
        headerSummary={`${state.reps}개 · ${summary.doneSets}세트 인정`}
        recordedLabel={
          <>
            오늘 <span className="num font-bold text-subink">{state.reps}개</span> 기록됨
            {summary.capReached
              ? ` (상한 ${summary.capReps}개${summary.extraReps > 0 ? ` · 연습 ${summary.extraReps}개` : ''})`
              : ''}
          </>
        }
        addTenLabel="+10개 기록"
        resetLabel="초기화"
        onAddOne={() => addReps(1)}
        onAddTen={() => addReps(10)}
        onReset={resetToday}
      />

      {/* 다음 미션 자리 — 심부름 (준비 중) */}
      <section className="card flex items-center justify-between gap-3 px-5 py-4" data-testid="mission-chore-slot">
        <div className="flex min-w-0 items-center gap-3">
          <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-slate-50 text-[18px]">
            🧺
          </span>
          <div className="min-w-0">
            <p className="text-[15px] font-bold text-ink">{EXERCISE_COPY.choreTitle}</p>
            <p className="mt-0.5 text-[13px] font-medium text-muted">{EXERCISE_COPY.choreNote}</p>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-slate-50 px-3 py-1.5 text-[12px] font-semibold leading-none text-muted">
          준비 중
        </span>
      </section>

      <p className="px-2 pb-1 text-center text-[12px] font-medium leading-relaxed text-muted">
        {EXERCISE_COPY.localNote}
      </p>
    </div>
  );
}
