import { useEffect, useState } from 'react';
import { GongbuyongMascot } from '../components/GongbuyongMascot';
import { toDateKey, formatNumber, formatWon } from '../lib/format';
import {
  DEFAULT_SQUAT_REWARD_PER_10,
  EXERCISE_COPY,
  EXERCISE_LOCAL_STORAGE_KEY,
  SQUAT_MAX_REWARD_PER_10,
  SQUAT_REWARD_OPTIONS,
  parseSquatLocalState,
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
    return { dateKey: todayKey, reps: 0, rewardPer10: DEFAULT_SQUAT_REWARD_PER_10 };
  }
}

/**
 * /child/mission — 미션용 (`미션하면 용돈줌`)
 * 현재 미션은 스쿼트 하나뿐이다. 폰을 세워 두고 횟수를 로컬로 세며,
 * 보상은 10개당 금액(기본 예시 100원, 변경 가능)으로 계산한다 — 실제 지급은 부모 확인 후 수동 송금.
 */
export function ChildMissionPage() {
  const todayKey = toDateKey(new Date());
  const [state, setState] = useState<SquatLocalState>(() => readLocal(todayKey));
  const [rewardDraft, setRewardDraft] = useState<string>(() => String(readLocal(todayKey).rewardPer10));

  useEffect(() => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(EXERCISE_LOCAL_STORAGE_KEY, JSON.stringify(state));
      }
    } catch {
      // 저장 실패해도 이번 기록은 화면에 남는다
    }
  }, [state]);

  const summary = summarizeSquat(state.reps, state.rewardPer10);

  const chooseReward = (amount: number) => {
    setState((prev) => setSquatRewardPer10(prev, amount));
    setRewardDraft(String(amount));
  };

  const handleRewardDraft = (raw: string) => {
    setRewardDraft(raw);
    const n = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(n) && n > 0) {
      setState((prev) => setSquatRewardPer10(prev, Math.min(SQUAT_MAX_REWARD_PER_10, Math.round(n))));
    }
  };

  const addReps = (delta: number) => setState((prev) => stepSquatReps(prev, delta));
  const resetReps = () => setState((prev) => ({ ...prev, reps: 0 }));

  return (
    <div className="space-y-5">
      {/* 서비스 헤더 + 응원하는 전신 공룡 */}
      <section className="flex items-start justify-between gap-3 px-1 pt-0.5">
        <div className="min-w-0">
          <p className="text-[13px] font-bold text-mint-dark">오늘의 미션</p>
          <h1 className="hero-title mt-1.5 text-[30px]">{EXERCISE_COPY.title}</h1>
          <p className="mt-2 text-[14px] font-medium text-muted">
            오늘 <span className="num font-bold text-ink">{summary.reps}개</span> · {summary.doneSets}세트 완료
          </p>
        </div>
        <GongbuyongMascot variant="goal" className="h-[84px] w-[84px] shrink-0" labelled />
      </section>

      {/* 오늘 쌓은 운동 용돈 */}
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
        <p className="mt-1 text-[13px] font-medium text-muted">
          다음 <span className="num">{formatWon(state.rewardPer10)}</span>까지{' '}
          <span className="num font-bold text-subink">{summary.repsToNext}개</span>
        </p>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
          <div
            className="cta-emerald h-full rounded-full transition-all"
            style={{ width: `${Math.round(summary.setProgress * 100)}%` }}
          />
        </div>
      </section>

      {/* 스쿼트 횟수 — 폰을 세워 두고 세는 로컬 MVP */}
      <section className="card card-pad">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">스쿼트 횟수</h2>
          <span className="num text-[13px] font-semibold text-muted">
            {state.reps}개 · {summary.doneSets}세트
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

        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => addReps(1)}
            data-testid="squat-plus-1"
            className="flex min-h-[64px] flex-col items-center justify-center rounded-2xl border border-line bg-white shadow-card transition hover:bg-slate-50 active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
          >
            <span className="num text-[22px] font-extrabold leading-none text-ink">+1개</span>
            <span className="mt-1.5 text-[12px] font-medium text-muted">하나씩 셀 때</span>
          </button>
          <button
            type="button"
            onClick={() => addReps(10)}
            data-testid="squat-plus-10"
            className="cta-emerald flex min-h-[64px] flex-col items-center justify-center rounded-2xl shadow-mint transition active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
          >
            <span className="num text-[22px] font-extrabold leading-none">+10개</span>
            <span className="mt-1.5 text-[12px] font-medium opacity-80">한 세트 끝나면</span>
          </button>
        </div>

        <div className="mt-3 flex items-center justify-between gap-3">
          <span className="text-[13px] font-medium text-muted">
            오늘 <span className="num font-bold text-subink">{state.reps}개</span> 기록됨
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

      {/* 보상 기준 — 기본 예시일 뿐, 바꿀 수 있다 */}
      <section className="card card-pad">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="section-title">보상 기준</h2>
          <span className="num text-[13px] font-semibold text-muted">10개 = {formatWon(state.rewardPer10)}</span>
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
