import { describe, expect, it } from 'vitest';
// @ts-expect-error -- @types/node 미설치(번들 의존성 없음). 테스트 런타임(vitest/node)에는 Node 내장 모듈이 있다
import { readFileSync } from 'node:fs';
import {
  CAP_NONE_STATE_TEXT,
  CAP_SECTION_LABEL,
  DEFAULT_GRADE_BAND_ID,
  DEFAULT_MONTHLY_CAP,
  DEFAULT_WEEKLY_CAP,
  GRADE_BANDS,
  GRADE_GUIDE_NOTE,
  MONTHLY_CAP_CHIPS,
  RATE_MAX,
  RATE_MIN,
  RATE_STEP,
  WEEKLY_CAP_CHIPS,
  capPercent,
  clampCap,
  clampRatePerHour,
  formatCapProgress,
  formatCapState,
  formatPerMinuteLine,
  getGradeBand,
  gradeGuideLine,
  isCapUnlimited,
  isGradeBandId,
  perMinuteAmount,
  stepRatePerHour,
} from '../src/lib/allowancePresets';
import { applyCaps, calcSessionAmount, decideSessionCredit } from '../src/lib/points';
import { getAppState } from '../src/data/mockStore';
import { formatRuleValue } from '../src/lib/format';

const read = (path: string): string => readFileSync(path, 'utf8');

describe('v2.0.14 학년별 추천 시간당 용돈 — 프리셋 4종', () => {
  it('학년 구간은 초등 저/초등 고/중등/고등 4종이고 권장 평균·추천 칩이 스펙과 같다', () => {
    expect(GRADE_BANDS.map((b) => b.label)).toEqual(['초등 저', '초등 고', '중등', '고등']);
    expect(GRADE_BANDS.map((b) => b.grades)).toEqual(['초1~3', '초4~6', '중1~3', '고1~3']);
    expect(GRADE_BANDS.map((b) => b.avgPerHour)).toEqual([1500, 2000, 3000, 4000]);
    expect(GRADE_BANDS.map((b) => b.quickChips)).toEqual([
      [1000, 1500, 2000, 3000],
      [1500, 2000, 2500, 3000],
      [2000, 3000, 4000, 5000],
      [3000, 4000, 5000, 6000],
    ]);
    // 기본 선택은 중등(기존 3,000원 기본 단가와 호환)
    expect(DEFAULT_GRADE_BAND_ID).toBe('middle');
    expect(getGradeBand(DEFAULT_GRADE_BAND_ID).avgPerHour).toBe(3000);
    expect(isGradeBandId('middle')).toBe(true);
    expect(isGradeBandId('college')).toBe(false);
  });

  it('학년을 고르면 한 줄 안내가 그 학년 권장 평균을 보여 준다', () => {
    expect(gradeGuideLine('elem_low')).toBe('초등 저 권장 평균 · 시간당 1,500원');
    expect(gradeGuideLine('elem_high')).toBe('초등 고 권장 평균 · 시간당 2,000원');
    expect(gradeGuideLine('middle')).toBe('중등 권장 평균 · 시간당 3,000원');
    expect(gradeGuideLine('high')).toBe('고등 권장 평균 · 시간당 4,000원');
    // 정직한 근거 표기 — 과장된 '전국 통계' 문구는 없다
    expect(GRADE_GUIDE_NOTE).toBe('참고 예시');
    expect(gradeGuideLine('middle')).not.toContain('통계');
  });
});

describe('v2.0.14 ±100원 스텝 · 직접 입력 클램프 · 1분마다 금액', () => {
  it('±100원 스텝은 경계(100원·50,000원)를 넘지 않는다', () => {
    expect(RATE_STEP).toBe(100);
    expect(RATE_MIN).toBe(100);
    expect(RATE_MAX).toBe(50000);
    expect(stepRatePerHour(3000, 1)).toBe(3100);
    expect(stepRatePerHour(3000, -1)).toBe(2900);
    expect(stepRatePerHour(100, -1)).toBe(100);
    expect(stepRatePerHour(50000, 1)).toBe(50000);
  });

  it('직접 입력은 100~50,000원 안으로 안전하게 클램프된다', () => {
    expect(clampRatePerHour(3000)).toBe(3000);
    expect(clampRatePerHour(0)).toBe(100);
    expect(clampRatePerHour(-500)).toBe(100);
    expect(clampRatePerHour(999999)).toBe(50000);
    expect(clampRatePerHour(Number.NaN)).toBe(100);
    expect(clampRatePerHour(3050.6)).toBe(3051);
  });

  it('1분마다 금액은 학생 화면 표시(Math.round(rate/60))와 같은 값이다', () => {
    expect(perMinuteAmount(3000)).toBe(50);
    expect(formatPerMinuteLine(3000)).toBe('1분마다 50원');
    expect(formatPerMinuteLine(1500)).toBe('1분마다 25원');
    expect(formatPerMinuteLine(4000)).toBe('1분마다 67원');
    expect(formatPerMinuteLine(6000)).toBe('1분마다 100원');
  });
});

