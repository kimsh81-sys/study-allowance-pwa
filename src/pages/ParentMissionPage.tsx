import { useEffect, useState } from 'react';
import { GongbuyongMascot } from '../components/GongbuyongMascot';
import { QuoteBanner } from '../components/QuoteBanner';
import { SquatPosturePanel } from '../components/SquatPosturePanel';
import { useAppState } from '../data/mockStore';
import { toDateKey } from '../lib/format';
import {
  PARENT_MISSION_COPY,
  PARENT_SQUAT_DAILY_MAX_POINTS,
  PARENT_SQUAT_DAILY_MAX_REPS,
  PARENT_SQUAT_POINTS_COPY,
  PARENT_SQUAT_STORAGE_KEY,
  addParentSquatReps,
  loadParentSquatState,
  parseParentSquatState,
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
 * /parent/mission — 부모 `미션용` (v2.0.11 — 대기 화면 다이어트)
 * · 자녀 `미션용`(/child/mission)과 같은 스쿼트 자세 판독기 패널(SquatPosturePanel)을 쓴다.
 * · 보상 규칙: 10개당 10P · 하루 최대 100P(100개) — 앱 응원 포인트(현금 아님).
 *   자녀 용돈 정산과 별도의 포인트이며 부모 기기 localStorage에만 저장한다.
 * · v2.0.11: 상단 카드는 `오늘 모은 응원 포인트`·큰 P·`오늘 N개` 뱃지만 남겼다. 진행도 그래프·오늘 진행도·
 *   남은 개수 문구를 걷어내고, 적용 기준·누적 포인트는 `운동 시작` 카드 아래 안내 카드로 내렸다.
 *   `{reps} / 100개`(필요시 `· {todayPoints} / 100P`)는 운동 실행 화면 안에 보여 준다.
 * · v2.0.15: 수동 기록 UI 제거 — 스쿼트 횟수는 카메라 자동 인식으로만 올라간다.
 * · v2.0.25: 헤더 문구를 `나의 건강을 위한 스쿼트! 포인트선물` 로 교체(자녀 문구는 유지),
 *   주요 탭 공통 명언 배너(QuoteBanner)를 맨 위에 노출한다.
 */
export function ParentMissionPage() {
  const appState = useAppState();
  const parentMember = appState.members.find((m) => m.role === 'parent');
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

  // 카메라 자동 인식이 스쿼트 1회를 셀 때마다 오늘 횟수에 +1
  const addOne = () => setState((prev) => addParentSquatReps(prev, toDateKey(new Date()), 1));

  return (
    <div className="space-y-5">
      {/* 서비스 헤더 + 응원하는 전신 공룡 — v2.0.25 부모 문구 `나의 건강을 위한 스쿼트! 포인트선물` */}
      <section className="flex items-start justify-between gap-3 px-1 pt-0.5" data-testid="parent-mission-header">
        <div className="min-w-0">
          <p
            className="text-[15px] font-extrabold leading-snug tracking-[-0.02em] text-mint-dark break-keep"
            data-testid="parent-mission-lead"
          >
            {PARENT_MISSION_COPY.lead}
          </p>
          <h1 className="hero-title mt-1 text-[34px] break-keep" data-testid="parent-mission-title">
            {PARENT_MISSION_COPY.title}
          </h1>
        </div>
        <GongbuyongMascot variant="workout" className="h-[84px] w-[84px] shrink-0" labelled />
      </section>

      {/* v2.0.25 — 주요 탭 공통 명언 배너 (정산서와 같은 부모용 풀) */}
      <QuoteBanner
        audience="parent"
        ownerId={parentMember?.id ?? 'parent'}
        testId="quote-banner-parent-mission"
      />

      {/* 상단 카드 — 오늘 모은 응원 포인트 + 큰 P + 오늘 N개 뱃지만 (v2.0.11 다이어트) */}
      <section className="card card-pad" data-testid="parent-squat-progress-card">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
          <p className="text-[15px] font-semibold text-muted">{copy.todayLabel}</p>
          <span
            className="num inline-flex items-center rounded-full bg-mint-soft px-3 py-1.5 text-[12px] font-bold leading-none text-mint-dark"
            data-testid="parent-squat-badge"
          >
            오늘 {summary.reps}개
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
      </section>

      {/* 스쿼트 자세 판독기 — 자녀 미션용과 같은 패널
          v2.0.11: 실행 중 화면 안에 {reps} / 100개 · {todayPoints} / 100P 표시를 넣는다 */}
      <SquatPosturePanel
        prefix="parent-squat"
        reps={summary.reps}
        capReps={PARENT_SQUAT_DAILY_MAX_REPS}
        activeProgressNote={`${summary.todayPoints} / ${PARENT_SQUAT_DAILY_MAX_POINTS}P`}
        headerSummary={`${summary.reps}개 · ${summary.todayPoints}P`}
        onCount={addOne}
      />

      {/* 적용 기관 · 누적 포인트 — 운동 시작 카드 아래 읽기 전용 안내 카드 */}
      <section className="card px-5 py-4" data-testid="parent-squat-rule-card">
        <p
          className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] font-semibold text-subink"
          data-testid="parent-squat-rule"
        >
          <span className="font-medium text-muted">적용 기준</span>
          <span aria-hidden="true" className="h-1 w-1 rounded-full bg-slate-300" />
          <span className="num">{copy.rule}</span>
        </p>
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <span className="text-[13px] font-semibold text-muted">{copy.totalLabel}</span>
          <span
            className="num text-[16px] font-extrabold tracking-[-0.02em] text-mint-dark"
            data-testid="parent-squat-total"
          >
            {summary.totalPoints}P
          </span>
        </div>
        {summary.capReached && (
          <div className="mt-3 rounded-2xl bg-warn-soft px-4 py-3" data-testid="parent-squat-cap">
            <p className="text-[16px] font-extrabold text-warn-dark">{copy.capReached}</p>
          </div>
        )}
      </section>

    </div>
  );
}
