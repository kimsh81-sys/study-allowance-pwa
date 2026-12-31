// 공부하면 용돈줌 v1.8 — 포인트 적립·상한·송금 주기 순수 로직
// (UI·mockStore·테스트가 모두 이 함수들만 사용한다. supabase/migrations/001_init_v1_8.sql 의 RPC와 같은 규칙)

import type {
  BalanceThreeTiers,
  ConfidenceLevel,
  LedgerBucket,
  LedgerEntry,
  LedgerEntryType,
  PayoutBucket,
  PayoutCycle,
  PayoutMethod,
  PayoutRequest,
  Rules,
  StudySession,
  TimerMode,
} from '../types/v18';
import { formatDateRange, toDateKey } from './format';

// ---------------------------------------------------------------------------
// 타이머 5모드
// ---------------------------------------------------------------------------
export interface TimerPreset {
  mode: TimerMode;
  label: string;
  shortLabel: string;
  focusMin: number | null; // null = 자유 공부(스톱워치)
  breakMin: number | null;
  description: string;
}

export const TIMER_PRESETS: TimerPreset[] = [
  { mode: '25_5', label: '25/5', shortLabel: '25분 집중 · 5분 쉼', focusMin: 25, breakMin: 5, description: '짧게 몰입하기 좋은 기본 사이클' },
  { mode: '50_10', label: '50/10', shortLabel: '50분 집중 · 10분 쉼', focusMin: 50, breakMin: 10, description: '학교 수업 한 시간과 비슷한 사이클' },
  { mode: '90_20', label: '90/20', shortLabel: '90분 집중 · 20분 쉼', focusMin: 90, breakMin: 20, description: '시험 기간 긴 집중용' },
  { mode: 'custom', label: '직접 설정', shortLabel: '집중·쉼 시간 직접 입력', focusMin: null, breakMin: null, description: '원하는 집중/쉬는 시간을 직접 정해요' },
  { mode: 'free', label: '자유 공부', shortLabel: '시간 제한 없이 스톱워치', focusMin: null, breakMin: null, description: '끝낼 때까지 계속 시간이 쌓여요' },
];

export function getTimerPreset(mode: TimerMode): TimerPreset {
  return TIMER_PRESETS.find((p) => p.mode === mode) ?? TIMER_PRESETS[0];
}

// ---------------------------------------------------------------------------
// 기간 경계 (주 = 월요일 00:00 시작, 월 = 1일 00:00 시작, 로컬 시간)
// ---------------------------------------------------------------------------
export function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function addDays(d: Date, days: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + days);
  return x;
}

export function startOfWeek(d: Date): Date {
  const x = startOfDay(d);
  const day = x.getDay(); // 0=일 ... 6=토
  const diff = day === 0 ? -6 : 1 - day; // 월요일로 이동
  x.setDate(x.getDate() + diff);
  return x;
}

export function endOfWeek(d: Date): Date {
  // 다음 주 월요일 00:00 (exclusive)
  return addDays(startOfWeek(d), 7);
}

export function startOfMonth(d: Date): Date {
  const x = startOfDay(d);
  x.setDate(1);
  return x;
}

export function endOfMonth(d: Date): Date {
  // 다음 달 1일 00:00 (exclusive)
  const x = startOfMonth(d);
  x.setMonth(x.getMonth() + 1);
  return x;
}

// ---------------------------------------------------------------------------
// 금액 계산 · 주/월 상한
// ---------------------------------------------------------------------------
/** 공부 시간(초) × 시간당 단가 → 10원 단위 내림 */
export function calcSessionAmount(activeSeconds: number, ratePerHour: number): number {
  if (!Number.isFinite(activeSeconds) || !Number.isFinite(ratePerHour)) return 0;
  if (activeSeconds <= 0 || ratePerHour <= 0) return 0;
  const raw = (activeSeconds * ratePerHour) / 3600;
  return Math.floor(raw / 10) * 10;
}

export interface CapResult {
  rawAmount: number;
  creditedAmount: number;
  cappedAmount: number;
  capHit: 'weekly' | 'monthly' | null;
}