describe('v2.0.14 주·월 상한 기본 없음(무제한)', () => {
  it('기본 상한은 0(없음)이고 mockStore 초기 규칙도 주·월 상한이 없다', () => {
    expect(DEFAULT_WEEKLY_CAP).toBe(0);
    expect(DEFAULT_MONTHLY_CAP).toBe(0);
    expect(isCapUnlimited(0)).toBe(true);
    expect(isCapUnlimited(-1)).toBe(true);
    expect(isCapUnlimited(Number.NaN)).toBe(true);
    expect(isCapUnlimited(15000)).toBe(false);
    const rules = getAppState().rules;
    expect(rules.weekly_cap).toBe(0);
    expect(rules.monthly_cap).toBe(0);
    expect(rules.rate_per_hour).toBe(3000);
  });

  it('상한이 없으면(0) 적립액을 절대 자르지 않는다 — 아무리 공부해도 전액 적립', () => {
    const oneHour = calcSessionAmount(3600, 3000);
    expect(oneHour).toBe(3000);
    const r = applyCaps(oneHour, 0, 0, 0, 0);
    expect(r.creditedAmount).toBe(3000);
    expect(r.cappedAmount).toBe(0);
    expect(r.capHit).toBeNull();
    // 이미 많이 적립된 뒤에도 그대로
    const big = applyCaps(oneHour, 500000, 2000000, 0, 0);
    expect(big.creditedAmount).toBe(3000);
    expect(big.cappedAmount).toBe(0);
    // 10시간·100시간도 그대로
    const long = applyCaps(calcSessionAmount(360000, 3000), 0, 0, 0, 0);
    expect(long.creditedAmount).toBe(300000);
    expect(long.cappedAmount).toBe(0);
  });

  it('decideSessionCredit: 상한이 없으면 10시간 공부도 전액 confirmed/pending 으로 적립', () => {
    const good = decideSessionCredit({
      activeSeconds: 36000,
      ratePerHour: 3000,
      weekUsed: 0,
      monthUsed: 0,
      weeklyCap: 0,
      monthlyCap: 0,
      confidence: 'good',
    });
    expect(good.rawAmount).toBe(30000);
    expect(good.creditedAmount).toBe(30000);
    expect(good.cappedAmount).toBe(0);
    expect(good.capHit).toBeNull();
    expect(good.bucket).toBe('confirmed');

    const review = decideSessionCredit({
      activeSeconds: 36000,
      ratePerHour: 3000,
      weekUsed: 0,
      monthUsed: 0,
      weeklyCap: 0,
      monthlyCap: 0,
      confidence: 'needs_review',
    });
    expect(review.creditedAmount).toBe(30000);
    expect(review.bucket).toBe('pending');
  });

  it('주 상한만 설정하면 주 상한에서, 월 상한만 설정하면 월 상한에서 자른다', () => {
    const w = applyCaps(5000, 8000, 0, 10000, 0);
    expect(w.creditedAmount).toBe(2000);
    expect(w.cappedAmount).toBe(3000);
    expect(w.capHit).toBe('weekly');

    const m = applyCaps(5000, 0, 198000, 0, 200000);
    expect(m.creditedAmount).toBe(2000);
    expect(m.cappedAmount).toBe(3000);
    expect(m.capHit).toBe('monthly');
  });

  it('주·월 상한을 둘 다 설정하면 더 빡빡한 쪽에서 멈춘다 (기존 동작 유지)', () => {
    const weekFirst = applyCaps(2000, 14000, 20000, 15000, 50000);
    expect(weekFirst.creditedAmount).toBe(1000);
    expect(weekFirst.capHit).toBe('weekly');
    const monthFirst = applyCaps(2000, 0, 49500, 15000, 50000);
    expect(monthFirst.creditedAmount).toBe(500);
    expect(monthFirst.capHit).toBe('monthly');
    const exhausted = applyCaps(2000, 15000, 50000, 15000, 50000);
    expect(exhausted.creditedAmount).toBe(0);
    expect(exhausted.cappedAmount).toBe(2000);
  });

  it('상한 직접 입력 클램프: 비우거나 0이면 없음(0), 상한 칩 목록은 스펙과 같다', () => {
    expect(clampCap(0)).toBe(0);
    expect(clampCap(-100)).toBe(0);
    expect(clampCap(Number.NaN)).toBe(0);
    expect(clampCap(15000)).toBe(15000);
    expect(clampCap(999999999)).toBe(10_000_000);
    expect(WEEKLY_CAP_CHIPS.map((c) => c.value)).toEqual([0, 10000, 20000, 30000, 50000]);
    expect(WEEKLY_CAP_CHIPS.map((c) => c.label)).toEqual(['없음', '1만원', '2만원', '3만원', '5만원']);
    expect(MONTHLY_CAP_CHIPS.map((c) => c.value)).toEqual([0, 50000, 100000, 150000, 200000]);
    expect(MONTHLY_CAP_CHIPS.map((c) => c.label)).toEqual(['없음', '5만원', '10만원', '15만원', '20만원']);
  });

  it('상한 상태 문구: 모두 없으면 "현재 제한 없음", 설정하면 주/월 금액 요약', () => {
    expect(CAP_SECTION_LABEL).toBe('상한 걸기 (선택)');
    expect(CAP_NONE_STATE_TEXT).toBe('현재 제한 없음');
    expect(formatCapState(0, 0)).toBe('현재 제한 없음');
    expect(formatCapState(10000, 0)).toBe('주 1만원');
    expect(formatCapState(0, 50000)).toBe('월 5만원');
    expect(formatCapState(10000, 50000)).toBe('주 1만원 · 월 5만원');
    expect(formatCapState(12000, 100000)).toBe('주 12,000원 · 월 10만원');
  });

  it('학생·부모 화면 한도 표시: 상한 없으면 "제한 없음", 설정하면 금액과 게이지 퍼센트', () => {
    expect(formatCapProgress(1250, 15000)).toBe('1,250원 / 15,000원');
    expect(formatCapProgress(1250, 0)).toBe('1,250원 / 제한 없음');
    expect(capPercent(7500, 15000)).toBe(50);
    expect(capPercent(1250, 0)).toBe(0);
    expect(capPercent(99999, 15000)).toBe(100);
  });

  it('규칙 변경 이력에서 상한 0 은 "없음"으로 보인다', () => {
    expect(formatRuleValue('weekly_cap', '0')).toBe('없음');
    expect(formatRuleValue('monthly_cap', '0')).toBe('없음');
    expect(formatRuleValue('weekly_cap', '15000')).toBe('15,000원');
  });
});

