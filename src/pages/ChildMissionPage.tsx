import { useEffect, useState } from 'react';
import { GongbuyongMascot } from '../components/GongbuyongMascot';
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
 * /child/mission — 미션용 (`미션하면 용돈줌`) v2.0.1
 * · 스쿼트 10개 단위 적립 (10개 미만 미적립): Math.floor(reps/10) × 10개당 금액
 * · 하루 상한 기본 100개 (수정 가능) — 하루 누적은 자녀 기기 로컬 날짜(YYYY-MM-DD) 기준으로
 *   localStorage에 저장되고, 세션을 나눠 해도 같은 날이면 합산된다.
 * · 상한 도달 시 "오늘은 여기까지" — 추가로 세어도 연습 기록만 남고 적립은 늘지 않는다.
 * · 보상은 10개당 금액(기본 예시 100원, 변경 가능) — 실제 지급은 부모 확인 후 수동 송금.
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
      setState((prev) => (prev.dateKey === key ? prev : parseSquatLocalState(null, key, prev.rewardPer10, prev.dailyCapReps)));
    };
    document.addEventListener('visibilitychange', syncToday);
    return () => document.removeEventListener('visibilitychange', syncToday);
  }, []);

  const summary = summarizeSquat(state.reps, state.rewardPer10, state.dailyCapReps);

  /** 최신 저장값(다른 탭 기록 포함)을 기준으로 오늘 상태를 갱신한다 */
  const applyToday = (fn: (base: SquatLocalState) => SquatLocalState) => {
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
  };

  const addReps = (delta: number) => applyToday((prev) => stepSquatReps(prev, delta));

  const resetReps = () =>
    setState((prev) => ({ ...prev, dateKey: toDateKey(new Date()), reps: 0 }));

  const chooseReward = (amount: number) => {
    applyToday((prev) => setSquatRewardPer10(prev, amount));
    setRewardDraft(String(amount));
  };

  const handleRewardDraft = (raw: string) => {
    setRewardDraft(raw);
    const n = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(n) && n > 0) {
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
          <h1 className="hero-title mt-1.5 text-[30px]">{EXERCISE_COPY.title}</h1>
          <p className="mt-2 text-[14px] font-medium text-muted">
            오늘 <span className="num font-bold text-ink">{summary.reps}개</span> · {summary.doneSets}세트 인정
          </p>
        </div>
        <GongbuyongMascot variant="goal" className="h-[84px] w-[84px] shrink-0" labelled />
      </section>

      {/* 오늘 쌓은 운동 용돈 + 실시간 하루 최대 금액 */}
      <section>
        <p className="text-[14px] font-semibold text-muted">오늘 쌓은 운동 용돈</p>
        <div className="mt-1.5 flex items-baseline gap-1.5">
          <span
            className="num text-[52px] font-extrabold leading-none tracking-[-0.045em] text-ink"
            data-testid="squat-earned"
          >
            {formatNumber(summary.earned)}
          </span>
          <span className="text-[26px] font-extrabold tracking-[-0.02em] text-ink">원</span>
        </div>
        <p className="mt-3 text-[14px] font-semibold text-subink">
          <span className="num">10개마다 {formatWon(state.rewardPer10)}</span> · {EXERCISE_COPY.rewardSource}
        </p>
        <p className="mt-1 text-[13px] font-medium text-muted" data-testid="squat-unit-note">
          {EXERCISE_COPY.unitNote}
        </p>
        <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-mint-soft px-3.5 py-1.5 text-[13px] font-bold text-mint-dark">
          <span>{EXERCISE_COPY.maxDailyLabel}</span>
          <span className="num text-[15px]" data-testid="squat-max-daily">
            {formatWon(summary.maxDailyReward)}
          </span>
        </p>
      </section>

      {/* 오늘 진행도 — {todayReps}/{capReps}개 · {todayEarned}/{maxDailyReward}원 */}
      <section className="card card-pad" data-testid="squat-progress-card">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
          <h2 className="section-title">오늘 진행도</h2>
          <span className="num text-[14px] font-extrabold text-ink" data-testid="squat-progress">
            {summary.reps}/{summary.capReps}개 · {formatNumber(summary.earned)}/{formatNumber(summary.maxDailyReward)}원
          </span>
        </div>
        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-100">
          <div
            className={`h-full rounded-full transition-all ${summary.capReached ? 'bg-warn' : 'cta-emerald'}`}
            style={{ width: `${Math.round(summary.capProgress * 100)}%` }}
          />
        </div>
        {summary.capReached ? (
          <div className="mt-3.5 rounded-2xl bg-warn-soft px-4 py-3" data-testid="squat-cap-reached">
            <p className="text-[15px] font-extrabold text-warn-dark">{EXERCISE_COPY.capReached}</p>
            <p className="mt-1 text-[13px] font-medium leading-relaxed text-subink">
              {EXERCISE_COPY.capReachedNote}
            </p>
          </div>
        ) : (
          <p className="mt-3 text-[13px] font-medium text-muted">
            하루 상한까지 <span className="num font-bold text-subink">{summary.repsToCap}개</span> 남았어요 · 다음{' '}
            <span className="num">{formatWon(state.rewardPer10)}</span>까지{' '}
            <span className="num font-bold text-subink">{summary.repsToNext}개</span>
          </p>
        )}
      </section>

      {/* 스쿼트 횟수 — 직접 눌러 세는 로컬 연습 기록 */}
      <section className="card card-pad">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">스쿼트 횟수</h2>
          <span className="num text-[13px] font-semibold text-muted">
            {state.reps}개 · {summary.doneSets}세트 인정
          </span>
        </div>

        <div className="mt-4 flex items-start gap-3 rounded-2xl bg-mint-pale px-4 py-3.5">
          <span
            aria-hidden="true"
            className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-mint-soft text-[15px] font-bold text-mint-dark"
          >
            ↑
          </span>
          <div className="min-w-0">
            <p className="text-[14px] font-bold leading-snug text-ink">{EXERCISE_COPY.setupCue}</p>
            <p className="mt-1 text-[13px] font-medium leading-relaxed text-muted">
              폰을 바닥에 세우고 2~3걸음 뒤로 물러나 머리부터 발끝까지 화면에 들어오게 서요.
            </p>
          </div>
        </div>

        <p
          className="mt-4 rounded-2xl bg-slate-50 px-4 py-3 text-[12px] font-medium leading-relaxed text-muted"
          data-testid="squat-manual-note"
        >
          <span className="font-bold text-subink">{EXERCISE_COPY.manualLead}</span> · {EXERCISE_COPY.manualNote}
        </p>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => addReps(1)}
            data-testid="squat-plus-1"
            className="flex min-h-[64px] flex-col items-center justify-center rounded-2xl border border-line bg-white px-2 text-center shadow-card transition hover:bg-slate-50 active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
          >
            <span className="num text-[20px] font-extrabold leading-none text-ink">+1개 기록</span>
            <span className="mt-1.5 text-[11px] font-medium text-muted">직접 세기 · 하나씩</span>
          </button>
          <button
            type="button"
            onClick={() => addReps(10)}
            data-testid="squat-plus-10"
            className="cta-emerald flex min-h-[64px] flex-col items-center justify-center rounded-2xl px-2 text-center shadow-mint transition active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
          >
            <span className="num text-[20px] font-extrabold leading-none">+10개 기록</span>
            <span className="mt-1.5 text-[11px] font-medium opacity-80">직접 세기 · 한 세트</span>
          </button>
        </div>

        <div className="mt-3 flex items-center justify-between gap-3">
          <span className="text-[13px] font-medium text-muted">
            오늘 <span className="num font-bold text-subink">{state.reps}개</span> 기록됨
            {summary.capReached
              ? ` (상한 ${summary.capReps}개${summary.extraReps > 0 ? ` · 연습 ${summary.extraReps}개` : ''})`
              : ''}
          </span>
          <button
            type="button"
            onClick={resetReps}
            data-testid="squat-reset"
            className="min-h-[44px] rounded-xl px-3 text-[13px] font-semibold text-muted underline decoration-slate-300 underline-offset-4 hover:text-ink"
          >
            초기화
          </button>
        </div>
      </section>

      {/* 보상 기준 · 하루 상한 — 바꾸는 즉시 하루 최대 금액이 실시간으로 바뀐다 */}
      <section className="card card-pad">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="section-title">보상 기준</h2>
          <span className="num text-[13px] font-semibold text-muted">
            10개당 {formatWon(state.rewardPer10)} · 하루 {state.dailyCapReps}개
          </span>
        </div>
        <p className="mt-1.5 text-[13px] font-medium text-muted">{EXERCISE_COPY.ruleLead}</p>

        <div className="mt-4 grid grid-cols-4 gap-2" role="group" aria-label="10개당 보상 금액">
          {SQUAT_REWARD_OPTIONS.map((opt) => {
            const active = state.rewardPer10 === opt;
            return (
              <button
                key={opt}
                type="button"
                aria-pressed={active}
                onClick={() => chooseReward(opt)}
                data-testid={`reward-${opt}`}
                className={`num min-h-[48px] rounded-full border px-2 text-[14px] font-bold transition ${
                  active
                    ? 'pill-active border-transparent shadow-mint'
                    : 'border-line bg-white text-subink hover:bg-slate-50'
                }`}
              >
                {opt}원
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
              min={10}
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

        {/* 실시간 최대 금액 안내 */}
        <div className="mt-4 rounded-2xl bg-mint-pale px-4 py-3.5" data-testid="squat-max-daily-card">
          <p className="num text-[12px] font-semibold text-mint-dark">
            10개당 {formatNumber(state.rewardPer10)}원 · 하루 최대 {state.dailyCapReps}개 →
          </p>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-1.5">
            <span className="text-[14px] font-bold text-subink">{EXERCISE_COPY.maxDailyLabel}</span>
            <span className="num text-[24px] font-extrabold leading-none tracking-[-0.02em] text-mint-dark">
              {formatWon(summary.maxDailyReward)}
            </span>
          </p>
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
