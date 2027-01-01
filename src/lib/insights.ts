// 홈 · 정산서용 파생 지표 — 전부 기존 mock 상태(세션·원장·증빙)에서 계산한다.
// 새 가짜 숫자를 만들지 않고, 있는 기록만으로 주간 막대 · 과목 분류 · 정산 요약을 만든다.

import type { LedgerEntry, StudyProof, StudySession } from '../types/v18';
import { addDays, sessionNets, startOfDay, startOfWeek } from './points';
import { toDateKey } from './format';

// ---------------------------------------------------------------------------
// 과목 (자녀 홈 선택 · 정산서 분류)
// ---------------------------------------------------------------------------
export type SubjectKey = '수학' | '영어' | '국어' | '자율';
export const SUBJECTS: SubjectKey[] = ['수학', '영어', '국어', '자율'];
export const SUBJECT_STORAGE_KEY = 'study-allowance-v2-subject';

export function parseSubject(raw: string | null | undefined): SubjectKey {
  return SUBJECTS.includes(raw as SubjectKey) ? (raw as SubjectKey) : '수학';
}

/**
 * 세션의 과목 분류 — mock 증빙 문구/사진 이름에서 추정하고, 단서가 없으면 '자율'로 둔다.
 * (세션 스키마에 과목 필드가 아직 없어서 정산서 분류는 이 추정 규칙을 쓴다)
 */
export function resolveSessionSubject(
  _session: Pick<StudySession, 'proof_id'>,
  proof?: Pick<StudyProof, 'summary_text' | 'photo_name'> | null,
): SubjectKey {
  const text = `${proof?.summary_text ?? ''} ${proof?.photo_name ?? ''}`;
  if (/수학|도형|함수|수식/.test(text)) return '수학';
  if (/영어|단어|영문|리스닝|영작/.test(text)) return '영어';
  if (/국어|독서|문학|어휘|지문/.test(text)) return '국어';
  return '자율';
}

