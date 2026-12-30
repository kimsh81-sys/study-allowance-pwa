import { useEffect, useState } from 'react';
import { toDateKey } from '../lib/format';
import {
  PARENT_SQUAT_DAILY_MAX_REPS,
  PARENT_SQUAT_POINTS_COPY,
  PARENT_SQUAT_STORAGE_KEY,
  addParentSquatReps,
  loadParentSquatState,
  parseParentSquatState,
  parentSquatProgressLine,
  resetParentSquatToday,
  saveParentSquatState,
  summarizeParentSquat,
  type ParentSquatState,
} from '../lib/parentSquatPoints';

function localStore(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/**
 * 부모 스쿼트 응원 포인트 — 10개당 10P · 하루 최대 100P(100개)
 * 부모 기본 화면(/parent/payouts) 하단에 컴팩트하게 배치한다.
 * 자녀 용돈 정산(현금)과 별도의 앱 응원 포인트이며 부모 기기 localStorage에만 저장한다.
 */
export function ParentSquatPointsCard() {
  const [state, setState] = useState<ParentSquatState>(() => loadParentSquatState(localStore(), toDateKey(new Date())));

  useEffect(() => {
    saveParentSquatState(localStore(), state);
  }, [state]);

  // 다른 탭에서 기록해도 같은 오늘 기록을 공유한다
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== PARENT_SQUAT_STORAGE_KEY) return;
      setState(parseParentSquatState(e.newValue, toDateKey(new Date())));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // 자정이 지나 앱으로 돌아오면 오늘 기록을 새로 시작한다 (지난 날 포인트는 누적에 유지)
  useEffect(() => {
    const syncToday = () => {
      const key = toDateKey(new Date());
      setState((prev) => (prev.dateKey === key ? prev : parseParentSquatState(JSON.stringify(prev), key)));
    };
    document.addEventListener('visibilitychange', syncToday);
    return () => document.removeEventListener('visibilitychange', syncToday);
  }, []);

  const todayKey = toDateKey(new Date());
  const summary = summarizeParentSquat(state, todayKey);

  const step = (delta: number) => setState((prev) => addParentSquatReps(prev, toDateKey(new Date()), delta));
  const reset = () => setState((prev) => resetParentSquatToday(prev, toDateKey(new Date())));

  return (
    <section className="card card-pad" data-testid="parent-squat-points">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <span className="inline-flex items-center rounded-full bg-mint-soft px-2.5 py-1 text-[11px] font-bold leading-none text-mint-dark">
            {PARENT_SQUAT_POINTS_COPY.badge}
          </span>
          <h2 className="section-title mt-2">{PARENT_SQUAT_POINTS_COPY.title}</h2>
          <p className="mt-1 text-[13px] font-semibold text-subink" data-testid="parent-squat-rule">
            {PARENT_SQUAT_POINTS_COPY.rule}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[11px] font-semibold text-muted">{PARENT_SQUAT_POINTS_COPY.totalLabel}</p>
          <p
            className="num mt-0.5 text-[22px] font-extrabold leading-none tracking-[-0.02em] text-mint-dark"
            data-testid="parent-squat-total"
          >
            {summary.totalPoints}P
          </p>
        </div>
      </div>

      <div className="mt-4 flex items-baseline justify-between gap-2">
        <span className="text-[13px] font-semibold text-muted">{PARENT_SQUAT_POINTS_COPY.progressLabel}</span>
        <span className="num text-[14px] font-extrabold text-ink" data-testid="parent-squat-progress">
          {parentSquatProgressLine(summary)}
        </span>
      </div>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full transition-all ${summary.capReached ? 'bg-warn' : 'cta-emerald'}`}
          style={{ width: `${Math.round(summary.capProgress * 100)}%` }}
        />
      </div>

      {summary.capReached ? (
        <p
          className="mt-3 rounded-2xl bg-mint-soft px-4 py-2.5 text-center text-[13px] font-bold text-mint-dark"
          data-testid="parent-squat-cap"
        >
          {PARENT_SQUAT_POINTS_COPY.capReached}
        </p>
      ) : (
        <p className="mt-2 text-[12px] font-medium text-muted">
          하루 상한까지 <span className="num font-bold text-subink">{summary.repsToCap}개</span> 남았어요 · 10개마다 10P
        </p>
      )}

      <div className="mt-3.5 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => step(10)}
          disabled={summary.reps >= PARENT_SQUAT_DAILY_MAX_REPS}
          data-testid="parent-squat-add"
          className={`flex min-h-[48px] items-center justify-center rounded-2xl px-3 text-[14px] font-extrabold transition ${
            summary.reps >= PARENT_SQUAT_DAILY_MAX_REPS
              ? 'bg-slate-100 text-muted'
              : 'cta-emerald shadow-mint active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50'
          }`}
        >
          {PARENT_SQUAT_POINTS_COPY.addLabel}
        </button>
        <button
          type="button"
          onClick={() => step(-10)}
          disabled={summary.reps === 0}
          data-testid="parent-squat-minus"
          className={`min-h-[48px] rounded-2xl border border-line bg-white px-3 text-[14px] font-bold text-subink transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50 ${
            summary.reps === 0 ? 'opacity-45' : ''
          }`}
        >
          {PARENT_SQUAT_POINTS_COPY.minusLabel}
        </button>
      </div>
      <button
        type="button"
        onClick={reset}
        disabled={summary.reps === 0}
        data-testid="parent-squat-reset"
        className={`mt-1.5 min-h-[40px] w-full rounded-xl px-3 text-[12px] font-semibold text-muted underline decoration-slate-300 underline-offset-4 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50 ${
          summary.reps === 0 ? 'opacity-45' : ''
        }`}
      >
        {PARENT_SQUAT_POINTS_COPY.resetLabel}
      </button>

      <p className="mt-2 text-[12px] font-medium leading-relaxed text-muted" data-testid="parent-squat-honest-note">
        {PARENT_SQUAT_POINTS_COPY.honestNote}
      </p>
    </section>
  );
}
