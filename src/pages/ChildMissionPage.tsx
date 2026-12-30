import { useCallback, useEffect, useState } from 'react';
import { GongbuyongMascot } from '../components/GongbuyongMascot';
import { SquatPosturePanel } from '../components/SquatPosturePanel';
import { toDateKey, formatNumber, formatWon } from '../lib/format';
import {
  DEFAULT_DAILY_CAP_REPS,
  DEFAULT_SQUAT_REWARD_PER_10,
  EXERCISE_COPY,
  EXERCISE_LOCAL_STORAGE_KEY,
  SQUAT_CAP_OPTIONS,
  SQUAT_MAX_DAILY_CAP_REPS,
  SQUAT_MAX_REWARD_PER_10,
  SQUAT_MIN_DAILY_CAP_REPS,
  SQUAT_REWARD_OPTIONS,
  formatSquatMaxDaily,
  formatSquatProgress,
  formatSquatRewardRateLabel,
  formatSquatRewardSubline,
  isZeroSquatReward,
  normalizeDailyCap,
  parseSquatLocalState,
  setSquatDailyCap,
  setSquatRewardPer10,
  stepSquatReps,
  summarizeSquat,
  type SquatLocalState,
} from '../lib/exercise';

function readLocal(todayKey: string): SquatLocalState {
  try {
    return parseSquatLocalState(
      typeof localStorage !== 'undefined' ? localStorage.getItem(EXERCISE_LOCAL_STORAGE_KEY) : null,
      todayKey,
    );
  } catch {
    return {
      dateKey: todayKey,
      reps: 0,
      rewardPer10: DEFAULT_SQUAT_REWARD_PER_10,
      dailyCapReps: DEFAULT_DAILY_CAP_REPS,
    };
  }
}

/**
 * /child/mission — 미션용 (`미션하면 용돈줌`) v2.0.5
 * · 스쿼트 10개 단위 적립 (10개 미만 미적립): Math.floor(reps/10) × 10개당 금액
 * · 하루 상한 기본 100개 (수정 가능) — 하루 누적은 자녀 기기 로컬 날짜(YYYY-MM-DD) 기준으로
 *   localStorage에 저장되고, 세션을 나눠 해도 같은 날이면 합산된다.
 * · 상한 도달 시 "오늘은 여기까지" — 추가로 세어도 연습 기록만 남고 적립은 늘지 않는다.
 * · 보상은 10개당 금액(기본 예시 100원, 변경 가능 · 0원이면 기록만) — 실제 지급은 부모 확인 후 수동 송금.
 * · v2.0.5: 온디바이스 카메라 자세 판독(PoseLandmarker)으로 스쿼트 횟수를 자동으로 센다.
 *   사진 촬영·저장 없음.
 * · v2.0.6: `오늘 쌓은 운동 용돈`·큰 금액·진행도를 하나의 카드로 통합하고, 가운데에
 *   큼직한 `운동 시작` 메인 버튼(SquatPosturePanel)을 둔다. 중복된 설명 줄은 덜어낸다.
 */
