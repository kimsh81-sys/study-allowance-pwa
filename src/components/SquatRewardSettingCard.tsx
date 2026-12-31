import { useEffect, useState } from 'react';
import {
  EXERCISE_COPY,
  SQUAT_CAP_OPTIONS,
  SQUAT_MAX_DAILY_CAP_REPS,
  SQUAT_MAX_REWARD_PER_10,
  SQUAT_MIN_DAILY_CAP_REPS,
  SQUAT_REWARD_OPTIONS,
  formatSquatRewardRateLabel,
  formatSquatRulePreview,
  normalizeDailyCap,
  setSquatDailyCap,
  setSquatRewardPer10,
} from '../lib/exercise';
import { useSquatLocalState } from '../lib/useSquatLocalState';

/**
 * 부모 `규칙` (/parent/rules) — 미션(스쿼트) 보상 조건 설정 카드 (v2.0.9)
 * · v2.0.8까지 학생 `미션용` 화면에 있던 설정 UI를 그대로 부모 규칙으로 옮겼다.
 * · 학생 화면과 같은 localStorage 상태(`study-allowance-v2-squat-local`)를 써서
 *   단가·하루 상한을 바꾸면 학생 화면의 읽기 전용 기준 안내에 즉시 반영된다.
 * · 부모 `미션용` (/parent/mission)의 응원 포인트(10개당 10P · 하루 100P)와는 별개다.
 */
export function SquatRewardSettingCard() {
  const { state, applyToday, syncToken } = useSquatLocalState();
  const [rewardDraft, setRewardDraft] = useState<string>(() => String(state.rewardPer10));
  const [capDraft, setCapDraft] = useState<string>(() => String(state.dailyCapReps));

  // 다른 탭에서 설정이 바뀌면 입력 초안도 최신값으로 맞춘다
  useEffect(() => {
    setRewardDraft(String(state.rewardPer10));
    setCapDraft(String(state.dailyCapReps));
  }, [syncToken]); // eslint-disable-line react-hooks/exhaustive-deps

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
    <section className="card card-pad" data-testid="parent-mission-reward-card">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[13px] font-bold text-mint-dark">미션(스쿼트)</p>
          <h2 className="section-title mt-1">보상 조건</h2>
        </div>
        <span className="num shrink-0 pt-1 text-[13px] font-semibold text-muted" data-testid="squat-reward-rate">
          {formatSquatRewardRateLabel(state.rewardPer10, state.dailyCapReps)}
        </span>
      </div>
      <p className="mt-2 text-[13px] font-medium leading-relaxed text-muted">
        바꾸면 학생 화면에 바로 반영돼요.
      </p>

      {/* 10개당 금액 */}
      <div className="mt-5">
        <h3 className="text-[16px] font-bold text-ink">10개당 금액</h3>
        <div className="mt-3 grid grid-cols-5 gap-1.5" role="group" aria-label="10개당 보상 금액">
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
          <label htmlFor="parent-squat-reward" className="text-[13px] font-semibold text-subink">
            직접 입력 (10개당)
          </label>
          <div className="flex items-center gap-1.5">
            <input
              id="parent-squat-reward"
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
          <label htmlFor="parent-squat-cap" className="text-[13px] font-semibold text-subink">
            직접 입력 (하루 상한)
          </label>
          <div className="flex items-center gap-1.5">
            <input
              id="parent-squat-cap"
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
        className="mt-4 rounded-2xl bg-mint-pale px-4 py-3.5"
        data-testid="squat-max-daily-card"
      >
        <p className="text-[13px] font-bold text-mint-dark">실시간 최대 금액</p>
        <p className="num mt-1.5 text-[15px] font-extrabold leading-snug text-ink" data-testid="squat-rule-preview">
          {formatSquatRulePreview(state.rewardPer10, state.dailyCapReps)}
        </p>
      </div>
    </section>
  );
}