/**
 * 주/월 상한을 함께 적용해 이번 세션에 실제 적립할 금액을 구한다 (공동 설정 상한)
 * v2.0.14 — 상한 0(또는 음수·비정상)은 '없음(무제한)'이다. 그 기간은 금액을 자르지 않는다.
 * (weeklyCap=0, monthlyCap=0 이면 공부한 만큼 그대로 적립)
 */
export function applyCaps(
  rawAmount: number,
  weekUsed: number,
  monthUsed: number,
  weeklyCap: number,
  monthlyCap: number,
): CapResult {
  if (rawAmount <= 0) {
    return { rawAmount: 0, creditedAmount: 0, cappedAmount: 0, capHit: null };
  }
  const hasWeekly = Number.isFinite(weeklyCap) && weeklyCap > 0;
  const hasMonthly = Number.isFinite(monthlyCap) && monthlyCap > 0;
  if (!hasWeekly && !hasMonthly) {
    return { rawAmount, creditedAmount: rawAmount, cappedAmount: 0, capHit: null };
  }
  const weekRemaining = hasWeekly ? Math.max(0, weeklyCap - weekUsed) : Number.POSITIVE_INFINITY;
  const monthRemaining = hasMonthly ? Math.max(0, monthlyCap - monthUsed) : Number.POSITIVE_INFINITY;
  const limit = Math.min(weekRemaining, monthRemaining);
  const creditedAmount = Math.min(rawAmount, limit);
  const cappedAmount = rawAmount - creditedAmount;
  let capHit: 'weekly' | 'monthly' | null = null;
  if (cappedAmount > 0) {
    capHit = weekRemaining <= monthRemaining ? 'weekly' : 'monthly';
  }
  return { rawAmount, creditedAmount, cappedAmount, capHit };
}

/** 해당 기간(이번 주/이번 달)에 이미 적립된 금액 합계 — 상한 소진 계산용 */
export function calcCapUsage(sessions: StudySession[], now: Date): { weekUsed: number; monthUsed: number } {
  const ws = startOfWeek(now).getTime();
  const we = endOfWeek(now).getTime();
  const ms = startOfMonth(now).getTime();
  const me = endOfMonth(now).getTime();
  let weekUsed = 0;
  let monthUsed = 0;
  for (const s of sessions) {
    if (s.credited_amount <= 0) continue;
    const t = new Date(s.ended_at).getTime();
    if (t >= ms && t < me) monthUsed += s.credited_amount;
    if (t >= ws && t < we) weekUsed += s.credited_amount;
  }
  return { weekUsed, monthUsed };
}

// ---------------------------------------------------------------------------
// 세션 신뢰도 배지 (AI·센서 = 심판관 X → 신뢰도 배지)
// ---------------------------------------------------------------------------
export interface ConfidenceInput {
  activeSeconds: number;
  pausedSeconds: number;
  proofSubmitted: boolean;
  lectureMode: boolean;
  /** 화면 인증(웹캠 고개 판정)으로 집중이 확인된 세션 — 수동 결과 인증을 대신하는 신뢰 근거 */
  screenVerified?: boolean;
}

export function evaluateSessionConfidence(input: ConfidenceInput): {
  level: ConfidenceLevel;
  reason: string;
} {
  if (!input.proofSubmitted && !input.screenVerified) {
    return { level: 'needs_review', reason: '결과 인증이 없어요' };
  }
  if (input.activeSeconds < 300) {
    return { level: 'needs_review', reason: '5분 미만의 짧은 세션' };
  }
  if (input.pausedSeconds > input.activeSeconds) {
    return { level: 'needs_review', reason: '쉬는 시간이 공부 시간보다 길었어요' };
  }
  return {
    level: 'good',
    reason: input.lectureMode ? 'PC 인강 모드' : input.screenVerified ? '화면 인증으로 확인' : '집중 시간 양호',
  };
}

export interface CreditDecisionInput {
  activeSeconds: number;
  ratePerHour: number;
  weekUsed: number;
  monthUsed: number;
  weeklyCap: number;
  monthlyCap: number;
  confidence: ConfidenceLevel;
}