// ---------------------------------------------------------------------------
// 연속 기록 · 오늘 요약 · 이번 주 막대
// ---------------------------------------------------------------------------
/** 오늘(또는 오늘 기록이 없으면 어제)부터 거꾸로 이어진 공부 일수 */
export function calcStudyStreak(sessions: StudySession[], now: Date): number {
  const days = new Set(
    sessions.filter((s) => s.active_seconds > 0).map((s) => toDateKey(new Date(s.ended_at))),
  );
  if (days.size === 0) return 0;
  let cursor = startOfDay(now);
  if (!days.has(toDateKey(cursor))) cursor = addDays(cursor, -1);
  let streak = 0;
  while (days.has(toDateKey(cursor))) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export interface TodaySummary {
  seconds: number;
  /** 오늘 세션의 적립 예정 합계(확정 + 확인 대기) */
  earned: number;
  /** 오늘 세션 중 부모 확인 대기 금액 */
  pending: number;
  sessionCount: number;
}

export function getTodaySummary(sessions: StudySession[], ledger: LedgerEntry[], now: Date): TodaySummary {
  const todayKey = toDateKey(now);
  const today = sessions.filter((s) => toDateKey(new Date(s.ended_at)) === todayKey);
  let pending = 0;
  for (const s of today) pending += Math.max(0, sessionNets(ledger, s.id).pending);
  return {
    seconds: today.reduce((a, s) => a + s.active_seconds, 0),
    earned: today.reduce((a, s) => a + s.credited_amount, 0),
    pending,
    sessionCount: today.length,
  };
}

export interface WeekDayBar {
  dateKey: string;
  label: string;
  seconds: number;
  isToday: boolean;
  isFuture: boolean;
}

export interface WeeklyStudy {
  days: WeekDayBar[];
  totalSeconds: number;
  maxSeconds: number;
}

const WEEKDAY_LABELS = ['월', '화', '수', '목', '금', '토', '일'];

/** 이번 주(월~일) 요일별 순공 시간 */
export function getWeeklyStudy(sessions: StudySession[], now: Date): WeeklyStudy {
  const weekStart = startOfWeek(now);
  const todayStart = startOfDay(now).getTime();
  const todayKey = toDateKey(now);
  const days: WeekDayBar[] = WEEKDAY_LABELS.map((label, i) => {
    const d = addDays(weekStart, i);
    const dateKey = toDateKey(d);
    return { dateKey, label, seconds: 0, isToday: dateKey === todayKey, isFuture: d.getTime() > todayStart };
  });
  const byDate = new Map(days.map((d) => [d.dateKey, d]));
  for (const s of sessions) {
    const bar = byDate.get(toDateKey(new Date(s.ended_at)));
    if (bar) bar.seconds += s.active_seconds;
  }
  return {
    days,
    totalSeconds: days.reduce((a, d) => a + d.seconds, 0),
    maxSeconds: Math.max(1, ...days.map((d) => d.seconds)),
  };
}

// ---------------------------------------------------------------------------
// v2.0.24 — 오늘 · 이번 주 공부 요약 (KST 월~일 고정 경계)
// ---------------------------------------------------------------------------
const KST_OFFSET_MS = 9 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;

export interface StudyPeriodSummary {
  todaySeconds: number;
  todayAmount: number;
  todaySessionCount: number;
  weekSeconds: number;
  weekAmount: number;
  weekSessionCount: number;
  /** KST 오늘 시작(epoch ms), 이번 주 월요일 시작(epoch ms) */
  dayStartMs: number;
  weekStartMs: number;
}

/**
 * KST(UTC+9, DST 없음) 기준으로 오늘 00:00~ / 이번 주 월요일 00:00~일요일 끝 의 공부 시간과 적립·예정 용돈을 합산한다.
 * · childId 를 주면 그 자녀의 세션만 센다.
 * · 미래에 끝난 세션(시계 오차 등)과 지난주 기록은 제외한다.
 */
export function getStudyPeriodSummary(
  sessions: StudySession[],
  now: Date,
  childId?: string,
): StudyPeriodSummary {
  const nowMs = now.getTime();
  const kst = new Date(nowMs + KST_OFFSET_MS);
  const dayStartMs = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate()) - KST_OFFSET_MS;
  const dayEndMs = dayStartMs + DAY_MS;
  const mondayOffset = (kst.getUTCDay() + 6) % 7; // 0=월 ... 6=일
  const weekStartMs = dayStartMs - mondayOffset * DAY_MS;
  const weekEndMs = weekStartMs + 7 * DAY_MS;

  let todaySeconds = 0;
  let todayAmount = 0;
  let todaySessionCount = 0;
  let weekSeconds = 0;
  let weekAmount = 0;
  let weekSessionCount = 0;

  for (const s of sessions) {
    if (childId && s.child_id !== childId) continue;
    const ended = new Date(s.ended_at).getTime();
    if (!Number.isFinite(ended)) continue;
    if (ended >= weekStartMs && ended < weekEndMs && ended <= nowMs) {
      weekSeconds += Math.max(0, s.active_seconds);
      weekAmount += Math.max(0, s.credited_amount);
      weekSessionCount += 1;
    }
    if (ended >= dayStartMs && ended < dayEndMs && ended <= nowMs) {
      todaySeconds += Math.max(0, s.active_seconds);
      todayAmount += Math.max(0, s.credited_amount);
      todaySessionCount += 1;
    }
  }

  return {
    todaySeconds,
    todayAmount,
    todaySessionCount,
    weekSeconds,
    weekAmount,
    weekSessionCount,
    dayStartMs,
    weekStartMs,
  };
}

// ---------------------------------------------------------------------------
// 부모 정산서 — 승인 대기 금액 · 과목별 내역 · 평균 집중률 · 이상 신호
// ---------------------------------------------------------------------------
export interface SettlementSubjectRow {
  subject: SubjectKey;
  seconds: number;
  amount: number;
  sessionCount: number;
}

