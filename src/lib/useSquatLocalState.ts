import { useCallback, useEffect, useState } from 'react';
import { toDateKey } from './format';
import {
  DEFAULT_DAILY_CAP_REPS,
  DEFAULT_SQUAT_REWARD_PER_10,
  EXERCISE_LOCAL_STORAGE_KEY,
  parseSquatLocalState,
  type SquatLocalState,
} from './exercise';

/** localStorage에서 오늘의 스쿼트 기록·부모 설정값을 읽는다 */
export function readSquatLocalState(todayKey: string = toDateKey(new Date())): SquatLocalState {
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
 * 스쿼트 로컬 상태 공유 훅 — 자녀 `미션용` 화면과 부모 `규칙` 화면이 같은
 * localStorage 키(`study-allowance-v2-squat-local`)를 사용해 단가·하루 상한을 즉시 동기화한다.
 * · 학생 화면은 기록(횟수)만 바꾸고, 부모 규칙 화면은 설정값만 바꾼다.
 * · 다른 탭에서 바뀐 값은 storage 이벤트로 즉시 반영한다.
 */
export function useSquatLocalState() {
  const [state, setState] = useState<SquatLocalState>(() => readSquatLocalState());
  /** 다른 탭/날짜 변경으로 상태가 다시 읽힐 때마다 증가 — 입력 초안을 최신 설정값으로 맞추는 데 쓴다 */
  const [syncToken, setSyncToken] = useState(0);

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

  // 다른 탭에서 기록·설정을 바꿔도 같은 하루 누적과 설정을 공유한다
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== EXERCISE_LOCAL_STORAGE_KEY) return;
      setState(parseSquatLocalState(e.newValue, toDateKey(new Date())));
      setSyncToken((n) => n + 1);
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

  /** 오늘 횟수만 0으로 초기화 (설정값은 유지) */
  const resetToday = useCallback(() => {
    setState((prev) => ({ ...prev, dateKey: toDateKey(new Date()), reps: 0 }));
  }, []);

  return { state, applyToday, resetToday, syncToken };
}