export interface CreditDecision extends CapResult {
  confidence: ConfidenceLevel;
  /** good → confirmed, needs_review → pending (부모 확인 전) */
  bucket: Extract<LedgerBucket, 'confirmed' | 'pending'>;
}

/** 세션 종료 시 자동 적립할 금액과 버킷을 결정한다 */
export function decideSessionCredit(input: CreditDecisionInput): CreditDecision {
  const cap = applyCaps(
    calcSessionAmount(input.activeSeconds, input.ratePerHour),
    input.weekUsed,
    input.monthUsed,
    input.weeklyCap,
    input.monthlyCap,
  );
  const bucket: 'confirmed' | 'pending' = input.confidence === 'good' ? 'confirmed' : 'pending';
  return { ...cap, confidence: input.confidence, bucket };
}

// ---------------------------------------------------------------------------
// append-only 원장
// ---------------------------------------------------------------------------
export function makeId(prefix: string): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  const uuid = g.crypto?.randomUUID ? g.crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${uuid}`;
}

export function computeBalance(ledger: LedgerEntry[]): BalanceThreeTiers {
  const tiers: BalanceThreeTiers = { confirmed: 0, pending: 0, paidOut: 0 };
  for (const e of ledger) {
    switch (e.bucket) {
      case 'confirmed':
        tiers.confirmed += e.amount;
        break;
      case 'pending':
        tiers.pending += e.amount;
        break;
      case 'paid_out':
        tiers.paidOut += e.amount;
        break;
    }
  }
  return tiers;
}

/** 세션 하나가 원장에서 갖는 버킷별 순액 */
export function sessionNets(ledger: LedgerEntry[], sessionId: string): Record<LedgerBucket, number> {
  const nets: Record<LedgerBucket, number> = { pending: 0, confirmed: 0, paid_out: 0 };
  for (const e of ledger) {
    if (e.session_id !== sessionId) continue;
    nets[e.bucket] += e.amount;
  }
  return nets;
}

export type SessionPointState = 'pending' | 'confirmed' | 'paid_out' | 'deducted' | 'none';

export function getSessionPointState(
  ledger: LedgerEntry[],
  session: Pick<StudySession, 'id' | 'payout_request_id'>,
): SessionPointState {
  if (session.payout_request_id) return 'paid_out';
  const n = sessionNets(ledger, session.id);
  if (n.pending > 0) return 'pending';
  if (n.confirmed > 0) return 'confirmed';
  if (n.paid_out > 0) return 'paid_out';
  if (n.confirmed < 0 || n.pending < 0) return 'deducted';
  return 'none';
}

interface LedgerRowInput {
  family_id: string;
  child_id: string;
  session_id: string | null;
  payout_request_id?: string | null;
  transfer_group_id?: string | null;
  entry_type: LedgerEntryType;
  bucket: LedgerBucket;
  amount: number;
  auto_credited?: boolean;
  memo?: string | null;
  created_at: string;
}

function row(input: LedgerRowInput): LedgerEntry {
  return {
    id: makeId('led'),
    family_id: input.family_id,
    child_id: input.child_id,
    session_id: input.session_id,
    payout_request_id: input.payout_request_id ?? null,
    transfer_group_id: input.transfer_group_id ?? null,
    entry_type: input.entry_type,
    bucket: input.bucket,
    amount: input.amount,
    auto_credited: input.auto_credited ?? false,
    memo: input.memo ?? null,
    created_at: input.created_at,
  };
}

/** 원장 버킷 사이 이동: 출금(-) 행 + 입금(+) 행을 한 transfer_group 으로 추가 */
function transferRows(params: {
  session: StudySession;
  from: LedgerBucket;
  to: LedgerBucket;
  amount: number;
  entry_type: LedgerEntryType;
  created_at: string;
  memo?: string | null;
  payout_request_id?: string | null;
}): LedgerEntry[] {
  const group = makeId('grp');
  const base = {
    family_id: params.session.family_id,
    child_id: params.session.child_id,
    session_id: params.session.id,
    payout_request_id: params.payout_request_id ?? null,
    transfer_group_id: group,
    entry_type: params.entry_type,
    memo: params.memo ?? null,
    created_at: params.created_at,
  };
  return [
    row({ ...base, bucket: params.from, amount: -params.amount }),
    row({ ...base, bucket: params.to, amount: params.amount }),
  ];
}

/** 세션 종료 시 자동 적립 행 (auto_credited = true) */
export function buildAutoCreditEntry(
  session: StudySession,
  bucket: 'confirmed' | 'pending',
  created_at: string,
): LedgerEntry {
  return row({
    family_id: session.family_id,
    child_id: session.child_id,
    session_id: session.id,
    entry_type: 'auto_credit',
    bucket,
    amount: session.credited_amount,
    auto_credited: true,
    memo: session.capped_amount > 0 ? `자동 적립 (상한으로 ${session.capped_amount}원 제외)` : '세션 종료 자동 적립',
    created_at,
  });
}

export class RuleViolationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RuleViolationError';
  }
}

/** 부모가 '확인 필요' 세션을 그대로 승인 → pending 전액을 confirmed 로 */
export function approvePendingSession(
  session: StudySession,
  ledger: LedgerEntry[],
  byName: string,
  now: Date,
): { session: StudySession; entries: LedgerEntry[] } {
  const nets = sessionNets(ledger, session.id);
  if (nets.pending <= 0) {
    throw new RuleViolationError('확인 대기 중인 포인트가 없어요.');
  }
  const entries = transferRows({
    session,
    from: 'pending',
    to: 'confirmed',
    amount: nets.pending,
    entry_type: 'review_approve',
    created_at: now.toISOString(),
    memo: `${byName} 확인 후 확정`,
  });
  return { session, entries };
}

/** 부모가 확인 필요 세션을 차감해서 확정한다. */
export function deductAndConfirmSession(
  session: StudySession,
  ledger: LedgerEntry[],
  deductionAmount: number,
  byName: string,
  memo: string,
  now: Date,
): { session: StudySession; entries: LedgerEntry[] } {
  const nets = sessionNets(ledger, session.id);
  const from: 'pending' | 'confirmed' = nets.pending > 0 ? 'pending' : 'confirmed';
  const available = nets[from];
  if (available <= 0) {
    throw new RuleViolationError('차감할 포인트가 없어요.');
  }
  const deduct = Math.max(0, Math.min(Math.round(deductionAmount), available));
  const created_at = now.toISOString();
  const entries: LedgerEntry[] = [];
  if (from === 'pending') {
    entries.push(
      ...transferRows({
        session,
        from: 'pending',
        to: 'confirmed',
        amount: available,
        entry_type: 'review_approve',
        created_at,
        memo: `${byName} 확인 후 확정`,
      }),
    );
  }
  if (deduct > 0) {
    entries.push(
      row({
        family_id: session.family_id,
        child_id: session.child_id,
        session_id: session.id,
        entry_type: 'deduction',
        bucket: 'confirmed',
        amount: -deduct,
        memo: memo.trim() || `${byName} 차감`,
        created_at,
      }),
    );
  }
  return { session, entries };
}

// ---------------------------------------------------------------------------
// 송금 주기 묶기 (weekly 기본 / daily 선택)
// ---------------------------------------------------------------------------
function bucketKeyAndRange(session: StudySession, cycle: PayoutCycle): { key: string; start: Date; end: Date; label: string } {
  const ended = new Date(session.ended_at);
  if (cycle === 'daily') {
    const start = startOfDay(ended);
    const end = startOfDay(ended);
    return { key: `D-${toDateKey(start)}`, start, end, label: formatDateRange(start, end) };
  }
  const start = startOfWeek(ended);
  const end = addDays(start, 6);
  return { key: `W-${toDateKey(start)}`, start, end, label: formatDateRange(start, end) };
}

/**
 * 송금 대기 버킷: 확정(confirmed)됐고 아직 송금 완료 체크되지 않은 세션들을
 * 송금 주기(weekly = 주 1회 묶음, daily = 날짜별)로 묶는다.
 */
export function buildPayoutBuckets(
  sessions: StudySession[],
  ledger: LedgerEntry[],
  cycle: PayoutCycle,
): PayoutBucket[] {
  const buckets = new Map<string, PayoutBucket>();
  for (const s of sessions) {
    if (s.payout_request_id) continue;
    const nets = sessionNets(ledger, s.id);
    // 확인 대기가 남아 있거나 확정 금액이 없으면 송금 대상이 아니다
    if (nets.pending > 0 || nets.confirmed <= 0) continue;
    const { key, start, end, label } = bucketKeyAndRange(s, cycle);
    let b = buckets.get(key);
    if (!b) {
      b = {
        key,
        period_start: toDateKey(start),
        period_end: toDateKey(end),
        period_label: label,
        amount: 0,
        sessions: [],
      };
      buckets.set(key, b);
    }
    b.amount += nets.confirmed;
    b.sessions.push(s);
  }
  return [...buckets.values()].sort((a, b) => a.period_start.localeCompare(b.period_start));
}

export interface CreatePayoutParams {
  bucket: PayoutBucket;
  ledger: LedgerEntry[];
  familyId: string;
  childId: string;
  cycle: PayoutCycle;
  method: PayoutMethod;
  transferRef: string | null;
  markedBy: string;
  markedByName: string;
  now: Date;
}

/** '송금 완료 체크' — 확정 잔액을 paid_out 으로 옮기는 원장 기입 + payout_requests 행 생성 */
export function createPayoutPosting(params: CreatePayoutParams): {
  request: PayoutRequest;
  ledgerEntries: LedgerEntry[];
} {
  const { bucket, ledger, now } = params;
  const nowIso = now.toISOString();
  // 버킷 금액이 실제 확정 잔액과 일치하는지 확인
  let confirmedInBucket = 0;
  for (const s of bucket.sessions) {
    confirmedInBucket += sessionNets(ledger, s.id).confirmed;
  }
  if (confirmedInBucket <= 0 || confirmedInBucket !== bucket.amount) {
    throw new RuleViolationError('송금 대기 금액이 확정 잔액과 일치하지 않아요. 새로고침 후 다시 확인해 주세요.');
  }
  const requestId = makeId('payout');
  const group = makeId('grp');
  const entries: LedgerEntry[] = [
    row({
      family_id: params.familyId,
      child_id: params.childId,
      session_id: null,
      payout_request_id: requestId,
      transfer_group_id: group,
      entry_type: 'payout',
      bucket: 'confirmed',
      amount: -bucket.amount,
      memo: `${params.markedByName} 송금 완료 체크 (${bucket.period_label})`,
      created_at: nowIso,
    }),
    row({
      family_id: params.familyId,
      child_id: params.childId,
      session_id: null,
      payout_request_id: requestId,
      transfer_group_id: group,
      entry_type: 'payout',
      bucket: 'paid_out',
      amount: bucket.amount,
      memo: `송금 완료: ${bucket.period_label}`,
      created_at: nowIso,
    }),
  ];
  const request: PayoutRequest = {
    id: requestId,
    family_id: params.familyId,
    child_id: params.childId,
    payout_cycle: params.cycle,
    period_start: bucket.period_start,
    period_end: bucket.period_end,
    period_label: bucket.period_label,
    amount: bucket.amount,
    status: 'marked_sent',
    method: params.method,
    transfer_ref: params.transferRef,
    marked_sent_at: nowIso,
    marked_sent_by: params.markedBy,
    session_ids: bucket.sessions.map((s) => s.id),
    memo: null,
    created_at: nowIso,
  };
  return { request, ledgerEntries: entries };
}

/** 다음 송금 예정 안내 문구 */
export function describePayoutCycle(rules: Pick<Rules, 'payout_cycle'>): string {
  return rules.payout_cycle === 'daily' ? '매일 송금' : '주 1회 송금';
}