describe('v2.0.14 부모 /parent/rules 화면 — 학년 선택 · 시간당 용돈 · 접힌 상한', () => {
  const page = read('src/pages/ParentRulesPage.tsx');

  it('학년 선택 4칩 · 평균 안내 한 줄 · 적용 버튼이 있다', () => {
    expect(page).toContain('data-testid="grade-band-section"');
    expect(page).toContain('GRADE_BANDS.map');
    expect(page).toContain('data-testid={`grade-band-${band.id}`}');
    expect(page).toContain('gradeGuideLine(gradeBandId)');
    expect(page).toContain('GRADE_GUIDE_NOTE');
    expect(page).toContain('data-testid="grade-apply-avg"');
    expect(page).toContain('학생 학년');
  });

  it('시간당 용돈: 큰 금액 · 1분마다 · ±100원 스텝 · 직접 입력 · 추천 금액 칩', () => {
    expect(page).toContain('data-testid="rate-headline"');
    expect(page).toContain('data-testid="rate-per-minute"');
    expect(page).toContain('formatPerMinuteLine(ratePerHour)');
    expect(page).toContain('data-testid="rate-step-down"');
    expect(page).toContain('data-testid="rate-step-up"');
    expect(page).toContain('stepRatePerHour(ratePerHour, -1)');
    expect(page).toContain('stepRatePerHour(ratePerHour, 1)');
    expect(page).toContain('data-testid="rate-input"');
    expect(page).toContain('data-testid={`rate-chip-${chip}`}');
    expect(page).toContain('gradeBand.quickChips.map');
    expect(page).toContain('clampRatePerHour');
    expect(page).toContain('updateRules({ rate_per_hour: value }');
  });

  it('상한 영역은 details 로 기본 접혀 있고(open 속성 없음) 카드 맨 아래 · 토글 뒤에 있다', () => {
    // <details ...> 에 open 이 붙어 있지 않다 = 기본 접힘
    const detailsTag = page.match(/<details[\s\S]*?>/)?.[0] ?? '';
    expect(detailsTag).toContain('data-testid="cap-section"');
    expect(detailsTag).not.toMatch(/\sopen(=|\s|>)/);
    expect(page).toContain('<summary');
    expect(page).toContain('data-testid="cap-toggle"');

    // 순서: 학년 선택 → 시간당 용돈 → 송금 주기 → PC 인강/스냅샷 토글 → 상한(접힘) → 저장 버튼
    const idx = (s: string) => page.indexOf(s);
    expect(idx('data-testid="grade-band-section"')).toBeGreaterThan(-1);
    expect(idx('data-testid="rate-section"')).toBeGreaterThan(idx('data-testid="grade-band-section"'));
    expect(idx('data-testid="cap-section"')).toBeGreaterThan(idx('data-testid="rate-section"'));
    expect(idx('data-testid="cap-section"')).toBeGreaterThan(idx('testId="rule-snapshot-toggle"'));
    expect(idx('data-testid="cap-section"')).toBeLessThan(idx('data-testid="save-rules"'));
    // 상한 입력칸은 접힌 details 안에만 있다 (rate-section 안에 없다)
    const rateSection = page.slice(idx('data-testid="rate-section"'), idx('송금 주기'));
    expect(rateSection).not.toContain('weekly-cap');
    expect(rateSection).not.toContain('monthly-cap');
  });

  it('접힌 라벨 · 펼친 상한 칩/직접 입력칸이 스펙 문구와 testid 를 갖는다', () => {
    expect(page).toContain('{CAP_SECTION_LABEL}');
    expect(page).toContain('{capStateText}');
    expect(page).toContain('formatCapState(weeklyCap, monthlyCap)');
    expect(page).toContain('WEEKLY_CAP_CHIPS.map');
    expect(page).toContain('MONTHLY_CAP_CHIPS.map');
    expect(page).toContain('data-testid={`weekly-cap-chip-${chip.value}`}');
    expect(page).toContain('data-testid={`monthly-cap-chip-${chip.value}`}');
    expect(page).toContain('data-testid="weekly-cap-input"');
    expect(page).toContain('data-testid="monthly-cap-input"');
    expect(page).toContain('placeholder="없음"');
    expect(page).toContain('data-testid="cap-summary-state"');
  });

  it('학생 공부 화면은 상한 없음일 때 "제한 없음"으로 보이고 자동 적립 경로가 rate_per_hour 를 그대로 읽는다', () => {
    const child = read('src/pages/ChildStudyPage.tsx');
    expect(child).toContain('formatCapProgress(usage.weekUsed, rules.weekly_cap)');
    expect(child).toContain('formatCapProgress(usage.monthUsed, rules.monthly_cap)');
    expect(child).toContain('formatStudyRewardRule(rules.rate_per_hour)');
    const ledger = read('src/pages/ParentLedgerPage.tsx');
    expect(ledger).toContain('formatCapProgress(usage.weekUsed, state.rules.weekly_cap)');
    const session = read('src/components/StudySessionView.tsx');
    expect(session).toContain("'주 상한 없음'");
    const store = read('src/data/mockStore.ts');
    expect(store).toContain('ratePerHour: rules.rate_per_hour');
    // 상한 없음(둘 다 0)일 때는 월≥주 검증을 건너뛴다
    expect(store).toContain('nextRules.weekly_cap > 0 && nextRules.monthly_cap > 0 && nextRules.monthly_cap < nextRules.weekly_cap');
  });
});