export interface SettlementSummary {
  /** 승인 대기 금액 = 확인 대기(pending) + 확정 후 아직 송금 전(confirmed 미송금) */
  totalAmount: number;
  pendingAmount: number;
  confirmedAmount: number;
  totalSeconds: number;
  sessionCount: number;
  pendingCount: number;
  /** 세션 시간 가중 평균 집중률(%) — 화면 인증 집계가 있으면 focusRatio, 없으면 양호=100·확인 필요=0 */
  avgFocusPct: number;
  /** 살펴볼 신호가 있는 세션 수 (확인 필요 · 경고 샘플 · 앱 이탈 · 커버리지 부족) */
  signalCount: number;
  bySubject: SettlementSubjectRow[];
}

function sessionFocusRatio(session: StudySession): number {
  const m = session.focus_metrics;
  if (m && m.totalSamples > 0 && m.sampledMs > 0) return Math.max(0, Math.min(1, m.focusRatio));
  return session.confidence_level === 'good' ? 1 : 0;
}

function hasSignal(session: StudySession): boolean {
  if (session.confidence_level === 'needs_review') return true;
  const m = session.focus_metrics;
  if (!m) return false;
  return m.warningSamples > 0 || m.awayCount > 0 || (m.totalSamples > 0 && m.coverageRatio < 0.5);
}

/** 아직 정산되지 않은 세션(확인 대기 + 송금 전 확정)만 모아 정산서 요약을 만든다 */
export function getSettlementSummary(
  sessions: StudySession[],
  ledger: LedgerEntry[],
  proofs: StudyProof[],
): SettlementSummary {
  const proofById = new Map(proofs.map((p) => [p.id, p]));
  let pendingAmount = 0;
  let confirmedAmount = 0;
  let totalSeconds = 0;
  let pendingCount = 0;
  let signalCount = 0;
  let focusWeighted = 0;
  let counted = 0;
  const buckets = new Map<SubjectKey, SettlementSubjectRow>();

  for (const s of sessions) {
    const nets = sessionNets(ledger, s.id);
    const pending = Math.max(0, nets.pending);
    const confirmed = s.payout_request_id ? 0 : Math.max(0, nets.confirmed);
    const amount = pending + confirmed;
    if (amount <= 0) continue;

    counted += 1;
    pendingAmount += pending;
    confirmedAmount += confirmed;
    totalSeconds += s.active_seconds;
    if (pending > 0) pendingCount += 1;
    if (hasSignal(s)) signalCount += 1;
    focusWeighted += s.active_seconds * sessionFocusRatio(s);

    const subject = resolveSessionSubject(s, s.proof_id ? proofById.get(s.proof_id) : null);
    const row = buckets.get(subject) ?? { subject, seconds: 0, amount: 0, sessionCount: 0 };
    row.seconds += s.active_seconds;
    row.amount += amount;
    row.sessionCount += 1;
    buckets.set(subject, row);
  }

  const bySubject = [...buckets.values()].sort((a, b) => {
    if (b.amount !== a.amount) return b.amount - a.amount;
    return SUBJECTS.indexOf(a.subject) - SUBJECTS.indexOf(b.subject);
  });

  return {
    totalAmount: pendingAmount + confirmedAmount,
    pendingAmount,
    confirmedAmount,
    totalSeconds,
    sessionCount: counted,
    pendingCount,
    avgFocusPct: totalSeconds > 0 ? Math.round((focusWeighted / totalSeconds) * 100) : 0,
    signalCount,
    bySubject,
  };
}

/** 이번 주 라벨: `12월 4주차` (그 주 월요일 기준) */
export function formatWeekOfMonth(now: Date): string {
  const weekStart = startOfWeek(now);
  const week = Math.floor((weekStart.getDate() - 1) / 7) + 1;
  return `${weekStart.getMonth() + 1}월 ${week}주차`;
}