export function ChildMissionPage() {
  const [state, setState] = useState<SquatLocalState>(() => readLocal(toDateKey(new Date())));
  const [rewardDraft, setRewardDraft] = useState<string>(() => String(readLocal(toDateKey(new Date())).rewardPer10));
  const [capDraft, setCapDraft] = useState<string>(() => String(readLocal(toDateKey(new Date())).dailyCapReps));

  // 오늘 상태를 localStorage에 날짜별로 저장
  useEffect(() => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(EXERCISE_LOCAL_STORAGE_KEY, JSON.stringify(state));
      }
    } catch {
      // 저장 실패해도 이번 기록은 화면에 남는다
    }
  }, [state]);

  // 다른 탭에서 기록해도 같은 하루 누적을 공유한다
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== EXERCISE_LOCAL_STORAGE_KEY) return;
      const key = toDateKey(new Date());
      const next = parseSquatLocalState(e.newValue, key);
      setState(next);
      setRewardDraft(String(next.rewardPer10));
      setCapDraft(String(next.dailyCapReps));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // 자정이 지나 앱으로 돌아오면 오늘 누적을 0부터 다시 센다 (금액·상한 설정은 유지)
  useEffect(() => {
    const syncToday = () => {
      const key = toDateKey(new Date());
      setState((prev) =>
        prev.dateKey === key ? prev : parseSquatLocalState(null, key, prev.rewardPer10, prev.dailyCapReps),
      );
    };
    document.addEventListener('visibilitychange', syncToday);
    return () => document.removeEventListener('visibilitychange', syncToday);
  }, []);

  const summary = summarizeSquat(state.reps, state.rewardPer10, state.dailyCapReps);

  /** 최신 저장값(다른 탭 기록 포함)을 기준으로 오늘 상태를 갱신한다 */
  const applyToday = useCallback((fn: (base: SquatLocalState) => SquatLocalState) => {
    setState((prev) => {
      const key = toDateKey(new Date());
      let base: SquatLocalState = prev.dateKey === key ? prev : { ...prev, dateKey: key, reps: 0 };
      try {
        const stored = parseSquatLocalState(
          typeof localStorage !== 'undefined' ? localStorage.getItem(EXERCISE_LOCAL_STORAGE_KEY) : null,
          key,
          base.rewardPer10,
          base.dailyCapReps,
        );
        if (stored.reps > base.reps) base = { ...base, reps: stored.reps };
      } catch {
        // 저장값을 못 읽어도 지금 화면 상태로 계속
      }
      return fn(base);
    });
  }, []);

  const addReps = (delta: number) => applyToday((prev) => stepSquatReps(prev, delta));

  const resetReps = () => {
    setState((prev) => ({ ...prev, dateKey: toDateKey(new Date()), reps: 0 }));
  };

  const chooseReward = (amount: number) => {
    applyToday((prev) => setSquatRewardPer10(prev, amount));
    setRewardDraft(String(amount));
  };

  const handleRewardDraft = (raw: string) => {
    setRewardDraft(raw);
    const n = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(n) && n >= 0) {
      applyToday((prev) => setSquatRewardPer10(prev, Math.min(SQUAT_MAX_REWARD_PER_10, Math.round(n))));
    }
  };

  const chooseCap = (amount: number) => {
    applyToday((prev) => setSquatDailyCap(prev, amount));
    setCapDraft(String(amount));
  };

  const handleCapDraft = (raw: string) => {
    setCapDraft(raw);
    const n = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(n) && n >= SQUAT_MIN_DAILY_CAP_REPS) {
      applyToday((prev) => setSquatDailyCap(prev, n));
    }
  };

  const commitCapDraft = () => {
    const n = Number(capDraft);
    const next =
      capDraft.trim() !== '' && Number.isFinite(n)
        ? normalizeDailyCap(n, state.dailyCapReps)
        : state.dailyCapReps;
    applyToday((prev) => setSquatDailyCap(prev, next));
    setCapDraft(String(next));
  };

  return (
    <div className="space-y-5">
      {/* 서비스 헤더 + 응원하는 전신 공룡 */}
      <section className="flex items-start justify-between gap-3 px-1 pt-0.5">
        <div className="min-w-0">
          <p className="text-[13px] font-bold text-mint-dark">오늘의 미션</p>
          <h1 className="hero-title mt-1.5 text-[32px]">{EXERCISE_COPY.title}</h1>
          <p className="mt-2 text-[15px] font-semibold text-subink">
            오늘 <span className="num font-extrabold text-ink">{summary.reps}개</span> · {summary.doneSets}세트 인정
          </p>
        </div>
        <GongbuyongMascot variant="goal" className="h-[88px] w-[88px] shrink-0" labelled />
      </section>

      {/* 한 박스에: 오늘 쌓은 운동 용돈(큰 금액) + 진행도 */}
      <section className="card card-pad" data-testid="squat-progress-card">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
          <p className="text-[15px] font-semibold text-muted">오늘 쌓은 운동 용돈</p>
          <span className="inline-flex items-center gap-1 rounded-full bg-mint-soft px-3 py-1.5 text-[12px] font-bold leading-none text-mint-dark">
            {isZeroSquatReward(state.rewardPer10) ? (
              <span className="num" data-testid="squat-max-daily">
                {formatSquatMaxDaily(summary, state.rewardPer10)}
              </span>
            ) : (
              <>
                <span>{EXERCISE_COPY.maxDailyLabel}</span>
                <span className="num text-[13px]" data-testid="squat-max-daily">
                  {formatWon(summary.maxDailyReward)}
                </span>
              </>
            )}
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
        <p className="mt-2.5 text-[14px] font-semibold text-subink" data-testid="squat-reward-subline">
          {formatSquatRewardSubline(state.rewardPer10)}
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
        onReset={resetReps}
      />

      {/* 보상 기준 · 하루 상한 — 바꾸는 즉시 하루 최대 금액이 실시간으로 바뀐다 */}
      <section className="card card-pad">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="section-title">보상 기준</h2>
          <span className="num text-[13px] font-semibold text-muted" data-testid="squat-reward-rate">
            {formatSquatRewardRateLabel(state.rewardPer10, state.dailyCapReps)}
          </span>
        </div>
        <div className="mt-4 grid grid-cols-5 gap-1.5" role="group" aria-label="10개당 보상 금액">
          {SQUAT_REWARD_OPTIONS.map((opt) => {
            const active = state.rewardPer10 === opt;
            return (
              <button
                key={opt}
                type="button"
                aria-pressed={active}
                onClick={() => chooseReward(opt)}
                data-testid={`reward-${opt}`}
                className={`num min-h-[52px] rounded-full border px-1 text-[13px] font-bold transition ${
                  opt === 0 ? 'flex flex-col items-center justify-center leading-tight' : ''
                } ${
                  active
                    ? 'pill-active border-transparent shadow-mint'
                    : 'border-line bg-white text-subink hover:bg-slate-50'
                }`}
              >
                {opt === 0 ? (
                  <>
                    <span>0원</span>
                    <span className="mt-0.5 text-[10px] font-semibold opacity-75">기록만</span>
                  </>
                ) : (
                  `${opt}원`
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3">
          <label htmlFor="squat-reward" className="text-[13px] font-semibold text-subink">
            직접 입력 (10개당)
          </label>
          <div className="flex items-center gap-1.5">
            <input
              id="squat-reward"
              type="number"
              inputMode="numeric"
              min={0}
              max={SQUAT_MAX_REWARD_PER_10}
              step={10}
              value={rewardDraft}
              onChange={(e) => handleRewardDraft(e.target.value)}
              onBlur={() => setRewardDraft(String(state.rewardPer10))}
              className="num w-[96px] rounded-xl border border-line bg-white px-3 py-2 text-right text-[15px] font-bold text-ink focus:border-mint focus:outline-none focus:ring-2 focus:ring-mint/30"
              data-testid="squat-reward-input"
            />
            <span className="text-[14px] font-bold text-subink">원</span>
          </div>
        </div>

        {/* 하루 상한 */}
        <div className="mt-5 border-t border-line pt-4">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-[16px] font-bold text-ink">{EXERCISE_COPY.capLead}</h3>
            <span className="num text-[13px] font-semibold text-muted" data-testid="squat-cap-current">
              하루 최대 {state.dailyCapReps}개
            </span>
          </div>

          <div className="mt-3 grid grid-cols-4 gap-2" role="group" aria-label="하루 상한 개수">
            {SQUAT_CAP_OPTIONS.map((opt) => {
              const active = state.dailyCapReps === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  aria-pressed={active}
                  onClick={() => chooseCap(opt)}
                  data-testid={`cap-${opt}`}
                  className={`num min-h-[48px] rounded-full border px-2 text-[14px] font-bold transition ${
                    active
                      ? 'pill-active border-transparent shadow-mint'
                      : 'border-line bg-white text-subink hover:bg-slate-50'
                  }`}
                >
                  {opt}개
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3">
            <label htmlFor="squat-cap" className="text-[13px] font-semibold text-subink">
              직접 입력 (하루 상한)
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id="squat-cap"
                type="number"
                inputMode="numeric"
                min={SQUAT_MIN_DAILY_CAP_REPS}
                max={SQUAT_MAX_DAILY_CAP_REPS}
                step={10}
                value={capDraft}
                onChange={(e) => handleCapDraft(e.target.value)}
                onBlur={commitCapDraft}
                className="num w-[96px] rounded-xl border border-line bg-white px-3 py-2 text-right text-[15px] font-bold text-ink focus:border-mint focus:outline-none focus:ring-2 focus:ring-mint/30"
                data-testid="squat-cap-input"
              />
              <span className="text-[14px] font-bold text-subink">개</span>
            </div>
          </div>
          <p className="mt-2 text-[12px] font-medium text-muted">{EXERCISE_COPY.capNote}</p>
        </div>

        {/* 실시간 최대 금액 — 설정을 바꾸는 즉시 바뀐다 */}
        <div
          className="mt-4 flex items-center justify-between gap-2 rounded-2xl bg-mint-pale px-4 py-3.5"
          data-testid="squat-max-daily-card"
        >
          <span className="text-[14px] font-bold text-subink">{EXERCISE_COPY.maxDailyLabel}</span>
          <span className="flex items-baseline gap-1.5">
            <span className="num text-[24px] font-extrabold leading-none tracking-[-0.02em] text-mint-dark">
              {formatWon(summary.maxDailyReward)}
            </span>
            {isZeroSquatReward(state.rewardPer10) && (
              <span className="text-[12px] font-semibold text-muted">(기록만)</span>
            )}
          </span>
        </div>
      </section>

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
