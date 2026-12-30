import { describe, expect, it } from 'vitest';
import {
  PARENT_SQUAT_DAILY_MAX_POINTS,
  PARENT_SQUAT_DAILY_MAX_REPS,
  PARENT_SQUAT_POINTS_COPY,
  PARENT_SQUAT_POINTS_PER_SET,
  PARENT_SQUAT_REPS_PER_SET,
  PARENT_SQUAT_STORAGE_KEY,
  addParentSquatReps,
  calcParentSquatPoints,
  createParentSquatState,
  loadParentSquatState,
  parentSquatProgressLine,
  parseParentSquatState,
  resetParentSquatToday,
  saveParentSquatState,
  summarizeParentSquat,
  type StorageLike,
} from '../src/lib/parentSquatPoints';
import { FORBIDDEN_CLAIMS, containsForbiddenClaim } from '../src/lib/onboarding';

const TODAY = '2026-12-31';

function memStorage(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

describe('v2.0.3 부모 스쿼트 응원 포인트 — 10개당 10P, 하루 최대 100P(100개)', () => {
  it('규칙 상수: 10개당 10P · 하루 최대 100개/100P', () => {
    expect(PARENT_SQUAT_REPS_PER_SET).toBe(10);
    expect(PARENT_SQUAT_POINTS_PER_SET).toBe(10);
    expect(PARENT_SQUAT_DAILY_MAX_REPS).toBe(100);
    expect(PARENT_SQUAT_DAILY_MAX_POINTS).toBe(100);
  });

  it('0~9개 → 0P, 10개 → 10P, 25개 → 20P, 100개 → 100P, 150개 → 100P(상한)', () => {
    for (let reps = 0; reps <= 9; reps += 1) expect(calcParentSquatPoints(reps)).toBe(0);
    expect(calcParentSquatPoints(10)).toBe(10);
    expect(calcParentSquatPoints(19)).toBe(10);
    expect(calcParentSquatPoints(20)).toBe(20);
    expect(calcParentSquatPoints(25)).toBe(20);
    expect(calcParentSquatPoints(99)).toBe(90);
    expect(calcParentSquatPoints(100)).toBe(100);
    expect(calcParentSquatPoints(110)).toBe(100);
    expect(calcParentSquatPoints(150)).toBe(100);
    // 잘못된 값 방어
    expect(calcParentSquatPoints(-30)).toBe(0);
    expect(calcParentSquatPoints(Number.NaN)).toBe(0);
  });

  it('+10개 기록·-10개·오늘 초기화와 100개 상한 유지', () => {
    let state = createParentSquatState(TODAY);
    state = addParentSquatReps(state, TODAY, 10);
    expect(summarizeParentSquat(state, TODAY)).toMatchObject({
      reps: 10,
      todayPoints: 10,
      totalPoints: 10,
      capReached: false,
      repsToCap: 90,
    });
    state = addParentSquatReps(state, TODAY, -10);
    expect(state.reps).toBe(0);
    state = addParentSquatReps(state, TODAY, -10);
    expect(state.reps).toBe(0); // 0 아래로 내려가지 않는다
    for (let i = 0; i < 12; i += 1) state = addParentSquatReps(state, TODAY, 10);
    expect(state.reps).toBe(100); // 100개에서 멈춘다
    expect(summarizeParentSquat(state, TODAY)).toMatchObject({
      reps: 100,
      todayPoints: 100,
      totalPoints: 100,
      capReached: true,
      repsToCap: 0,
      capProgress: 1,
    });
    expect(parentSquatProgressLine(summarizeParentSquat(state, TODAY))).toBe('100/100개 · 오늘 100/100P');
    state = resetParentSquatToday(state, TODAY);
    expect(state.reps).toBe(0);
    expect(summarizeParentSquat(state, TODAY).todayPoints).toBe(0);
  });

  it('날짜가 바뀌면 오늘 횟수는 0으로, 지난 날 포인트는 누적에 남는다', () => {
    let state = createParentSquatState('2026-12-30');
    for (let i = 0; i < 5; i += 1) state = addParentSquatReps(state, '2026-12-30', 10); // 50개 → 50P
    const next = parseParentSquatState(JSON.stringify(state), '2026-12-31');
    expect(next).toEqual({ dateKey: '2026-12-31', reps: 0, bankedPoints: 50 });
    const summary = summarizeParentSquat(next, '2026-12-31');
    expect(summary).toMatchObject({ reps: 0, todayPoints: 0, totalPoints: 50, capReached: false });
    const after = addParentSquatReps(next, '2026-12-31', 20);
    expect(summarizeParentSquat(after, '2026-12-31')).toMatchObject({
      reps: 20,
      todayPoints: 20,
      totalPoints: 70,
    });
    // 오늘 초기화는 오늘 기록만 지우고 지난 날 누적은 유지한다
    const reset = resetParentSquatToday(after, '2026-12-31');
    expect(reset).toEqual({ dateKey: '2026-12-31', reps: 0, bankedPoints: 50 });
    expect(summarizeParentSquat(reset, '2026-12-31').totalPoints).toBe(50);
  });

  it('localStorage 저장·로드 라운드트립과 잘못된 값 방어', () => {
    const storage = memStorage();
    const state = addParentSquatReps(createParentSquatState(TODAY), TODAY, 30);
    saveParentSquatState(storage, state);
    expect(PARENT_SQUAT_STORAGE_KEY in storage.data).toBe(true);
    expect(loadParentSquatState(storage, TODAY)).toEqual(state);
    expect(parseParentSquatState('{broken', TODAY)).toEqual({ dateKey: TODAY, reps: 0, bankedPoints: 0 });
    expect(parseParentSquatState(JSON.stringify({ dateKey: TODAY, reps: -10, bankedPoints: -5 }), TODAY)).toEqual({
      dateKey: TODAY,
      reps: 0,
      bankedPoints: 0,
    });
  });

  it('문구: 규칙·짧은 배지·과장/현금 오해 문구 없음', () => {
    expect(PARENT_SQUAT_POINTS_COPY.title).toBe('부모 스쿼트 응원 포인트');
    expect(PARENT_SQUAT_POINTS_COPY.rule).toBe('10개당 10P · 하루 최대 100P (100개)');
    expect(PARENT_SQUAT_POINTS_COPY.capReached).toBe('오늘 포인트 적립 완료 · 100/100P');
    expect(PARENT_SQUAT_POINTS_COPY.badge).toBe('응원 포인트');
    expect(PARENT_SQUAT_POINTS_COPY).not.toHaveProperty('honestNote');
    expect(PARENT_SQUAT_POINTS_COPY).not.toHaveProperty('photoNote');
    expect(PARENT_SQUAT_POINTS_COPY).not.toHaveProperty('localNote');
    const all = Object.values(PARENT_SQUAT_POINTS_COPY).join('\n');
    expect(containsForbiddenClaim(all)).toBe(false);
    expect(FORBIDDEN_CLAIMS).toContain('이의제기');
    expect(all).not.toMatch(/상품권|자동\s*현금|자동\s*지급|자동\s*이체|금감원|정부\s*보증|원천\s*차단|100\s*%\s*(자동|정확)/);
  });
});
