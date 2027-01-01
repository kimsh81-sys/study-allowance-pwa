import { ChildPromisesCard } from '../components/ChildPromisesCard';
import { GongbuyongMascot } from '../components/GongbuyongMascot';
import { QuoteBanner } from '../components/QuoteBanner';
import { SquatPosturePanel } from '../components/SquatPosturePanel';
import { getActiveChildMember, useAppState } from '../data/mockStore';
import { formatNumber } from '../lib/format';
import {
  EXERCISE_COPY,
  formatSquatAppliedRule,
  isZeroSquatReward,
  stepSquatReps,
  summarizeSquat,
} from '../lib/exercise';
import { useSquatLocalState } from '../lib/useSquatLocalState';

/**
 * /child/mission — 미션용 (`미션하면 용돈줌`) v2.0.11
 * · 스쿼트 10개 단위 적립 (10개 미만 미적립): Math.floor(reps/10) × 10개당 금액
 * · 하루 상한 기본 100개 — 하루 누적은 자녀 기기 로컬 날짜(YYYY-MM-DD) 기준으로
 *   localStorage에 저장되고, 세션을 나눠 해도 같은 날이면 합산된다.
 * · 상한 도달 시 "오늘은 여기까지" — 추가로 세어도 연습 기록만 남고 적립은 늘지 않는다.
 * · v2.0.9: 보상 조건 설정 UI(단가 칩·직접 입력·하루 상한 수정)를 전부 부모 `규칙` 화면으로 옮겼다.
 *   학생 화면은 부모가 정한 `적용 기준` 한 줄을 읽기 전용으로 보여 준다.
 * · v2.0.10: 마스코트를 운동 머리끈 공룡(mascot-workout.png)으로 바꿨다.
 * · v2.0.11: 대기 화면 다이어트 — 상단 카드에서 진행 그래프와 진행 줄·남은 개수 문구를 걷어내고
 *   `오늘 쌓은 운동 용돈`·큰 금액·`오늘 N개` 뱃지만 남겼다. `적용 기준`은 `운동 시작` 카드 아래로
 *   내리고, `{reps} / {capReps}개` 진행 표시는 카메라를 켠 운동 실행 화면 안에 보여 준다.
 * · v2.0.5: 온디바이스 카메라 자세 판독(PoseLandmarker)으로 스쿼트 횟수를 자동으로 센다.
 *   사진 촬영·저장 없음.
 * · v2.0.15: 수동 기록 UI 제거 — 스쿼트 횟수는 카메라 자동 인식으로만 올라간다.
 * · v2.0.25: 주요 탭 공통 명언 배너(QuoteBanner)를 헤더 아래에 노출한다.
 */
export function ChildMissionPage() {
  const appState = useAppState();
  const child = getActiveChildMember(appState);
  const { state, applyToday } = useSquatLocalState();
  const summary = summarizeSquat(state.reps, state.rewardPer10, state.dailyCapReps);

  // 카메라 자동 인식이 스쿼트 1회를 셀 때마다 오늘 횟수에 +1
  const addOne = () => applyToday((prev) => stepSquatReps(prev, 1));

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

      {/* v2.0.25 — 주요 탭 공통 명언 배너 (공부용과 같은 자녀용 풀) */}
      <QuoteBanner audience="child" ownerId={child.id} testId="quote-banner-child-mission" />

      {/* 상단 카드 — 오늘 쌓은 운동 용돈 + 큰 금액 + 오늘 N개 뱃지만 (v2.0.11 다이어트) */}
      <section className="card card-pad" data-testid="squat-progress-card">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
          <p className="text-[15px] font-semibold text-muted">오늘 쌓은 운동 용돈</p>
          <span
            className="num inline-flex items-center rounded-full bg-mint-soft px-3 py-1.5 text-[12px] font-bold leading-none text-mint-dark"
            data-testid="squat-today-badge"
          >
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
      </section>

      {/* 스쿼트 자세 판독기 — 부모 미션용과 같은 패널을 쓴다 (자녀 화면에는 사진 설정·저장 UI 없음)
          v2.0.11: 실행 중 화면 안에 {reps} / {capReps}개 진행 표시를 넣는다 */}
      <SquatPosturePanel
        prefix="squat"
        reps={state.reps}
        capReps={summary.capReps}
        headerSummary={`${state.reps}개 · ${summary.doneSets}세트 인정`}
        onCount={addOne}
      />

      {/* 부모 규칙에서 정한 현재 적용 기준 — 운동 시작 카드 아래 읽기 전용 안내 카드 */}
      <section className="card px-5 py-4" data-testid="squat-applied-rule-card">
        <p
          className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] font-semibold text-subink"
          data-testid="squat-applied-rule"
        >
          <span className="font-medium text-muted">적용 기준</span>
          <span aria-hidden="true" className="h-1 w-1 rounded-full bg-slate-300" />
          <span className="num">{formatSquatAppliedRule(state.rewardPer10, state.dailyCapReps)}</span>
        </p>
        {summary.capReached && (
          <div className="mt-3 rounded-2xl bg-warn-soft px-4 py-3" data-testid="squat-cap-reached">
            <p className="text-[16px] font-extrabold text-warn-dark">{EXERCISE_COPY.capReached}</p>
            <p className="mt-1 text-[13px] font-medium leading-relaxed text-subink">
              {isZeroSquatReward(state.rewardPer10)
                ? '하루 상한을 채웠어요. 더 세어도 연습 기록만 남아요.'
                : EXERCISE_COPY.capReachedNote}
            </p>
          </div>
        )}
      </section>

      {/* v2.0.22 — 내 약속: 진행 중인 약속 한 줄 · 변경 제안 · 기타 결과물 사진 보내기 */}
      <ChildPromisesCard />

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
