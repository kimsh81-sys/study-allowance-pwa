import { useEffect, useState } from 'react';
import { GongbuyongMascot } from '../components/GongbuyongMascot';
import { SquatPosturePanel } from '../components/SquatPosturePanel';
import { toDateKey } from '../lib/format';
import {
  PARENT_SQUAT_DAILY_MAX_REPS,
  PARENT_SQUAT_POINTS_COPY,
  PARENT_SQUAT_STORAGE_KEY,
  addParentSquatReps,
  loadParentSquatState,
  parentSquatProgressLine,
  parseParentSquatState,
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
 * /parent/mission — 부모 `미션용` (v2.0.10 — 운동 머리끈 공룡 마스코트)
 * · 자녀 `미션용`(/child/mission)과 같은 스쿼트 자세 판독기 패널(SquatPosturePanel)을 쓴다.
 * · 보상 규칙: 10개당 10P · 하루 최대 100P(100개) — 앱 응원 포인트(현금 아님).
 *   자녀 용돈 정산과 별도의 포인트이며 부모 기기 localStorage에만 저장한다.
 * · v2.0.6: 자녀 미션용과 같은 구조 — 오늘 포인트·진행도·누적을 한 카드로 모으고,
 *   가운데 큼직한 `운동 시작` 메인 버튼(공유 SquatPosturePanel)을 둔다.
 */
export function ParentMissionPage() {
  const [state, setState] = useState<ParentSquatState>(() =>
    loadParentSquatState(localStore(), toDateKey(new Date())),
  );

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
  const copy = PARENT_SQUAT_POINTS_COPY;
  const atCap = summary.reps >= PARENT_SQUAT_DAILY_MAX_REPS;

  const step = (delta: number) => setState((prev) => addParentSquatReps(prev, toDateKey(new Date()), delta));
  const reset = () => setState((prev) => resetParentSquatToday(prev, toDateKey(new Date())));

  return (
    <div className="space-y-5">
      {/* 서비스 헤더 + 응원하는 전신 공룡 — 자녀 미션용과 같은 구조 */}
      <section className="flex items-start justify-between gap-3 px-1 pt-0.5">
        <div className="min-w-0">
          <p className="text-[13px] font-bold text-mint-dark">오늘의 미션</p>
          <h1 className="hero-title mt-1.5 text-[30px]">스쿼트</h1>
          <p className="mt-2 text-[14px] font-medium text-muted">
            오늘 <span className="num font-bold text-ink">{summary.reps}개</span> ·{' '}
            <span className="num font-bold text-ink">{summary.todayPoints}P</span>
          </p>
        </div>
        <GongbuyongMascot variant="workout" className="h-[84px] w-[84px] shrink-0" labelled />
      </section>

      {/* 한 박스에: 오늘 모은 응원 포인트(큰 숫자) + 진행도 + 누적 포인트 */}
      <section className="card card-pad" data-testid="parent-squat-progress-card">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
          <p className="text-[15px] font-semibold text-muted">{copy.todayLabel}</p>
          <span
            className="inline-flex items-center rounded-full bg-mint-soft px-3 py-1.5 text-[12px] font-bold leading-none text-mint-dark"
            data-testid="parent-squat-badge"
          >
            {copy.badge}
          </span>
        </div>
        <div className="mt-1.5 flex items-baseline gap-1.5">
          <span
            className="num text-[56px] font-extrabold leading-none tracking-[-0.045em] text-ink"
            data-testid="parent-squat-today"
          >
            {summary.todayPoints}
          </span>
          <span className="text-[28px] font-extrabold tracking-[-0.02em] text-ink">P</span>
        </div>
        <p className="mt-2.5 text-[14px] font-semibold text-subink" data-testid="parent-squat-rule">
          {copy.rule}
        </p>

        <div className="mt-5 border-t border-line pt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
            <h2 className="text-[15px] font-bold text-ink">{copy.progressLabel}</h2>
            <span className="num text-[15px] font-extrabold text-ink" data-testid="parent-squat-progress">
              {parentSquatProgressLine(summary)}
            </span>
          </div>
          <div className="mt-2.5 h-3 overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all ${summary.capReached ? 'bg-warn' : 'cta-emerald'}`}
              style={{ width: `${Math.round(summary.capProgress * 100)}%` }}
            />
          </div>
          {summary.capReached ? (
            <div className="mt-3.5 rounded-2xl bg-warn-soft px-4 py-3" data-testid="parent-squat-cap">
              <p className="text-[16px] font-extrabold text-warn-dark">{copy.capReached}</p>
            </div>
          ) : (
            <p className="mt-3 text-[14px] font-medium text-muted">
              하루 상한까지 <span className="num font-bold text-subink">{summary.repsToCap}개</span> 남았어요 ·{' '}
              {copy.capLeftNote}
            </p>
          )}
          <div className="mt-4 flex items-center justify-between gap-2 border-t border-line pt-4">
            <span className="text-[13px] font-semibold text-muted">{copy.totalLabel}</span>
            <span
              className="num text-[18px] font-extrabold tracking-[-0.02em] text-mint-dark"
              data-testid="parent-squat-total"
            >
              {summary.totalPoints}P
            </span>
          </div>
        </div>
      </section>

      {/* 스쿼트 자세 판독기 — 자녀 미션용과 같은 패널 */}
      <SquatPosturePanel
        prefix="parent-squat"
        reps={summary.reps}
        headerSummary={`${summary.reps}개 · ${summary.todayPoints}P`}
        recordedLabel={
          <>
            오늘 <span className="num font-bold text-subink">{summary.reps}개</span> 기록됨
            {summary.capReached ? ` (상한 ${PARENT_SQUAT_DAILY_MAX_REPS}개)` : ''}
          </>
        }
        addOneLabel={copy.addOneLabel}
        addTenLabel={copy.addLabel}
        minusLabel={copy.minusLabel}
        resetLabel={copy.resetLabel}
        addOneDisabled={atCap}
        addTenDisabled={atCap}
        minusDisabled={summary.reps === 0}
        resetDisabled={summary.reps === 0}
        onAddOne={() => step(1)}
        onAddTen={() => step(10)}
        onMinusTen={() => step(-10)}
        onReset={reset}
      />

    </div>
  );
}
