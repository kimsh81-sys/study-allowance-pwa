// 공부하면 용돈줌 v1.8 — 로컬 mock state/store
// Supabase env(VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)가 없을 때 앱 전체가 이 스토어로 동작한다.
// 모든 상태 변화는 lib/points.ts 의 순수 로직을 거치고, append-only 원장에 기입한다.

import { useSyncExternalStore } from 'react';
import type {
  AllowancePromise,
  ChoreProof,
  ConsentKind,
  ConsentRecord,
  FamilyInvite,
  FamilyMember,
  LedgerEntry,
  MetricEvent,
  MetricEventType,
  OptionalSnapshot,
  PayoutBucket,
  PayoutMethod,
  PayoutRequest,
  PromiseChangeRequest,
  ProofType,
  Role,
  RuleChange,
  RuleField,
  Rules,
  StudyProof,
  StudySession,
  TimerMode,
  TimerState,
} from '../types/v18';
import {
  buildAutoCreditEntry,
  buildPayoutBuckets,
  calcCapUsage,
  createPayoutPosting,
  decideSessionCredit,
  evaluateSessionConfidence,
  getTimerPreset,
  makeId,
  approvePendingSession,
  deductAndConfirmSession,
  RuleViolationError,
} from '../lib/points';
import {
  evaluateFocusVerification,
  makeFocusAggregation,
  type FocusAggregation,
} from '../lib/focusPose';
import {
  autoFinishActiveMs,
  autoFinishEndedAt,
  claimAutoFinishOnce,
  clearAutoFinishClaims,
  isLeaveExpired,
  resolveBackgroundMark,
  safeElapsedAtLeave,
  shouldAutoFinishTimerOnLoad,
  type ClaimStorage,
} from '../lib/leaveGuard';
import {
  isPendingMember,
  resolveActiveChildMember,
  resolveJoinedMembers,
} from '../lib/family';
import {
  CHORE_PHOTO_RETENTION_MS,
  normalizePromiseDraft,
  validateChangeProposal,
  type PromiseDraft,
} from '../lib/promises';
import { isSanitizedPhotoDataUrl } from '../lib/photoProof';

const STORAGE_KEY = 'study-allowance-v1.8-mock-v2';
export const DEMO_PARENT_PIN = '1234';

// v2.0.15 — 기존 기기의 localStorage 에 남아 있던 옛날 기본 상한(주 15,000 / 월 50,000)을
// 한 번만 0(제한 없음)으로 정리하는 1회성 마이그레이션.
export const CAPS_UNLIMITED_MIGRATION_FLAG_KEY = 'study-allowance-v2-caps-unlimited-migrated-v1';
export const LEGACY_DEFAULT_WEEKLY_CAP = 15000;
export const LEGACY_DEFAULT_MONTHLY_CAP = 50000;

// v2.0.24 — 2027-01-01 16:10 승환님 지시("스냅샷 기본으로 넣자.")로 저화질 스냅샷을 기본 ON 으로 전환.
// 부모가 규칙 화면에서 끄면 updateRules 가 ruleHistory 에 변경 기록을 남기고, 그 선택은 보존한다.
export const SNAPSHOT_DEFAULT_OFF_MIGRATION_FLAG_KEY = 'study-allowance-v2-snapshot-default-off-migrated-v1';
export const SNAPSHOT_DEFAULT_ON_MIGRATION_FLAG_KEY = 'study-allowance-v2-snapshot-default-on-migrated-v1';
export const DEFAULT_OPTIONAL_SNAPSHOT_ENABLED = true;

// v2.0.16 — 앱/탭이 닫혀·백그라운드에 있던 시간이 공부 시간으로 합산되던 버그 방지
/** tickTimer·getSegmentElapsedMs 가 한 번에 더할 수 있는 최대 delta (10초) */
export const MAX_TICK_DELTA_MS = 10_000;
/** 저장된 타이머가 running 인데 이만큼(5초) 이상 오래됐으면 앱이 닫혀 있었던 것으로 본다 */
export const STALE_TIMER_RESUME_GAP_MS = 5_000;

/**
 * 저장된 타이머가 running 인 채 오래됐으면 닫혀 있던 시간은 0ms 로 처리하고 일시정지로 복구한다.
 * (segment_elapsed_ms·focus_accum_ms 를 늘리지 않고 last_tick_at = now, paused_at = now)
 */
export function recoverStaleTimerOnLoad(timer: TimerState | null, now: number): TimerState | null {
  if (!timer || !timer.running) return timer;
  const gap = now - timer.last_tick_at;
  if (!Number.isFinite(gap) || gap <= STALE_TIMER_RESUME_GAP_MS) return timer;
  return { ...timer, running: false, paused_at: now, last_tick_at: now };
}

export interface CapRulesLike {
  weekly_cap: number;
  monthly_cap: number;
}

/**
 * 옛날 기본 상한과 '정확히 같은 값'만 0(제한 없음)으로 바꾼다.
 * - 사용자가 직접 지정한 다른 값(예: 20000 / 80000)은 그대로 보존
 * - 둘 다 옛날 기본값이 아니면 같은 rules 객체를 그대로 돌려준다(변경 없음)
 */
export function migrateLegacyCaps<T extends CapRulesLike>(rules: T): T {
  const weekly = rules.weekly_cap === LEGACY_DEFAULT_WEEKLY_CAP ? 0 : rules.weekly_cap;
  const monthly = rules.monthly_cap === LEGACY_DEFAULT_MONTHLY_CAP ? 0 : rules.monthly_cap;
  if (weekly === rules.weekly_cap && monthly === rules.monthly_cap) return rules;
  return { ...rules, weekly_cap: weekly, monthly_cap: monthly };
}

export interface SnapshotRuleMigratable {
  rules: { optional_snapshot_enabled: boolean };
  ruleHistory: Array<{ field: string }>;
}

/**
 * v2.0.17 — 옛 시드 기본값(스냅샷 ON)만 남아 있던 기기를 1회 OFF 로 정리하던 마이그레이션.
 * v2.0.24 에서는 기본 ON 으로 돌아가므로 새 마이그레이션만 사용한다(옛 테스트·이력 호환용으로 함수 유지).
 */
export function migrateSnapshotDefaultToOff<T extends SnapshotRuleMigratable>(parsed: T): T {
  if (!parsed.rules.optional_snapshot_enabled) return parsed;
  const explicitChoice = Array.isArray(parsed.ruleHistory)
    && parsed.ruleHistory.some((rc) => rc && rc.field === 'optional_snapshot_enabled');
  if (explicitChoice) return parsed;
  return {
    ...parsed,
    rules: { ...parsed.rules, optional_snapshot_enabled: false },
  };
}

/**
 * v2.0.24 — 2027-01-01 16:10 승환님 지시("스냅샷 기본으로 넣자.")로 기본값을 ON 으로 되돌린다.
 * · v2.0.17 기본 OFF 마이그레이션으로 false 가 됐지만 부모가 직접 바꾼 기록(ruleHistory)이 없는 기기만 1회 ON.
 * · 부모가 규칙 화면에서 직접 끈 기록이 있으면(OFF 선택) 그대로 보존한다.
 */
export function migrateSnapshotDefaultToOn<T extends SnapshotRuleMigratable>(parsed: T): T {
  if (parsed.rules.optional_snapshot_enabled) return parsed;
  const explicitChoice = Array.isArray(parsed.ruleHistory)
    && parsed.ruleHistory.some((rc) => rc && rc.field === 'optional_snapshot_enabled');
  if (explicitChoice) return parsed;
  return {
    ...parsed,
    rules: { ...parsed.rules, optional_snapshot_enabled: true },
  };
}

/**
 * v2.0.21 — 가족 구성·자녀 분리 마이그레이션 (기존 단일 자녀 데이터 보호).
 * · 예전 저장값의 구성원에는 membership_status 가 없어도 전부 'joined' 로 본다(값을 새로 심지 않는다).
 * · activeChildId 가 없으면 null 로 채워 첫 합류 자녀가 그대로 기본 자녀가 된다.
 */
export function migrateFamilyFields<T extends { members: FamilyMember[]; activeChildId?: string | null }>(parsed: T): T {
  if (parsed.activeChildId !== undefined) return parsed;
  return { ...parsed, activeChildId: null };
}

/**
 * v2.0.22 — 약속·변경 제안·기타 사진 인증 필드 마이그레이션.
 * 예전 저장값에는 세 배열이 없으므로 빈 배열로 채운다(기존 기록·규칙은 그대로 보존).
 */
export function migratePromiseFields<
  T extends {
    promises?: AllowancePromise[];
    promiseChangeRequests?: PromiseChangeRequest[];
    choreProofs?: ChoreProof[];
  },
>(parsed: T): T {
  const hasAll =
    Array.isArray(parsed.promises)
    && Array.isArray(parsed.promiseChangeRequests)
    && Array.isArray(parsed.choreProofs);
  if (hasAll) return parsed;
  return {
    ...parsed,
    promises: Array.isArray(parsed.promises) ? parsed.promises : [],
    promiseChangeRequests: Array.isArray(parsed.promiseChangeRequests) ? parsed.promiseChangeRequests : [],
    choreProofs: Array.isArray(parsed.choreProofs) ? parsed.choreProofs : [],
  };
}

// ---------------------------------------------------------------------------
// 타입 보강 (store 전용)
// ---------------------------------------------------------------------------
export interface FinishSnapshot {
  mode: TimerMode;
  startedAtMs: number;
  endedAtMs: number;
  activeSeconds: number;
  pausedSeconds: number;
  plannedFocusMin: number | null;
  plannedBreakMin: number | null;
  cycle: number;
  lectureMode: boolean;
  screenShared: boolean;
}

export interface PendingFinish {
  snapshot: FinishSnapshot;
  frozenAt: number;
}

/** v2.0.19 — 10분 이탈로 자동 반영·종료된 세션을 첫 화면에서 한 번 알려 주기 위한 값 */
export interface AutoFinishedNotice {
  sessionId: string;
  activeSeconds: number;
  creditedAmount: number;
  at: number;
}

export interface AppState {
  version: 1;
  family: AppStateFamily;
  members: FamilyMember[];
  invites: FamilyInvite[];
  rules: Rules;
  ruleHistory: RuleChange[];
  sessions: StudySession[];
  proofs: StudyProof[];
  snapshots: OptionalSnapshot[];
  ledger: LedgerEntry[];
  payoutRequests: PayoutRequest[];
  consents: ConsentRecord[];
  metricsEvents: MetricEvent[];
  timer: TimerState | null;
  pendingFinish: PendingFinish | null;
  currentRole: Role | null;
  parentUnlockedAt: number | null;
  parentPin: string;
  childCollectionPaused: boolean;
  lastEndedSessionId: string | null;
  /** v2.0.19 — 방금 10분 이탈로 자동 반영된 세션 한 줄 배너 (없으면 null) */
  autoFinishedNotice: AutoFinishedNotice | null;
  bankAccount: { bank: string; accountNumber: string; holder: string; tossDeepLinkBase: string };
  /** v2.0.21 — 지금 공부 중인 자녀 id (자녀가 2명 이상일 때 자녀별 기록·용돈을 나눈다). null 이면 첫 합류 자녀 */
  activeChildId?: string | null;
  /** v2.0.22 — 부모가 자연어로 만든 약속 (기존 시간당 단가·스쿼트 규칙과 공존) */
  promises: AllowancePromise[];
  /** v2.0.22 — 자녀의 사전 약속 변경 제안 (승인·거절 기록 로그 포함) */
  promiseChangeRequests: PromiseChangeRequest[];
  /** v2.0.22 — 기타 약속 결과물 사진 인증 (승인·거절·7일 만료 시 사진 데이터 삭제, 기록만 남김) */
  choreProofs: ChoreProof[];
}

interface AppStateFamily {
  id: string;
  name: string;
  created_at: string;
}

// ---------------------------------------------------------------------------
// 스토어 기반
// ---------------------------------------------------------------------------
type Listener = () => void;
const listeners = new Set<Listener>();
let state: AppState = createInitialState();
let persistedTimerAt = 0;
/**
 * v2.0.19 — 이번 페이지 로드에서 사용자가 직접 '공부 시작'/'이어서 공부하기'로 연 살아 있는 세션인지.
 * 저장값에서 복원된 타이머는 false 로 시작해 카메라(StudySessionView)를 자동으로 열지 않는다.
 */
let liveSessionThisLoad = false;

function notify() {
  for (const l of listeners) l();
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getState(): AppState {
  return state;
}

function persist() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // 저장 실패(용량·프라이빗 모드)해도 메모리 상태로 계속 동작
  }
}

function setState(next: AppState, doPersist = true) {
  state = next;
  if (doPersist) persist();
  notify();
}

function update(fn: (draft: AppState) => AppState, doPersist = true) {
  setState(fn(state), doPersist);
}

export function useAppState(): AppState {
  return useSyncExternalStore(subscribe, getState, getState);
}

export function getAppState(): AppState {
  return state;
}

// ---------------------------------------------------------------------------
// 초기 상태 / 시드 데이터
// ---------------------------------------------------------------------------
function iso(d: Date): string {
  return d.toISOString();
}

function daysAgo(now: Date, days: number, hour: number, minute = 0): Date {
  const d = new Date(now);
  d.setDate(d.getDate() - days);
  d.setHours(hour, minute, 0, 0);
  return d;
}

function hoursAgo(now: Date, hours: number): Date {
  return new Date(now.getTime() - hours * 3600 * 1000);
}

function makeSeedSession(params: {
  id: string;
  familyId: string;
  childId: string;
  startedAt: Date;
  endedAt: Date;
  activeSeconds: number;
  pausedSeconds?: number;
  timerMode: TimerMode;
  plannedFocusMin: number | null;
  plannedBreakMin: number | null;
  lectureMode?: boolean;
  confidenceLevel: 'good' | 'needs_review';
  confidenceReason: string;
  rawAmount: number;
  creditedAmount: number;
  cappedAmount?: number;
  capHit?: 'weekly' | 'monthly' | null;
  proofId?: string | null;
  payoutRequestId?: string | null;
}): StudySession {
  return {
    id: params.id,
    family_id: params.familyId,
    child_id: params.childId,
    started_at: iso(params.startedAt),
    ended_at: iso(params.endedAt),
    active_seconds: params.activeSeconds,
    paused_seconds: params.pausedSeconds ?? 0,
    timer_mode: params.timerMode,
    planned_focus_min: params.plannedFocusMin,
    planned_break_min: params.plannedBreakMin,
    lecture_mode: params.lectureMode ?? false,
    screen_shared: false,
    confidence_level: params.confidenceLevel,
    confidence_reason: params.confidenceReason,
    raw_amount: params.rawAmount,
    credited_amount: params.creditedAmount,
    capped_amount: params.cappedAmount ?? 0,
    cap_hit: params.capHit ?? null,
    auto_credited: params.creditedAmount > 0,
    proof_id: params.proofId ?? null,
    payout_request_id: params.payoutRequestId ?? null,
    created_at: iso(params.endedAt),
  };
}

function makeSeedProof(params: {
  id: string;
  sessionId: string;
  familyId: string;
  childId: string;
  proofType: ProofType;
  summaryText?: string | null;
  photoName?: string | null;
  createdAt: Date;
  retentionDays: number;
}): StudyProof {
  const expires = new Date(params.createdAt.getTime() + params.retentionDays * 24 * 3600 * 1000);
  return {
    id: params.id,
    session_id: params.sessionId,
    family_id: params.familyId,
    child_id: params.childId,
    proof_type: params.proofType,
    summary_text: params.summaryText ?? null,
    photo_name: params.photoName ?? null,
    photo_data_url: null,
    child_confirmed_at: iso(params.createdAt),
    retention_days: params.retentionDays,
    created_at: iso(params.createdAt),
    expires_at: iso(expires),
    deleted_at: null,
  };
}

export function createInitialState(now: Date = new Date()): AppState {
  const familyId = 'fam_demo';
  const parentId = 'mem_parent';
  const childId = 'mem_child';
  const nowMs = now.getTime();

  const family = { id: familyId, name: '우리 가족', created_at: iso(daysAgo(now, 14, 9)) };

  const members: FamilyMember[] = [
    {
      id: parentId,
      family_id: familyId,
      role: 'parent',
      display_name: '엄마',
      is_under_14: false,
      birth_date: '1981-11-25',
      joined_at: iso(daysAgo(now, 14, 9)),
    },
    {
      id: childId,
      family_id: familyId,
      role: 'child',
      display_name: '지우',
      is_under_14: true,
      birth_date: '2014-05-12',
      joined_at: iso(daysAgo(now, 13, 17)),
    },
  ];

  const rules: Rules = {
    family_id: familyId,
    rate_per_hour: 3000,
    // v2.0.14 — 주·월 상한 기본값은 '없음(무제한)' = 0. 공부한 만큼 그대로 적립된다.
    weekly_cap: 0,
    monthly_cap: 0,
    payout_cycle: 'weekly',
    lecture_mode_enabled: true,
    // 저화질 스냅샷(공부 중 저수지 샘플링 3장, 7일 후 자동 삭제) — v2.0.24부터 기본 ON(부모가 끌 수 있음)
    optional_snapshot_enabled: DEFAULT_OPTIONAL_SNAPSHOT_ENABLED,
    proof_required: true,
    proof_retention_days: 7,
    snapshot_retention_days: 7,
    updated_at: iso(daysAgo(now, 8, 20)),
    updated_by: parentId,
  };

  const invites: FamilyInvite[] = [
    {
      id: 'inv_seed_child',
      family_id: familyId,
      code: 'C-7Q2F-9H3K',
      target_role: 'child',
      issued_by_role: 'parent',
      issued_by_name: '엄마',
      is_one_time: true,
      used_by_name: '지우',
      used_at: iso(daysAgo(now, 13, 17)),
      expires_at: iso(daysAgo(now, 13, 21)),
      created_at: iso(daysAgo(now, 14, 9, 30)),
    },
    {
      id: 'inv_seed_parent_open',
      family_id: familyId,
      code: 'P-4M8D-2X7N',
      target_role: 'parent',
      issued_by_role: 'child',
      issued_by_name: '지우',
      is_one_time: true,
      used_by_name: null,
      used_at: null,
      expires_at: iso(new Date(nowMs + 24 * 3600 * 1000)),
      created_at: iso(new Date(nowMs - 30 * 60 * 1000)),
    },
    {
      id: 'inv_seed_child_open',
      family_id: familyId,
      code: 'C-9B3T-6M4R',
      target_role: 'child',
      issued_by_role: 'parent',
      issued_by_name: '엄마',
      is_one_time: true,
      used_by_name: null,
      used_at: null,
      expires_at: iso(new Date(nowMs + 24 * 3600 * 1000)),
      created_at: iso(new Date(nowMs - 20 * 60 * 1000)),
    },
  ];

  const ruleHistory: RuleChange[] = [
    {
      id: 'rc_seed_1',
      family_id: familyId,
      changed_by: parentId,
      changed_by_name: '엄마',
      field: 'rate_per_hour',
      label: '시간당 단가',
      old_value: '2500',
      new_value: '3000',
      changed_at: iso(daysAgo(now, 8, 20)),
    },
    {
      id: 'rc_seed_2',
      family_id: familyId,
      changed_by: parentId,
      changed_by_name: '엄마',
      field: 'payout_cycle',
      label: '송금 주기',
      old_value: 'daily',
      new_value: 'weekly',
      changed_at: iso(daysAgo(now, 8, 20, 1)),
    },
  ];

  const retentionDays = rules.proof_retention_days;

  const s1End = daysAgo(now, 8, 18);
  const s2End = daysAgo(now, 6, 18);
  const s3End = daysAgo(now, 3, 14);
  const s4End = daysAgo(now, 1, 18);
  const s5End = hoursAgo(now, 3);
  const s6End = hoursAgo(now, 2);

  const proofs: StudyProof[] = [
    makeSeedProof({
      id: 'prf_seed_1',
      sessionId: 'ses_seed_1',
      familyId,
      childId,
      proofType: 'summary',
      summaryText: '오늘 공부 완료',
      createdAt: s1End,
      retentionDays,
    }),
    makeSeedProof({
      id: 'prf_seed_2',
      sessionId: 'ses_seed_2',
      familyId,
      childId,
      proofType: 'photo',
      photoName: '수학_문제집.jpg',
      createdAt: s2End,
      retentionDays,
    }),
    makeSeedProof({
      id: 'prf_seed_3',
      sessionId: 'ses_seed_3',
      familyId,
      childId,
      proofType: 'summary',
      summaryText: '오늘 공부 완료',
      createdAt: s3End,
      retentionDays,
    }),
    makeSeedProof({
      id: 'prf_seed_4',
      sessionId: 'ses_seed_4',
      familyId,
      childId,
      proofType: 'photo',
      photoName: '국어_문제집_3쪽.jpg',
      createdAt: s4End,
      retentionDays,
    }),
    makeSeedProof({
      id: 'prf_seed_6',
      sessionId: 'ses_seed_6',
      familyId,
      childId,
      proofType: 'summary',
      summaryText: '오늘 공부 완료',
      createdAt: s6End,
      retentionDays,
    }),
  ];

  const sessions: StudySession[] = [
    makeSeedSession({
      id: 'ses_seed_1',
      familyId,
      childId,
      startedAt: new Date(s1End.getTime() - 3000 * 1000),
      endedAt: s1End,
      activeSeconds: 3000,
      timerMode: '50_10',
      plannedFocusMin: 50,
      plannedBreakMin: 10,
      confidenceLevel: 'good',
      confidenceReason: '집중 시간 양호',
      rawAmount: 2500,
      creditedAmount: 2500,
      proofId: 'prf_seed_1',
      payoutRequestId: 'payout_seed_1',
    }),
    makeSeedSession({
      id: 'ses_seed_2',
      familyId,
      childId,
      startedAt: new Date(s2End.getTime() - 5400 * 1000),
      endedAt: s2End,
      activeSeconds: 5400,
      timerMode: '90_20',
      plannedFocusMin: 90,
      plannedBreakMin: 20,
      confidenceLevel: 'good',
      confidenceReason: '집중 시간 양호',
      rawAmount: 4500,
      creditedAmount: 4500,
      proofId: 'prf_seed_2',
      payoutRequestId: 'payout_seed_1',
    }),
    makeSeedSession({
      id: 'ses_seed_3',
      familyId,
      childId,
      startedAt: new Date(s3End.getTime() - 1500 * 1000),
      endedAt: s3End,
      activeSeconds: 1500,
      timerMode: '25_5',
      plannedFocusMin: 25,
      plannedBreakMin: 5,
      confidenceLevel: 'good',
      confidenceReason: '집중 시간 양호',
      rawAmount: 1250,
      creditedAmount: 1250,
      proofId: 'prf_seed_3',
    }),
    makeSeedSession({
      id: 'ses_seed_4',
      familyId,
      childId,
      startedAt: new Date(s4End.getTime() - 3000 * 1000),
      endedAt: s4End,
      activeSeconds: 3000,
      timerMode: '50_10',
      plannedFocusMin: 50,
      plannedBreakMin: 10,
      confidenceLevel: 'good',
      confidenceReason: '집중 시간 양호',
      rawAmount: 2500,
      creditedAmount: 2500,
      proofId: 'prf_seed_4',
    }),
    makeSeedSession({
      id: 'ses_seed_5',
      familyId,
      childId,
      startedAt: new Date(s5End.getTime() - 1500 * 1000),
      endedAt: s5End,
      activeSeconds: 1500,
      timerMode: '25_5',
      plannedFocusMin: 25,
      plannedBreakMin: 5,
      confidenceLevel: 'needs_review',
      confidenceReason: '결과 인증이 없어요',
      rawAmount: 1250,
      creditedAmount: 1250,
    }),
    makeSeedSession({
      id: 'ses_seed_6',
      familyId,
      childId,
      startedAt: new Date(s6End.getTime() - 3000 * 1000),
      endedAt: s6End,
      activeSeconds: 3000,
      pausedSeconds: 3600,
      timerMode: '50_10',
      plannedFocusMin: 50,
      plannedBreakMin: 10,
      lectureMode: true,
      confidenceLevel: 'needs_review',
      confidenceReason: '쉬는 시간이 공부 시간보다 길었어요',
      rawAmount: 2500,
      creditedAmount: 2500,
      proofId: 'prf_seed_6',
    }),
  ];

  // ---- 원장(append-only) 시드 ----
  const ledger: LedgerEntry[] = [];
  const autoCredit = (s: StudySession, bucket: 'confirmed' | 'pending') => {
    ledger.push(buildAutoCreditEntry(s, bucket, s.ended_at));
  };

  // 1·2: good → confirmed, 이후 7日前 송금 완료 체크(7000원)
  autoCredit(sessions[0], 'confirmed');
  autoCredit(sessions[1], 'confirmed');
  {
    const sentAt = iso(daysAgo(now, 7, 10));
    const group = 'grp_seed_payout_1';
    ledger.push({
      id: 'led_seed_pay_1_out',
      family_id: familyId,
      child_id: childId,
      session_id: null,
      payout_request_id: 'payout_seed_1',
      transfer_group_id: group,
      entry_type: 'payout',
      bucket: 'confirmed',
      amount: -7000,
      auto_credited: false,
      memo: '엄마 송금 완료 체크 (12월 15일~12월 21일 묶음)',
      created_at: sentAt,
    });
    ledger.push({
      id: 'led_seed_pay_1_in',
      family_id: familyId,
      child_id: childId,
      session_id: null,
      payout_request_id: 'payout_seed_1',
      transfer_group_id: group,
      entry_type: 'payout',
      bucket: 'paid_out',
      amount: 7000,
      auto_credited: false,
      memo: '송금 완료: 첫 주 묶음',
      created_at: sentAt,
    });
  }
  // 3·4: confirmed (미송금)
  autoCredit(sessions[2], 'confirmed');
  autoCredit(sessions[3], 'confirmed');
  // 5·6: needs_review → pending (부모 확인 대기)
  autoCredit(sessions[4], 'pending');
  autoCredit(sessions[5], 'pending');

  const payoutRequests: PayoutRequest[] = [
    {
      id: 'payout_seed_1',
      family_id: familyId,
      child_id: childId,
      payout_cycle: 'weekly',
      period_start: iso(daysAgo(now, 15, 0)).slice(0, 10),
      period_end: iso(daysAgo(now, 9, 0)).slice(0, 10),
      period_label: '지난주 첫 묶음',
      amount: 7000,
      status: 'marked_sent',
      method: 'manual_transfer',
      transfer_ref: '토스 송금',
      marked_sent_at: iso(daysAgo(now, 7, 10)),
      marked_sent_by: parentId,
      session_ids: ['ses_seed_1', 'ses_seed_2'],
      memo: null,
      created_at: iso(daysAgo(now, 7, 10)),
    },
  ];

  const consents: ConsentRecord[] = [
    {
      id: 'cs_guardian',
      family_id: familyId,
      child_id: childId,
      kind: 'guardian_under14',
      title: '만 14세 미만 자녀 개인정보 처리 법정대리인 동의',
      granted: true,
      granted_at: iso(daysAgo(now, 13, 17, 30)),
      granted_by_name: '엄마',
      note: '법정대리인(부모)이 자녀 계정 생성 전에 동의했어요.',
    },
    {
      id: 'cs_notice',
      family_id: familyId,
      child_id: childId,
      kind: 'child_notice_self',
      title: '자녀 본인 고지 · 본인 동의',
      granted: true,
      granted_at: iso(daysAgo(now, 13, 17, 40)),
      granted_by_name: '지우',
      note: '무엇을 기록하는지 자녀 본인에게 고지하고 본인 동의를 받았어요.',
    },
    {
      id: 'cs_pause',
      family_id: familyId,
      child_id: childId,
      kind: 'child_collection_pause',
      title: '자녀 수집 중단 수단 (선택 스냅샷·증거 삭제)',
      granted: true,
      granted_at: iso(daysAgo(now, 13, 17, 45)),
      granted_by_name: '지우',
      note: '자녀가 언제든 수집을 멈추고 저장된 증거를 삭제할 수 있어요.',
    },
  ];

  const metricsEvents: MetricEvent[] = [];
  const ev = (type: MetricEventType, at: Date, sessionId: string | null = null, payload: MetricEvent['payload'] = {}) => {
    metricsEvents.push({
      id: makeId('evt'),
      family_id: familyId,
      event_type: type,
      session_id: sessionId,
      payload,
      created_at: iso(at),
    });
  };
  ev('invite_created', daysAgo(now, 14, 9, 30), null, { target_role: 'child' });
  ev('invite_redeemed', daysAgo(now, 13, 17), null, { role: 'child' });
  ev('session_completed', s1End, 'ses_seed_1', { active_seconds: 3000, credited: 2500, bucket: 'confirmed' });
  ev('proof_submitted', s1End, 'ses_seed_1', { proof_type: 'summary' });
  ev('session_completed', s2End, 'ses_seed_2', { active_seconds: 5400, credited: 4500, bucket: 'confirmed' });
  ev('proof_submitted', s2End, 'ses_seed_2', { proof_type: 'photo' });
  ev('payout_marked_sent', daysAgo(now, 7, 10), null, { amount: 7000, method: 'manual_transfer' });
  ev('session_completed', s3End, 'ses_seed_3', { active_seconds: 1500, credited: 1250, bucket: 'confirmed' });
  ev('proof_submitted', s3End, 'ses_seed_3', { proof_type: 'summary' });
  ev('session_completed', s4End, 'ses_seed_4', { active_seconds: 3000, credited: 2500, bucket: 'confirmed' });
  ev('proof_submitted', s4End, 'ses_seed_4', { proof_type: 'photo' });
  ev('session_completed', s5End, 'ses_seed_5', { active_seconds: 1500, credited: 1250, bucket: 'pending' });
  ev('session_completed', s6End, 'ses_seed_6', { active_seconds: 3000, credited: 2500, bucket: 'pending' });
  ev('proof_submitted', s6End, 'ses_seed_6', { proof_type: 'summary' });

  return {
    version: 1,
    family,
    members,
    invites,
    rules,
    ruleHistory,
    sessions,
    proofs,
    snapshots: [],
    ledger,
    payoutRequests,
    consents,
    metricsEvents,
    timer: null,
    pendingFinish: null,
    currentRole: null,
    parentUnlockedAt: null,
    parentPin: DEMO_PARENT_PIN,
    childCollectionPaused: false,
    lastEndedSessionId: null,
    autoFinishedNotice: null,
    activeChildId: null,
    bankAccount: {
      bank: '토스뱅크',
      accountNumber: '1000-1234-5678',
      holder: '지우(보호자 엄마)',
      tossDeepLinkBase: 'supertoss://send',
    },
    // v2.0.22 — 자연어 약속 시드 2개 (가족 예시: 주간 공부 약속 · 매일 설거지 약속)
    promises: [
      {
        id: 'prm_seed_study',
        family_id: familyId,
        child_id: childId,
        period: 'weekly',
        kind: 'study',
        other_label: null,
        unit: 'hour',
        target: 10,
        amount: 20000,
        photo_proof_enabled: false,
        active: true,
        created_by_name: '엄마',
        created_at: iso(daysAgo(now, 2, 9)),
        updated_at: iso(daysAgo(now, 2, 9)),
      },
      {
        id: 'prm_seed_chore',
        family_id: familyId,
        child_id: childId,
        period: 'daily',
        kind: 'other',
        other_label: '설거지',
        unit: 'count',
        target: 1,
        amount: 500,
        photo_proof_enabled: true,
        active: true,
        created_by_name: '엄마',
        created_at: iso(daysAgo(now, 1, 9)),
        updated_at: iso(daysAgo(now, 1, 9)),
      },
    ],
    promiseChangeRequests: [],
    choreProofs: [],
  };
}

// ---------------------------------------------------------------------------
// 로드 / 리셋
// ---------------------------------------------------------------------------
function loadInitialState(): AppState {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        let parsed: AppState | null = null;
        try {
          const candidate = JSON.parse(raw) as AppState;
          if (candidate && candidate.version === 1 && Array.isArray(candidate.ledger) && candidate.rules) {
            parsed = candidate;
          }
        } catch {
          parsed = null;
        }
        if (parsed) {
          // v2.0.19 — 예전 저장값에 없는 새 필드는 null 로 안전하게 채운다
          if (parsed.autoFinishedNotice === undefined) {
            parsed = { ...parsed, autoFinishedNotice: null };
          }
          // v2.0.24 — 예전 저장값에 snapshots 배열이 없으면 빈 배열로 채운다
          if (!Array.isArray(parsed.snapshots)) {
            parsed = { ...parsed, snapshots: [] };
            localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
          }
          // v2.0.21 — 가족 구성·자녀 분리 필드(activeChildId) 없으면 기본값으로
          const withFamily = migrateFamilyFields(parsed);
          if (withFamily !== parsed) {
            parsed = withFamily;
            localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
          }
          // v2.0.22 — 약속·변경 제안·기타 사진 인증 필드가 없는 예전 저장값은 빈 배열로
          const withPromises = migratePromiseFields(parsed);
          if (withPromises !== parsed) {
            parsed = withPromises;
            localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
          }
          // v2.0.15 — 마이그레이션 플래그가 없는 기기에서 한 번만 옛날 기본 상한을 정리한다.
          // 플래그가 이미 있으면 그 뒤에 사용자가 다시 15000/50000 을 골랐어도 건드리지 않는다.
          if (localStorage.getItem(CAPS_UNLIMITED_MIGRATION_FLAG_KEY) !== '1') {
            const migratedRules = migrateLegacyCaps(parsed.rules);
            if (migratedRules !== parsed.rules) {
              parsed = { ...parsed, rules: migratedRules };
              // 플래그만 남기고 상태를 다시 저장하지 않으면 다음 로드에서 옛 값이 되살아난다.
              localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
            }
            localStorage.setItem(CAPS_UNLIMITED_MIGRATION_FLAG_KEY, '1');
          }
          // v2.0.24 — 스냅샷 기본 ON 1회성 마이그레이션(부모가 직접 끈 기록이 있으면 보존)
          if (localStorage.getItem(SNAPSHOT_DEFAULT_ON_MIGRATION_FLAG_KEY) !== '1') {
            const migratedSnapshot = migrateSnapshotDefaultToOn(parsed);
            if (migratedSnapshot !== parsed) {
              parsed = migratedSnapshot;
              localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
            }
            localStorage.setItem(SNAPSHOT_DEFAULT_ON_MIGRATION_FLAG_KEY, '1');
          }
          // v2.0.16 — 저장된 timer 가 running 인 채 5초 이상 지났으면(앱/탭이 닫혀 있었음)
          // 닫혀 있던 시간은 0ms 로 처리하고 일시정지 상태로 복구한다.
          const recoveredTimer = recoverStaleTimerOnLoad(parsed.timer, Date.now());
          if (recoveredTimer !== parsed.timer) {
            parsed = { ...parsed, timer: recoveredTimer };
            localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
          }
          return parsed;
        }
      }
      // 저장값이 없거나 깨진 경우: 새 시드(0/0)로 시작하되, 이 기기의 마이그레이션은 끝난 것으로 표시해
      // 사용자가 새로 고른 상한(15000/50000 포함)을 나중에 덮어쓰지 않게 한다.
      if (localStorage.getItem(CAPS_UNLIMITED_MIGRATION_FLAG_KEY) !== '1') {
        localStorage.setItem(CAPS_UNLIMITED_MIGRATION_FLAG_KEY, '1');
      }
    }
  } catch {
    // 깨진 저장값은 새 시드로 대체
  }
  return createInitialState();
}

state = loadInitialState();

/**
 * v2.0.19 — 앱/탭을 완전히 종료했다가 다시 켠 경우(페이지 로드),
 * 이탈 시각 + 10분 이상 지났으면 이탈 직전까지의 공부 시간만 반영하고 세션을 자동 종료한다.
 * (백그라운드 JS 타이머가 OS 에 의해 멈췄어도 localStorage 의 backgrounded_at 으로 보완)
 */
function reconcileExpiredBackgroundSession(): void {
  const t = state.timer;
  if (!t) return;
  const now = Date.now();
  if (!shouldAutoFinishTimerOnLoad(t, now)) return;
  try {
    autoFinishExpiredSession(now);
  } catch {
    // 로드 중 자동 정산 실패가 앱 진입을 막지 않는다
  }
}

reconcileExpiredBackgroundSession();

// v2.0.22 — 앱 로드 시 미처리 기타 사진 인증이 7일을 넘겼으면 사진 데이터를 자동 삭제한다
purgeExpiredChoreProofs(Date.now());
// v2.0.24 — 보관 7일이 지난 선택 스냅샷도 앱 로드 시 자동 삭제한다
purgeExpiredOptionalSnapshots(new Date());

export function resetDemoData(now: Date = new Date()): void {
  liveSessionThisLoad = false;
  clearAutoFinishClaims();
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  setState(createInitialState(now));
}

// ---------------------------------------------------------------------------
// 이벤트 로그 (성공 지표 계측 준비)
// ---------------------------------------------------------------------------
function pushEvent(
  draft: AppState,
  type: MetricEventType,
  at: Date,
  sessionId: string | null = null,
  payload: MetricEvent['payload'] = {},
): void {
  draft.metricsEvents = [
    ...draft.metricsEvents,
    {
      id: makeId('evt'),
      family_id: draft.family.id,
      event_type: type,
      session_id: sessionId,
      payload,
      created_at: iso(at),
    },
  ];
}

// ---------------------------------------------------------------------------
// 역할 · 부모 재인증 (공용 기기 전환 슬롯)
// ---------------------------------------------------------------------------
export function enterRole(role: Role | null): void {
  update((d) => ({ ...d, currentRole: role }));
}

export function verifyParentPin(pin: string): boolean {
  const ok = pin.trim() === state.parentPin;
  if (ok) {
    update((d) => ({ ...d, parentUnlockedAt: Date.now(), currentRole: 'parent' }));
  }
  return ok;
}

export function lockParent(): void {
  update((d) => ({ ...d, parentUnlockedAt: null }));
}

export function setParentPin(newPin: string): void {
  const cleaned = newPin.replace(/\D/g, '').slice(0, 4);
  if (cleaned.length !== 4) throw new RuleViolationError('부모 재인증 PIN은 숫자 4자리로 정해 주세요.');
  update((d) => ({ ...d, parentPin: cleaned }));
}

// ---------------------------------------------------------------------------
// 가족 구성 (v2.0.21) — 부모 2명 이상 공동 권한 · 자녀 2명 이상 childId 분리
// ---------------------------------------------------------------------------

/** 지금 공부 중인 자녀 — activeChildId 가 없거나 사라졌으면 첫 합류 자녀(기존 단일 자녀 데이터와 호환) */
export function getActiveChildMember(current: AppState = state): FamilyMember {
  return (
    resolveActiveChildMember(current.members, current.activeChildId) ??
    current.members.find((m) => m.role === 'child') ??
    current.members[0]
  );
}

/** 자녀 전환 — 자녀가 2명 이상일 때 공부·기록·용돈의 기준 자녀를 바꾼다 */
export function setActiveChild(childId: string): void {
  const target = state.members.find((m) => m.id === childId && m.role === 'child');
  if (!target) throw new RuleViolationError('자녀를 찾을 수 없어요.');
  update((d) => ({ ...d, activeChildId: childId }));
}

/** 이름 + 역할만 먼저 등록(초대 대기) — 링크로 실제 합류하기 전까지는 기록·권한에 넣지 않는다 */
export function addPendingFamilyMember(input: { name: string; role: Role; now?: Date }): FamilyMember {
  const name = input.name.replace(/\s+/g, ' ').trim();
  if (!name) throw new RuleViolationError('이름을 입력해 주세요.');
  if (name.length > 12) throw new RuleViolationError('이름은 12자까지 적을 수 있어요.');
  if (state.members.some((m) => m.role === input.role && m.display_name === name)) {
    throw new RuleViolationError('같은 이름의 가족이 이미 있어요.');
  }
  const now = input.now ?? new Date();
  const member: FamilyMember = {
    id: makeId('mem'),
    family_id: state.family.id,
    role: input.role,
    display_name: name,
    is_under_14: input.role === 'child',
    birth_date: null,
    joined_at: iso(now),
    membership_status: 'pending',
  };
  update((d) => ({ ...d, members: [...d.members, member] }));
  return member;
}

/** 가족 삭제 — 초대 대기 구성원 또는 여분의 합류 구성원. 역할별 마지막 합류 구성원은 지울 수 없다 */
export function removeFamilyMember(memberId: string): void {
  const target = state.members.find((m) => m.id === memberId);
  if (!target) throw new RuleViolationError('가족을 찾을 수 없어요.');
  const joinedSameRole = resolveJoinedMembers(state.members, target.role);
  if (!isPendingMember(target) && joinedSameRole.length <= 1) {
    throw new RuleViolationError('가족은 한 명 이상 남아 있어야 해요.');
  }
  update((d) => {
    const members = d.members.filter((m) => m.id !== memberId);
    const activeChildId =
      d.activeChildId === memberId
        ? (members.find((m) => m.role === 'child' && !isPendingMember(m))?.id ?? null)
        : d.activeChildId;
    return { ...d, members, activeChildId };
  });
}

// ---------------------------------------------------------------------------
// 초대코드 (1회용 양방향 초대)
// ---------------------------------------------------------------------------
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function randomCodePart(len: number): string {
  let out = '';
  for (let i = 0; i < len; i += 1) {
    out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return out;
}

export function createInvite(
  targetRole: Role,
  now: Date = new Date(),
  options: { targetMemberId?: string | null } = {},
): FamilyInvite {
  const issuer = state.members.find((m) => m.role === (state.currentRole ?? 'parent')) ?? state.members[0];
  const code = `${targetRole === 'parent' ? 'P' : 'C'}-${randomCodePart(4)}-${randomCodePart(4)}`;
  const invite: FamilyInvite = {
    id: makeId('inv'),
    family_id: state.family.id,
    code,
    target_role: targetRole,
    issued_by_role: issuer.role,
    issued_by_name: issuer.display_name,
    is_one_time: true,
    used_by_name: null,
    used_at: null,
    expires_at: iso(new Date(now.getTime() + 24 * 3600 * 1000)),
    created_at: iso(now),
    target_member_id: options.targetMemberId ?? null,
  };
  update((d) => {
    const draft: AppState = { ...d, invites: [invite, ...d.invites] };
    pushEvent(draft, 'invite_created', now, null, { target_role: targetRole, code });
    return draft;
  });
  return invite;
}

export interface RedeemResult {
  invite: FamilyInvite;
  role: Role;
  memberName: string;
  memberId: string;
}

/**
 * 1회용 초대 사용 (v2.0.21) — 역할 선택 없이 지정된 역할로 새 가족 구성원을 합류시킨다.
 * · 부모 초대 → 부모 2명째도 같은 규칙·승인 권한을 가진다(같은 가족 상태 공유).
 * · 자녀 초대 → 자녀마다 새 childId 로 합류하고, 합류한 자녀가 현재 자녀로 선택된다(기록·용돈 분리).
 * · 이름만 먼저 등록(초대 대기)해 둔 구성원과 연결된 초대면 그 구성원을 합류 상태로 바꿀다.
 */
export function redeemInvite(
  rawCode: string,
  role: Role,
  displayName: string,
  now: Date = new Date(),
): RedeemResult {
  const code = rawCode.trim().toUpperCase();
  const invite = state.invites.find((i) => i.code.toUpperCase() === code);
  if (!invite) throw new RuleViolationError('초대 링크를 찾을 수 없어요. 새 링크를 받아 주세요.');
  if (invite.used_at) throw new RuleViolationError('이미 사용된 1회용 초대예요.');
  if (new Date(invite.expires_at).getTime() < now.getTime()) {
    throw new RuleViolationError('초대 링크가 만료됐어요. 새 링크를 받아 주세요.');
  }
  if (invite.target_role !== role) {
    throw new RuleViolationError(
      invite.target_role === 'child'
        ? '이 링크는 자녀 초대 링크예요. 자녀로 합류해 주세요.'
        : '이 링크는 부모 초대 링크예요. 부모로 합류해 주세요.',
    );
  }
  const name = displayName.replace(/\s+/g, ' ').trim() || (role === 'parent' ? '부모님' : '학생');
  const pendingTarget = invite.target_member_id
    ? state.members.find((m) => m.id === invite.target_member_id)
    : undefined;
  const newMemberId = pendingTarget?.id ?? makeId('mem');
  update((d) => {
    const invites = d.invites.map((i) =>
      i.id === invite.id ? { ...i, used_by_name: name, used_at: iso(now) } : i,
    );
    let members = d.members;
    if (pendingTarget) {
      members = members.map((m) =>
        m.id === pendingTarget.id
          ? { ...m, display_name: name, membership_status: 'joined' as const, joined_at: iso(now) }
          : m,
      );
    } else {
      members = [
        ...members,
        {
          id: newMemberId,
          family_id: d.family.id,
          role,
          display_name: name,
          is_under_14: role === 'child',
          birth_date: null,
          joined_at: iso(now),
          membership_status: 'joined' as const,
        },
      ];
    }
    const activeChildId = role === 'child' ? newMemberId : d.activeChildId;
    const parentUnlockedAt = role === 'parent' ? now.getTime() : d.parentUnlockedAt;
    const draft: AppState = { ...d, invites, members, activeChildId, parentUnlockedAt, currentRole: role };
    pushEvent(draft, 'invite_redeemed', now, null, { role, code });
    return draft;
  });
  return { invite, role, memberName: name, memberId: newMemberId };
}

/** 초대 링크 합류 — redeemInvite 와 같은 동작(역할은 링크가 정한다) */
export const redeemInviteLink = redeemInvite;

// ---------------------------------------------------------------------------
// 타이머 (25/5 · 50/10 · 90/20 · 직접 설정 · 자유 공부) + 잠깐 쉬기
// ---------------------------------------------------------------------------
export interface StartTimerParams {
  mode: TimerMode;
  customFocusMin?: number;
  customBreakMin?: number;
  lectureMode: boolean;
  screenShare: boolean;
}

export function startTimer(params: StartTimerParams, now: number = Date.now()): void {
  if (state.timer) return;
  const preset = getTimerPreset(params.mode);
  let focusSec: number | null = null;
  let breakSec: number | null = null;
  if (params.mode === 'custom') {
    focusSec = Math.max(1, Math.round(params.customFocusMin ?? 25)) * 60;
    breakSec = Math.max(0, Math.round(params.customBreakMin ?? 5)) * 60;
  } else if (params.mode !== 'free') {
    focusSec = (preset.focusMin ?? 25) * 60;
    breakSec = (preset.breakMin ?? 5) * 60;
  }
  const timer: TimerState = {
    mode: params.mode,
    phase: 'focus',
    running: true,
    session_started_at: now,
    last_tick_at: now,
    paused_at: null,
    segment_elapsed_ms: 0,
    focus_accum_ms: 0,
    paused_ms: 0,
    cycle: 1,
    planned_focus_sec: focusSec,
    planned_break_sec: breakSec,
    lecture_mode: params.lectureMode,
    screen_share_enabled: params.screenShare,
    backgrounded_at: null,
    elapsed_ms_at_leave: null,
    auto_finish_claimed: false,
  };
  liveSessionThisLoad = true;
  update((d) => ({ ...d, timer, pendingFinish: null, lastEndedSessionId: null, autoFinishedNotice: null }));
}

/** 타이머 진행(1초 틱마다 호출). 집중이 끝나면 자동으로 쉬는 시간으로 넘어간다 */
export function tickTimer(now: number = Date.now()): void {
  const t = state.timer;
  if (!t || !t.running) return;
  const rawDelta = now - t.last_tick_at;
  if (!Number.isFinite(rawDelta) || rawDelta <= 0) return;
  // v2.0.16 — 한 tick 에서 더할 수 있는 시간을 MAX_TICK_DELTA_MS(10초)로 제한한다.
  // (백그라운드·탭 정지로 delta 가 몇 시간으로 뛰어도 그 시간이 집중 시간으로 합산되지 않음)
  const delta = Math.min(MAX_TICK_DELTA_MS, rawDelta);
  const next: TimerState = { ...t, last_tick_at: now, segment_elapsed_ms: t.segment_elapsed_ms + delta };
  let transitioned = false;

  if (next.phase === 'focus' && next.planned_focus_sec != null) {
    const limit = next.planned_focus_sec * 1000;
    if (next.segment_elapsed_ms >= limit) {
      const extra = next.segment_elapsed_ms - limit;
      next.focus_accum_ms += limit;
      transitioned = true;
      if (next.planned_break_sec && next.planned_break_sec > 0) {
        next.phase = 'break';
        next.segment_elapsed_ms = extra;
        const breakLimit = next.planned_break_sec * 1000;
        if (next.segment_elapsed_ms >= breakLimit) {
          next.phase = 'focus';
          next.cycle += 1;
          next.segment_elapsed_ms = next.segment_elapsed_ms - breakLimit;
        }
      } else {
        next.phase = 'focus';
        next.cycle += 1;
        next.segment_elapsed_ms = extra;
      }
    }
  } else if (next.phase === 'break' && next.planned_break_sec != null) {
    const breakLimit = next.planned_break_sec * 1000;
    if (next.segment_elapsed_ms >= breakLimit) {
      const extra = next.segment_elapsed_ms - breakLimit;
      next.phase = 'focus';
      next.cycle += 1;
      next.segment_elapsed_ms = extra;
      transitioned = true;
    }
  }

  const shouldPersist = transitioned || now - persistedTimerAt > 5000;
  if (shouldPersist) persistedTimerAt = now;
  setState({ ...state, timer: next }, shouldPersist);
}

/** 잠깐 쉬기 (일시정지) */
export function pauseTimer(now: number = Date.now()): void {
  if (!state.timer || !state.timer.running) return;
  tickTimer(now);
  const t = state.timer;
  if (!t) return;
  update((d) => ({
    ...d,
    timer: d.timer ? { ...d.timer, running: false, paused_at: now } : null,
  }));
}

export function resumeTimer(now: number = Date.now()): void {
  const t = state.timer;
  if (!t || t.running) return;
  liveSessionThisLoad = true;
  const pausedExtra = t.paused_at ? Math.max(0, now - t.paused_at) : 0;
  update((d) => ({
    ...d,
    timer: d.timer
      ? {
          ...d.timer,
          running: true,
          paused_at: null,
          paused_ms: d.timer.paused_ms + pausedExtra,
          last_tick_at: now,
        }
      : null,
  }));
}

export function setTimerLectureMode(enabled: boolean): void {
  update((d) => ({ ...d, timer: d.timer ? { ...d.timer, lecture_mode: enabled } : null }));
}

export function setTimerScreenShare(enabled: boolean): void {
  update((d) => ({ ...d, timer: d.timer ? { ...d.timer, screen_share_enabled: enabled } : null }));
}

/** 쉬는 시간을 일찍 끝내고 다음 집중 사이클로 넘어간다 */
export function skipBreak(now: number = Date.now()): void {
  const t = state.timer;
  if (!t || t.phase !== 'break') return;
  update((d) => ({
    ...d,
    timer: d.timer
      ? {
          ...d.timer,
          phase: 'focus',
          cycle: d.timer.cycle + 1,
          segment_elapsed_ms: 0,
          last_tick_at: now,
        }
      : null,
  }));
}

export function cancelTimer(): void {
  liveSessionThisLoad = false;
  update((d) => ({ ...d, timer: null, pendingFinish: null }));
}

// ---------------------------------------------------------------------------
// v2.0.19 — 창 닫기 / 백그라운드 이탈 가드 · 10분 경과 자동 반영·종료 · 복원 세션 재개
// ---------------------------------------------------------------------------

/** 이번 페이지 로드에서 사용자가 직접 시작·재개한 살아 있는 세션인지 (저장값 복원 세션은 카메라를 자동으로 열지 않는다) */
export function isSessionLiveThisLoad(): boolean {
  return liveSessionThisLoad;
}

function getClaimStorage(): ClaimStorage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export interface BackgroundMarkResult {
  backgroundedAt: number;
  elapsedMs: number;
}

/**
 * 창이 숨겨지거나 페이지를 떠나는 순간 — 타이머를 일시정지하고
 * `backgrounded_at`(이탈 시각)과 `elapsed_ms_at_leave`(그때까지의 누적 공부 시간)를 저장한다.
 * · visibilitychange(hidden) → pagehide 순서로 두 번 불려도 최초 이탈 시각을 유지한다.
 * · 진행 중인 세션이 없으면 null.
 */
export function markSessionBackgrounded(now: number = Date.now()): BackgroundMarkResult | null {
  const t = state.timer;
  if (!t) return null;
  if (t.running) pauseTimer(now);
  const cur = state.timer;
  if (!cur) return null;
  // pauseTimer 는 running 일 때만 멈추므로, 일시정지 상태로 남아 있던 타이머도 여기서 시각을 기록한다
  const pausedCur = { ...cur, running: false };
  const elapsedNow = getFocusElapsedMs(pausedCur, now);
  const mark = resolveBackgroundMark(cur, now, elapsedNow);
  const nextTimer: TimerState = {
    ...cur,
    running: false,
    paused_at: cur.paused_at ?? now,
    last_tick_at: now,
    backgrounded_at: mark.backgroundedAt,
    elapsed_ms_at_leave: mark.elapsedMs,
  };
  persistedTimerAt = now;
  update((d) => ({ ...d, timer: nextTimer }));
  return { backgroundedAt: mark.backgroundedAt, elapsedMs: mark.elapsedMs };
}

/** 10분 안에 돌아왔을 때 — 이탈 표시만 지우고 세션은 일시정지 상태로 둔다(사용자 탭 시 재개) */
export function clearSessionBackgrounded(_now: number = Date.now()): void {
  const t = state.timer;
  if (!t || (t.backgrounded_at == null && t.elapsed_ms_at_leave == null)) return;
  update((d) => ({
    ...d,
    timer: d.timer ? { ...d.timer, backgrounded_at: null, elapsed_ms_at_leave: null } : null,
  }));
}

/**
 * 앱을 다시 켰을 때 복원된(저장돼 있던) 세션을 사용자가 직접 이어 간다 — 이제 살아 있는 세션으로 표시한다.
 * (카메라는 사용자가 이 함수를 부른 뒤에만 열린다)
 */
export function resumeRestoredSession(now: number = Date.now()): boolean {
  const t = state.timer;
  if (!t) return false;
  if (t.running) tickTimer(now);
  liveSessionThisLoad = true;
  update((d) => ({
    ...d,
    timer: d.timer
      ? {
          ...d.timer,
          running: false,
          paused_at: now,
          last_tick_at: now,
          backgrounded_at: null,
          elapsed_ms_at_leave: null,
        }
      : null,
  }));
  return true;
}

/** 자동 반영 한 줄 배지 닫기 */
export function dismissAutoFinishedNotice(): void {
  if (!state.autoFinishedNotice) return;
  update((d) => ({ ...d, autoFinishedNotice: null }));
}

/**
 * 이탈 후 10분 이상 지난 세션을 '이탈 직전까지의 공부 시간만' 반영하고 자동 종료한다.
 * · ended_at = backgrounded_at · active_seconds = elapsed_ms_at_leave/1000 (방치 시간 0초 합산)
 * · 이미 정산된 세션은 클레임(localStorage + 메모리)으로 막아 중복 반영하지 않는다
 * · 10분이 아직 안 지났거나 진행 중인 세션이 없으면 null
 */
export function autoFinishExpiredSession(
  now: number = Date.now(),
  options: FinishSessionOptions = {},
): FinishResult | null {
  const t = state.timer;
  if (!t || t.backgrounded_at == null || !isLeaveExpired(t.backgrounded_at, now)) return null;
  if (t.auto_finish_claimed) return null;

  // 중복 반영·이중 적립 방지 — 같은 세션(session_started_at)은 한 번만 정산한다
  if (!claimAutoFinishOnce(t.session_started_at, getClaimStorage())) {
    liveSessionThisLoad = false;
    update((d) => ({ ...d, timer: null, pendingFinish: null }));
    return null;
  }

  const endedAt = autoFinishEndedAt(t, now);
  const activeMs = autoFinishActiveMs(t, now);
  const activeSeconds = Math.max(0, Math.floor(activeMs / 1000));
  if (activeSeconds <= 0) {
    // 반영할 공부 시간이 없으면 세션을 만들지 않고 타이머만 정리한다
    liveSessionThisLoad = false;
    update((d) => ({ ...d, timer: null, pendingFinish: null }));
    return null;
  }

  const snapshot: FinishSnapshot = {
    mode: t.mode,
    startedAtMs: t.session_started_at,
    endedAtMs: endedAt,
    activeSeconds,
    pausedSeconds: Math.max(0, Math.floor(t.paused_ms / 1000)),
    plannedFocusMin: t.planned_focus_sec != null ? Math.round(t.planned_focus_sec / 60) : null,
    plannedBreakMin: t.planned_break_sec != null ? Math.round(t.planned_break_sec / 60) : null,
    cycle: t.cycle,
    lectureMode: t.lecture_mode,
    screenShared: t.screen_share_enabled,
  };
  update((d) => ({
    ...d,
    timer: d.timer
      ? {
          ...d.timer,
          running: false,
          paused_at: d.timer.paused_at ?? endedAt,
          last_tick_at: now,
          backgrounded_at: t.backgrounded_at ?? endedAt,
          elapsed_ms_at_leave: safeElapsedAtLeave(t),
          auto_finish_claimed: true,
        }
      : null,
    pendingFinish: { snapshot, frozenAt: now },
  }));
  const result = submitProofOrFinish(null, now, { ...options, autoFinished: true });
  liveSessionThisLoad = false;
  return result;
}

/** 현재 세그먼트 경과(ms) — v2.0.16: running 중 delta 는 MAX_TICK_DELTA_MS 로 안전 캡핑 */
export function getSegmentElapsedMs(t: TimerState, now: number): number {
  if (!t.running) return t.segment_elapsed_ms;
  const rawDelta = now - t.last_tick_at;
  const delta = Number.isFinite(rawDelta) ? Math.min(MAX_TICK_DELTA_MS, Math.max(0, rawDelta)) : 0;
  return t.segment_elapsed_ms + delta;
}

/** 총 집중 시간(ms) — 쉬는 시간·일시정지는 제외 */
export function getFocusElapsedMs(t: TimerState, now: number): number {
  const seg = getSegmentElapsedMs(t, now);
  return t.phase === 'focus' ? t.focus_accum_ms + seg : t.focus_accum_ms;
}

/** 남은 시간(초). 자유 공부면 null */
export function getRemainingSec(t: TimerState, now: number): number | null {
  const seg = getSegmentElapsedMs(t, now) / 1000;
  if (t.phase === 'focus') {
    if (t.planned_focus_sec == null) return null;
    return Math.max(0, Math.ceil(t.planned_focus_sec - seg));
  }
  if (t.planned_break_sec == null) return null;
  return Math.max(0, Math.ceil(t.planned_break_sec - seg));
}

/** '공부 끝내기' → 타이머를 멈추고 결과 인증(10초)용 스냅샷을 만든다 */
export function requestFinish(now: number = Date.now()): FinishSnapshot | null {
  const t = state.timer;
  if (!t) return null;
  if (t.running) tickTimer(now);
  const cur = state.timer ?? t;
  const activeMs = getFocusElapsedMs({ ...cur, running: false }, now);
  const pausedMs = cur.paused_ms + (cur.paused_at ? Math.max(0, now - cur.paused_at) : 0);
  const snapshot: FinishSnapshot = {
    mode: cur.mode,
    startedAtMs: cur.session_started_at,
    endedAtMs: now,
    activeSeconds: Math.max(0, Math.floor(activeMs / 1000)),
    pausedSeconds: Math.max(0, Math.floor(pausedMs / 1000)),
    plannedFocusMin: cur.planned_focus_sec != null ? Math.round(cur.planned_focus_sec / 60) : null,
    plannedBreakMin: cur.planned_break_sec != null ? Math.round(cur.planned_break_sec / 60) : null,
    cycle: cur.cycle,
    lectureMode: cur.lecture_mode,
    screenShared: cur.screen_share_enabled,
  };
  update((d) => ({
    ...d,
    timer: d.timer ? { ...d.timer, running: false, paused_at: now, last_tick_at: now } : null,
    pendingFinish: { snapshot, frozenAt: now },
  }));
  return snapshot;
}

/** '계속 공부하기' — 결과 인증을 닫고 타이머 재개 */
export function cancelFinish(now: number = Date.now()): void {
  const pf = state.pendingFinish;
  if (!pf) return;
  const t = state.timer;
  if (!t) {
    update((d) => ({ ...d, pendingFinish: null }));
    return;
  }
  const pausedExtra = t.paused_at ? Math.max(0, now - t.paused_at) : 0;
  update((d) => ({
    ...d,
    pendingFinish: null,
    timer: d.timer
      ? {
          ...d.timer,
          running: true,
          paused_at: null,
          paused_ms: d.timer.paused_ms + pausedExtra,
          last_tick_at: now,
        }
      : null,
  }));
}

export interface SubmitProofInput {
  proofType: ProofType;
  /** v2.0.24 — 자녀가 공부 내용을 타이핑하지 않는다. 요약 증빙은 자동 문구로만 남는다 */
  summaryText?: string;
  photoName?: string;
  photoDataUrl?: string;
  /** 업로드 전 자녀 본인 확인 체크 (필수) */
  childConfirmed: boolean;
}

export interface FinishResult {
  session: StudySession;
  proof: StudyProof | null;
  decision: ReturnType<typeof decideSessionCredit>;
  confidenceReason: string;
}

export interface FinishSessionOptions {
  /** 화면 인증(웹캠 고개 판정)으로 집중이 확인된 세션 — 수동 결과 인증을 대신하는 신뢰 근거 */
  screenVerified?: boolean;
  /** v2.0.24 — 공부 중 메모리 저수지(3칸)에 남은 저화질 JPEG data URL. 종료 시 세션에 붙여 7일 보관 */
  snapshotDataUrls?: string[];
  /**
   * 화면 인증 집계 — 있으면 이 값으로 evaluateFocusVerification 을 실행해
   * confirmed / pending 을 다시 결정한다 (screenVerified 불리언보다 우선).
   * 서버(Supabase RPC)도 같은 카운터로 버킷을 재계산해야 한다.
   */
  focusMetrics?: FocusAggregation;
  /** v2.0.19 — 창 닫기·백그라운드 이탈 10분 경과로 자동 반영·종료된 세션 */
  autoFinished?: boolean;
}

/**
 * '공부 끝내기' — 수동 결과 인증(사진·요약) 입력 없이 곧바로 세션 종료 + 포인트 자동 적립.
 * 화면 인증 집계가 기준을 충족하면 신뢰도 양호 → 확정(confirmed) 적립,
 * 아니면 기존 신뢰도 규칙대로 확인 대기(pending)로 적립된다.
 */
export function finishSessionNow(
  options: FinishSessionOptions = {},
  now: number = Date.now(),
): FinishResult | null {
  if (!state.timer) return null;
  requestFinish(now);
  return submitProofOrFinish(null, now, {
    screenVerified: options.screenVerified,
    focusMetrics: options.focusMetrics,
    snapshotDataUrls: options.snapshotDataUrls,
  });
}

/**
 * 세션 종료 → 포인트 자동 적립.
 * proof 가 null 이고 화면 인증(screenVerified)도 없으면 신뢰도 needs_review → 확인 대기(pending)로 적립된다.
 */
export function submitProofOrFinish(
  input: SubmitProofInput | null,
  now: number = Date.now(),
  options: FinishSessionOptions = {},
): FinishResult {
  const pf = state.pendingFinish;
  if (!pf || !state.timer) throw new RuleViolationError('진행 중인 공부 세션이 없어요.');
  const snap = pf.snapshot;
  const autoFinished = options.autoFinished === true;
  const rules = state.rules;
  const child = getActiveChildMember(state);

  let proof: StudyProof | null = null;
  let proofSubmitted = false;
  if (input) {
    if (!input.childConfirmed) {
      throw new RuleViolationError('업로드 전에 "제가 직접 공부한 결과가 맞아요" 본인 확인을 체크해 주세요.');
    }
    if (input.proofType === 'summary') {
      // v2.0.24 — 자녀가 공부 내용을 직접 타이핑하지 않는다. 요약은 간결한 자동 문구로만 남긴다
      const text = '오늘 공부 완료';
      proofSubmitted = true;
      proof = {
        id: makeId('prf'),
        session_id: '',
        family_id: state.family.id,
        child_id: child.id,
        proof_type: 'summary',
        summary_text: text,
        photo_name: null,
        photo_data_url: null,
        child_confirmed_at: iso(new Date(now)),
        retention_days: rules.proof_retention_days,
        created_at: iso(new Date(now)),
        expires_at: iso(new Date(now + rules.proof_retention_days * 24 * 3600 * 1000)),
        deleted_at: null,
      };
    } else {
      if (!input.photoName) throw new RuleViolationError('푼 문제 사진 1장을 선택해 주세요.');
      proofSubmitted = true;
      proof = {
        id: makeId('prf'),
        session_id: '',
        family_id: state.family.id,
        child_id: child.id,
        proof_type: 'photo',
        summary_text: null,
        photo_name: input.photoName,
        photo_data_url: input.photoDataUrl ?? null,
        child_confirmed_at: iso(new Date(now)),
        retention_days: rules.proof_retention_days,
        created_at: iso(new Date(now)),
        expires_at: iso(new Date(now + rules.proof_retention_days * 24 * 3600 * 1000)),
        deleted_at: null,
      };
    }
  }

  const screenVerified = Boolean(options.screenVerified);
  // 화면 인증 집계가 있으면 클라이언트의 불리언 대신 집계 숫자로 다시 판정한다 (confirmed / pending)
  const focusMetrics = options.focusMetrics ? makeFocusAggregation(options.focusMetrics) : undefined;
  const verification = focusMetrics ? evaluateFocusVerification(focusMetrics) : null;
  const verifiedByScreen = verification ? verification.verified : screenVerified;
  let confidence = evaluateSessionConfidence({
    activeSeconds: snap.activeSeconds,
    pausedSeconds: snap.pausedSeconds,
    proofSubmitted,
    lectureMode: snap.lectureMode,
    screenVerified: verifiedByScreen,
  });
  if (verification) {
    if (confidence.level === 'needs_review' && confidence.reason === '결과 인증이 없어요') {
      // 결과 인증은 없지만 화면 인증 집계로 pending 이 된 경우 — 왜 확인 대기인지 그대로 보여 준다
      confidence = { level: 'needs_review', reason: verification.reason };
    } else if (confidence.level === 'good' && !snap.lectureMode) {
      // 예: "화면 인증 82% · 커버리지 76%"
      confidence = { ...confidence, reason: verification.reason };
    }
  }
  if (rules.proof_required && !proofSubmitted && !verifiedByScreen) {
    // evaluateSessionConfidence 가 이미 needs_review 를 반환한다
  }
  const usage = calcCapUsage(state.sessions, new Date(snap.endedAtMs));
  const decision = decideSessionCredit({
    activeSeconds: snap.activeSeconds,
    ratePerHour: rules.rate_per_hour,
    weekUsed: usage.weekUsed,
    monthUsed: usage.monthUsed,
    weeklyCap: rules.weekly_cap,
    monthlyCap: rules.monthly_cap,
    confidence: confidence.level,
  });

  const sessionId = makeId('ses');
  if (proof) proof = { ...proof, session_id: sessionId };

  const session: StudySession = {
    id: sessionId,
    family_id: state.family.id,
    child_id: child.id,
    started_at: iso(new Date(snap.startedAtMs)),
    ended_at: iso(new Date(snap.endedAtMs)),
    active_seconds: snap.activeSeconds,
    paused_seconds: snap.pausedSeconds,
    timer_mode: snap.mode,
    planned_focus_min: snap.plannedFocusMin,
    planned_break_min: snap.plannedBreakMin,
    lecture_mode: snap.lectureMode,
    screen_shared: snap.screenShared,
    confidence_level: confidence.level,
    confidence_reason: confidence.reason,
    raw_amount: decision.rawAmount,
    credited_amount: decision.creditedAmount,
    capped_amount: decision.cappedAmount,
    cap_hit: decision.capHit,
    auto_credited: decision.creditedAmount > 0,
    screen_verified: verifiedByScreen,
    focus_metrics: focusMetrics,
    ...(autoFinished ? { auto_finished: true } : {}),
    proof_id: proof ? proof.id : null,
    payout_request_id: null,
    created_at: iso(new Date(snap.endedAtMs)),
  };

  update((d) => {
    const ledger = [...d.ledger];
    if (decision.creditedAmount > 0) {
      ledger.push(buildAutoCreditEntry(session, decision.bucket, session.ended_at));
    }
    // v2.0.24 — 저수지 3칸에 남은 저화질 JPEG 을 이번 세션에 붙인다. 7일 지난 스냅샷은 함께 정리
    const nowDate = new Date(now);
    const aliveSnapshots = d.snapshots.filter((snap) => {
      const exp = new Date(snap.expires_at).getTime();
      return !snap.deleted_at && Number.isFinite(exp) && exp > nowDate.getTime();
    });
    const newSnapshots: OptionalSnapshot[] = [];
    if (d.rules.optional_snapshot_enabled && !d.childCollectionPaused && Array.isArray(options.snapshotDataUrls)) {
      const retentionDays = d.rules.snapshot_retention_days || 7;
      for (const dataUrl of options.snapshotDataUrls.slice(0, 3)) {
        if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/jpeg')) continue;
        const takenDate = new Date(snap.endedAtMs);
        newSnapshots.push({
          id: makeId('snp'),
          session_id: session.id,
          family_id: d.family.id,
          child_id: child.id,
          storage_label: 'local-480px-jpeg',
          width_px: 480,
          taken_at: iso(takenDate),
          expires_at: iso(new Date(snap.endedAtMs + retentionDays * 24 * 3600 * 1000)),
          deleted_at: null,
          image_data_url: dataUrl,
        });
      }
    }
    const draft: AppState = {
      ...d,
      sessions: [session, ...d.sessions],
      proofs: proof ? [proof, ...d.proofs] : d.proofs,
      snapshots: [...aliveSnapshots, ...newSnapshots],
      ledger,
      timer: null,
      pendingFinish: null,
      lastEndedSessionId: session.id,
      ...(autoFinished
        ? {
            autoFinishedNotice: {
              sessionId: session.id,
              activeSeconds: session.active_seconds,
              creditedAmount: decision.creditedAmount,
              at: now,
            },
          }
        : {}),
    };
    if (proof) {
      pushEvent(draft, 'proof_submitted', new Date(now), session.id, { proof_type: proof.proof_type });
    }
    pushEvent(draft, 'session_completed', new Date(now), session.id, {
      active_seconds: session.active_seconds,
      credited: session.credited_amount,
      bucket: decision.bucket,
      confidence: confidence.level,
      timer_mode: session.timer_mode,
      screen_verified: verifiedByScreen,
      ...(autoFinished ? { auto_finished: true } : {}),
      ...(focusMetrics
        ? {
            focus_ratio: Math.round(focusMetrics.focusRatio * 100) / 100,
            coverage_ratio: Math.round(focusMetrics.coverageRatio * 100) / 100,
            total_samples: focusMetrics.totalSamples,
            focus_samples: focusMetrics.focusSamples,
            no_face_samples: focusMetrics.noFaceSamples,
          }
        : {}),
    });
    if (decision.capHit) {
      pushEvent(draft, 'cap_reached', new Date(now), session.id, {
        cap_hit: decision.capHit,
        capped_amount: decision.cappedAmount,
      });
    }
    return draft;
  });

  liveSessionThisLoad = false;
  return { session, proof, decision, confidenceReason: confidence.reason };
}

// ---------------------------------------------------------------------------
// 확인 필요 세션 승인/차감 (부모)
// ---------------------------------------------------------------------------
/** 부모: 확인 필요 세션 그대로 승인 */
export function approveSessionAction(sessionId: string, now: Date = new Date()): void {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) throw new RuleViolationError('세션을 찾을 수 없어요.');
  const parent = state.members.find((m) => m.role === 'parent');
  const res = approvePendingSession(session, state.ledger, parent?.display_name ?? '부모님', now);
  update((d) => {
    const draft: AppState = {
      ...d,
      sessions: d.sessions.map((s) => (s.id === sessionId ? res.session : s)),
      ledger: [...d.ledger, ...res.entries],
    };
    pushEvent(draft, 'review_approved', now, sessionId, {});
    return draft;
  });
}

export interface BulkApprovePendingInput {
  sessionIds?: string[];
  promiseChangeRequestIds?: string[];
  choreProofIds?: string[];
}

export interface BulkApprovePendingResult {
  approvedCount: number;
  sessions: number;
  promiseChanges: number;
  choreProofs: number;
}

/**
 * v2.0.24 — 정산서 `전체 승인`/`선택 승인` 일괄 처리.
 * · 확인 필요 세션·약속 변경 제안·기타 결과물 사진 인증을 한 번의 상태 업데이트로 처리한다.
 * · 이미 승인됐거나 대기 금액이 0인 항목은 건너뛰어 중복 적립을 막는다.
 * · 사진 인증은 개별 승인과 똑같이 즉시 사진 데이터(dataURL)를 지우고 기록만 남긴다.
 */
export function approvePendingBatchAction(
  input: BulkApprovePendingInput,
  now: Date = new Date(),
): BulkApprovePendingResult {
  const result: BulkApprovePendingResult = { approvedCount: 0, sessions: 0, promiseChanges: 0, choreProofs: 0 };
  update((d) => {
    const parentName = d.members.find((m) => m.role === 'parent')?.display_name ?? '부모님';
    let ledger = [...d.ledger];
    let sessions = [...d.sessions];
    const approvedSessionIds: string[] = [];

    for (const sessionId of new Set(input.sessionIds ?? [])) {
      const session = sessions.find((s) => s.id === sessionId);
      if (!session) continue;
      const pending = ledger
        .filter((e) => e.session_id === sessionId && e.bucket === 'pending')
        .reduce((sum, e) => sum + e.amount, 0);
      if (pending <= 0) continue;
      try {
        const res = approvePendingSession(session, ledger, parentName, now);
        ledger = [...ledger, ...res.entries];
        sessions = sessions.map((s) => (s.id === sessionId ? res.session : s));
        approvedSessionIds.push(sessionId);
      } catch {
        // 이미 처리된 항목은 건너뛴다
      }
    }

    let promises = [...d.promises];
    const requests = [...d.promiseChangeRequests];
    for (const requestId of new Set(input.promiseChangeRequestIds ?? [])) {
      const idx = requests.findIndex((r) => r.id === requestId);
      if (idx < 0 || requests[idx].status !== 'pending') continue;
      const request = requests[idx];
      const pidx = promises.findIndex((p) => p.id === request.promise_id);
      if (pidx < 0) continue;
      promises = promises.map((p) =>
        p.id === request.promise_id
          ? { ...p, target: request.proposed_target, amount: request.proposed_amount, updated_at: iso(now) }
          : p,
      );
      requests[idx] = {
        ...request,
        status: 'approved',
        decided_at: iso(now),
        decided_by_name: parentName,
      };
      result.promiseChanges += 1;
    }

    let choreProofs = [...d.choreProofs];
    for (const proofId of new Set(input.choreProofIds ?? [])) {
      const idx = choreProofs.findIndex((p) => p.id === proofId);
      if (idx < 0 || choreProofs[idx].status !== 'pending') continue;
      const proof = choreProofs[idx];
      choreProofs = choreProofs.map((p) =>
        p.id === proofId
          ? {
              ...proof,
              status: 'approved' as const,
              decided_at: iso(now),
              decided_by_name: parentName,
              photo_data_url: null,
              photo_purged: true,
              purged_at: iso(now),
            }
          : p,
      );
      result.choreProofs += 1;
    }

    const draft: AppState = {
      ...d,
      sessions,
      ledger,
      promises,
      promiseChangeRequests: requests,
      choreProofs,
    };
    for (const sessionId of approvedSessionIds) {
      pushEvent(draft, 'review_approved', now, sessionId, {});
    }
    result.sessions = approvedSessionIds.length;
    result.approvedCount = result.sessions + result.promiseChanges + result.choreProofs;
    return draft;
  });
  return result;
}

/** 부모: 확인 필요 세션 차감 확정 */
export function deductSessionAction(
  sessionId: string,
  deductionAmount: number,
  memo: string,
  now: Date = new Date(),
): void {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) throw new RuleViolationError('세션을 찾을 수 없어요.');
  const parent = state.members.find((m) => m.role === 'parent');
  const res = deductAndConfirmSession(
    session,
    state.ledger,
    deductionAmount,
    parent?.display_name ?? '부모님',
    memo,
    now,
  );
  update((d) => {
    const draft: AppState = {
      ...d,
      sessions: d.sessions.map((s) => (s.id === sessionId ? res.session : s)),
      ledger: [...d.ledger, ...res.entries],
    };
    pushEvent(draft, 'review_deducted', now, sessionId, { deduction: deductionAmount, memo });
    return draft;
  });
}

// ---------------------------------------------------------------------------
// 송금 완료 체크 (부모가 토스/은행으로 직접 보낸 뒤 체크)
// ---------------------------------------------------------------------------
export function getPayoutBuckets(current?: AppState, childId?: string): PayoutBucket[] {
  const s = current ?? state;
  const sessions = childId ? s.sessions.filter((x) => x.child_id === childId) : s.sessions;
  return buildPayoutBuckets(sessions, s.ledger, s.rules.payout_cycle);
}

export function markPayoutSentAction(
  bucket: PayoutBucket,
  params: { method: PayoutMethod; transferRef: string | null },
  now: Date = new Date(),
): PayoutRequest {
  const parent = state.members.find((m) => m.role === 'parent');
  const child = state.members.find((m) => m.role === 'child') ?? state.members[0];
  const { request, ledgerEntries } = createPayoutPosting({
    bucket,
    ledger: state.ledger,
    familyId: state.family.id,
    childId: bucket.sessions[0]?.child_id ?? child.id,
    cycle: state.rules.payout_cycle,
    method: params.method,
    transferRef: params.transferRef,
    markedBy: parent?.id ?? 'parent',
    markedByName: parent?.display_name ?? '부모님',
    now,
  });
  update((d) => {
    const ids = new Set(bucket.sessions.map((x) => x.id));
    const draft: AppState = {
      ...d,
      ledger: [...d.ledger, ...ledgerEntries],
      payoutRequests: [request, ...d.payoutRequests],
      sessions: d.sessions.map((x) => (ids.has(x.id) ? { ...x, payout_request_id: request.id } : x)),
    };
    pushEvent(draft, 'payout_marked_sent', now, null, {
      amount: request.amount,
      method: request.method,
      payout_cycle: request.payout_cycle,
    });
    return draft;
  });
  return request;
}

// ---------------------------------------------------------------------------
// 규칙 · 동의
// ---------------------------------------------------------------------------
export const RULE_FIELD_LABELS: Record<RuleField, string> = {
  rate_per_hour: '시간당 단가',
  weekly_cap: '주 상한',
  monthly_cap: '월 상한',
  payout_cycle: '송금 주기',
  lecture_mode_enabled: 'PC 인강 모드 허용',
  optional_snapshot_enabled: '저화질 스냅샷(480px · 3장)',
  proof_required: '결과 인증 필수',
  proof_retention_days: '증거 보관 기간(일)',
  snapshot_retention_days: '스냅샷 보관 기간(일)',
};

function ruleValueToString(value: Rules[RuleField]): string {
  if (typeof value === 'boolean') return value ? '켜짐' : '꺼짐';
  return String(value);
}

export function updateRules(
  patch: Partial<Pick<Rules, RuleField>>,
  changedByName?: string,
  now: Date = new Date(),
): void {
  const current = state.rules;
  const parent = state.members.find((m) => m.role === 'parent');
  const changes: RuleChange[] = [];
  (Object.keys(patch) as RuleField[]).forEach((field) => {
    const nextVal = patch[field];
    if (nextVal === undefined) return;
    if ((current as unknown as Record<string, unknown>)[field] === nextVal) return;
    changes.push({
      id: makeId('rc'),
      family_id: state.family.id,
      changed_by: parent?.id ?? 'parent',
      changed_by_name: changedByName ?? parent?.display_name ?? '부모님',
      field,
      label: RULE_FIELD_LABELS[field],
      old_value: ruleValueToString(current[field]),
      new_value: ruleValueToString(nextVal),
      changed_at: iso(now),
    });
  });
  if (changes.length === 0) return;
  // 상한 검증
  const nextRules: Rules = {
    ...current,
    ...patch,
    updated_at: iso(now),
    updated_by: parent?.id ?? 'parent',
  };
  if (nextRules.rate_per_hour <= 0) throw new RuleViolationError('시간당 단가는 1원 이상이어야 해요.');
  if (nextRules.weekly_cap < 0 || nextRules.monthly_cap < 0) throw new RuleViolationError('상한은 0원 이상이어야 해요.');
  // v2.0.14 — 0 은 '없음(무제한)'. 둘 다 설정했을 때만 월 ≥ 주 를 확인한다.
  if (nextRules.weekly_cap > 0 && nextRules.monthly_cap > 0 && nextRules.monthly_cap < nextRules.weekly_cap) {
    throw new RuleViolationError('월 상한은 주 상한보다 크거나 같아야 해요.');
  }
  if (nextRules.proof_retention_days < 1 || nextRules.proof_retention_days > 90) {
    throw new RuleViolationError('증거 보관 기간은 1~90일 사이로 정해 주세요.');
  }
  update((d) => ({
    ...d,
    rules: nextRules,
    ruleHistory: [...changes.reverse(), ...d.ruleHistory],
  }));
}

export function setConsent(
  kind: ConsentKind,
  granted: boolean,
  byName?: string,
  note?: string,
  now: Date = new Date(),
): void {
  update((d) => {
    const existing = d.consents.find((c) => c.kind === kind);
    const actor = byName ?? (kind === 'guardian_under14' ? '부모님' : '지우');
    if (existing) {
      return {
        ...d,
        consents: d.consents.map((c) =>
          c.kind === kind
            ? {
                ...c,
                granted,
                granted_by_name: granted ? actor : null,
                granted_at: granted ? iso(now) : null,
                note: note ?? c.note,
              }
            : c,
        ),
      };
    }
    return {
      ...d,
      consents: [
        ...d.consents,
        {
          id: makeId('cs'),
          family_id: d.family.id,
          child_id: d.members.find((m) => m.role === 'child')?.id ?? 'child',
          kind,
          title:
            kind === 'guardian_under14'
              ? '만 14세 미만 자녀 개인정보 처리 법정대리인 동의'
              : kind === 'child_notice_self'
                ? '자녀 본인 고지 · 본인 동의'
                : '자녀 수집 중단 수단 (선택 스냅샷·증거 삭제)',
          granted,
          granted_at: granted ? iso(now) : null,
          granted_by_name: granted ? actor : null,
          note: note ?? '',
        },
      ],
    };
  });
}

// ---------------------------------------------------------------------------
// 자녀 중단 수단 (증거 삭제 · 스냅샷 수집 중단)
// ---------------------------------------------------------------------------
export function deleteProofAction(proofId: string, now: Date = new Date()): void {
  update((d) => ({
    ...d,
    proofs: d.proofs.map((p) => (p.id === proofId && !p.deleted_at ? { ...p, deleted_at: iso(now) } : p)),
  }));
}

export function setChildCollectionPaused(paused: boolean, now: Date = new Date()): void {
  update((d) => ({ ...d, childCollectionPaused: paused }));
  setConsent(
    'child_collection_pause',
    !paused,
    '지우',
    paused ? '자녀가 선택 스냅샷·증거 수집을 중단했어요.' : '자녀가 수집 재개에 동의했어요.',
    now,
  );
}

/** 선택 스냅샷(480px · 최대 3장) — rules.optional_snapshot_enabled 가 켜져 있고 자녀가 중단하지 않았을 때만 허용 */
export function canCollectOptionalSnapshot(s: AppState = state): boolean {
  return s.rules.optional_snapshot_enabled && !s.childCollectionPaused;
}

/** v2.0.24 — 7일이 지난 선택 스냅샷은 이미지 데이터와 함께 자동 삭제한다 */
export function purgeExpiredOptionalSnapshots(now: Date = new Date()): void {
  const nowMs = now.getTime();
  const list = Array.isArray(state.snapshots) ? state.snapshots : [];
  let changed = false;
  for (const snap of list) {
    const exp = new Date(snap.expires_at).getTime();
    if (!Number.isFinite(exp) || exp <= nowMs) {
      changed = true;
      break;
    }
  }
  if (!changed) return;
  update((d) => ({
    ...d,
    snapshots: (Array.isArray(d.snapshots) ? d.snapshots : []).filter((snap) => {
      const exp = new Date(snap.expires_at).getTime();
      return !snap.deleted_at && Number.isFinite(exp) && exp > nowMs;
    }),
  }));
}

/** 최근 종료 세션 + 결과 요약 */
export function getLastEndedSession(s: AppState = state): StudySession | null {
  if (!s.lastEndedSessionId) return null;
  return s.sessions.find((x) => x.id === s.lastEndedSessionId) ?? null;
}

// ---------------------------------------------------------------------------
// v2.0.22 — 자연어 약속 잡기 · 사전 약속 변경 요청 · 기타 결과물 사진 인증
// ---------------------------------------------------------------------------
function parentDisplayName(current: AppState = state): string {
  return current.members.find((m) => m.role === 'parent')?.display_name ?? '부모님';
}

export interface CreatePromiseActionInput extends PromiseDraft {
  /** 기타 약속일 때만 허용 — 부모가 명시적으로 켠 옵트인 (기본 OFF) */
  photoProofEnabled?: boolean;
  /** 대상 자녀 (없으면 지금 활성 자녀) */
  childId?: string;
  createdByName?: string;
  now?: Date;
}

/** 부모: 자연어 약속 1개 등록 */
export function createPromiseAction(input: CreatePromiseActionInput): AllowancePromise {
  let normalized: ReturnType<typeof normalizePromiseDraft>;
  try {
    normalized = normalizePromiseDraft(input);
  } catch (err) {
    throw new RuleViolationError(err instanceof Error ? err.message : '약속을 저장하지 못했어요.');
  }
  const child = input.childId
    ? state.members.find((m) => m.id === input.childId && m.role === 'child')
    : getActiveChildMember(state);
  if (!child) throw new RuleViolationError('자녀를 찾을 수 없어요.');
  const now = input.now ?? new Date();
  const promise: AllowancePromise = {
    id: makeId('prm'),
    family_id: state.family.id,
    child_id: child.id,
    ...normalized,
    active: true,
    created_by_name: input.createdByName ?? parentDisplayName(),
    created_at: iso(now),
    updated_at: iso(now),
  };
  update((d) => ({ ...d, promises: [promise, ...d.promises] }));
  return promise;
}

/** 부모: 약속 삭제(비활성화) — 기록은 남기고 목록·제안 대상에서 뺀다 */
export function removePromiseAction(promiseId: string, now: Date = new Date()): void {
  const target = state.promises.find((p) => p.id === promiseId);
  if (!target) throw new RuleViolationError('약속을 찾을 수 없어요.');
  update((d) => ({
    ...d,
    promises: d.promises.map((p) =>
      p.id === promiseId ? { ...p, active: false, updated_at: iso(now) } : p,
    ),
    // 삭제한 약속에 걸려 있던 미처리 변경 제안도 함께 닫는다
    promiseChangeRequests: d.promiseChangeRequests.map((r) =>
      r.promise_id === promiseId && r.status === 'pending'
        ? { ...r, status: 'rejected' as const, decided_at: iso(now), decided_by_name: parentDisplayName(d) }
        : r,
    ),
  }));
}

/** 자녀: 진행 중인 약속의 목표·금액 변경을 미리 제안한다 (사후 이의제기가 아닌 사전 협상) */
export function requestPromiseChangeAction(
  promiseId: string,
  input: { target: number; amount: number; now?: Date },
): PromiseChangeRequest {
  const now = input.now ?? new Date();
  const promise = state.promises.find((p) => p.id === promiseId && p.active);
  if (!promise) throw new RuleViolationError('약속을 찾을 수 없어요.');
  const child = getActiveChildMember(state);
  if (promise.child_id !== child.id) throw new RuleViolationError('이 약속의 자녀가 아니에요.');
  try {
    validateChangeProposal(
      { target: promise.target, amount: promise.amount },
      { target: input.target, amount: input.amount },
    );
  } catch (err) {
    throw new RuleViolationError(err instanceof Error ? err.message : '변경 제안을 보내지 못했어요.');
  }
  if (state.promiseChangeRequests.some((r) => r.promise_id === promiseId && r.status === 'pending')) {
    throw new RuleViolationError('이미 변경 제안 중이에요.');
  }
  const request: PromiseChangeRequest = {
    id: makeId('pcr'),
    family_id: state.family.id,
    promise_id: promiseId,
    child_id: promise.child_id,
    requested_by_name: child.display_name,
    prev_target: promise.target,
    prev_amount: promise.amount,
    proposed_target: Math.floor(input.target),
    proposed_amount: Math.floor(input.amount),
    status: 'pending',
    created_at: iso(now),
    decided_at: null,
    decided_by_name: null,
  };
  update((d) => ({ ...d, promiseChangeRequests: [request, ...d.promiseChangeRequests] }));
  return request;
}

/** 부모: 변경 제안 승인 — 약속 조건(목표·금액)을 즉시 바꾼다 */
export function approvePromiseChangeAction(requestId: string, now: Date = new Date()): PromiseChangeRequest {
  const request = state.promiseChangeRequests.find((r) => r.id === requestId);
  if (!request) throw new RuleViolationError('변경 제안을 찾을 수 없어요.');
  if (request.status !== 'pending') throw new RuleViolationError('이미 처리된 변경 제안이에요.');
  const promise = state.promises.find((p) => p.id === request.promise_id);
  if (!promise) throw new RuleViolationError('약속을 찾을 수 없어요.');
  const decided: PromiseChangeRequest = {
    ...request,
    status: 'approved',
    decided_at: iso(now),
    decided_by_name: parentDisplayName(),
  };
  update((d) => ({
    ...d,
    promises: d.promises.map((p) =>
      p.id === promise.id
        ? {
            ...p,
            target: request.proposed_target,
            amount: request.proposed_amount,
            updated_at: iso(now),
          }
        : p,
    ),
    promiseChangeRequests: d.promiseChangeRequests.map((r) => (r.id === requestId ? decided : r)),
  }));
  return decided;
}

/** 부모: 변경 제안 거절 — 약속 조건은 그대로 */
export function rejectPromiseChangeAction(requestId: string, now: Date = new Date()): PromiseChangeRequest {
  const request = state.promiseChangeRequests.find((r) => r.id === requestId);
  if (!request) throw new RuleViolationError('변경 제안을 찾을 수 없어요.');
  if (request.status !== 'pending') throw new RuleViolationError('이미 처리된 변경 제안이에요.');
  const decided: PromiseChangeRequest = {
    ...request,
    status: 'rejected',
    decided_at: iso(now),
    decided_by_name: parentDisplayName(),
  };
  update((d) => ({
    ...d,
    promiseChangeRequests: d.promiseChangeRequests.map((r) => (r.id === requestId ? decided : r)),
  }));
  return decided;
}

/** 자녀: 기타 약속 결과물 사진 업로드 — 캔버스 재인코딩본(JPEG dataURL)만 받는다 */
export function submitChorePhotoAction(
  promiseId: string,
  input: { photoDataUrl: string; now?: Date },
): ChoreProof {
  const now = input.now ?? new Date();
  const promise = state.promises.find((p) => p.id === promiseId && p.active);
  if (!promise) throw new RuleViolationError('약속을 찾을 수 없어요.');
  if (promise.kind !== 'other') throw new RuleViolationError('사진 인증은 기타 약속에서만 쓸 수 있어요.');
  if (!promise.photo_proof_enabled) throw new RuleViolationError('이 약속은 사진 인증이 꺼져 있어요.');
  if (!isSanitizedPhotoDataUrl(input.photoDataUrl)) {
    throw new RuleViolationError('사진을 다시 준비해 주세요.');
  }
  const child = getActiveChildMember(state);
  if (promise.child_id !== child.id) throw new RuleViolationError('이 약속의 자녀가 아니에요.');
  if (state.choreProofs.some((p) => p.promise_id === promiseId && p.status === 'pending')) {
    throw new RuleViolationError('이미 부모님 확인 중이에요.');
  }
  const proof: ChoreProof = {
    id: makeId('chp'),
    family_id: state.family.id,
    promise_id: promiseId,
    child_id: promise.child_id,
    photo_data_url: input.photoDataUrl,
    status: 'pending',
    created_at: iso(now),
    expires_at: iso(new Date(now.getTime() + CHORE_PHOTO_RETENTION_MS)),
    decided_at: null,
    decided_by_name: null,
    photo_purged: false,
    purged_at: null,
  };
  update((d) => ({ ...d, choreProofs: [proof, ...d.choreProofs] }));
  return proof;
}

/** 부모: 사진 인증 승인/거절 — 즉시 사진 데이터(dataURL)를 지우고 기록 로그만 남긴다 */
function decideChoreProof(proofId: string, status: 'approved' | 'rejected', now: Date): ChoreProof {
  const proof = state.choreProofs.find((p) => p.id === proofId);
  if (!proof) throw new RuleViolationError('사진 인증을 찾을 수 없어요.');
  if (proof.status !== 'pending') throw new RuleViolationError('이미 처리된 사진 인증이에요.');
  const decided: ChoreProof = {
    ...proof,
    status,
    decided_at: iso(now),
    decided_by_name: parentDisplayName(),
    photo_data_url: null,
    photo_purged: true,
    purged_at: iso(now),
  };
  update((d) => ({
    ...d,
    choreProofs: d.choreProofs.map((p) => (p.id === proofId ? decided : p)),
  }));
  return decided;
}

export function approveChoreProofAction(proofId: string, now: Date = new Date()): ChoreProof {
  return decideChoreProof(proofId, 'approved', now);
}

export function rejectChoreProofAction(proofId: string, now: Date = new Date()): ChoreProof {
  return decideChoreProof(proofId, 'rejected', now);
}

/**
 * 미처리 사진 인증이 expires_at(업로드 + 7일)을 지났으면 사진 데이터를 지운다.
 * 앱 로드 시·부모/자녀 화면 진입 시 호출한다. 처리된 인증에 사진이 남아 있으면 방어적으로 함께 지운다.
 * @returns 사진을 지운 항목 수
 */
export function purgeExpiredChoreProofs(now: number | Date = Date.now()): number {
  const nowMs = now instanceof Date ? now.getTime() : now;
  let count = 0;
  const next = state.choreProofs.map((p) => {
    if (p.status === 'pending') {
      if (p.photo_data_url !== null && new Date(p.expires_at).getTime() <= nowMs) {
        count += 1;
        return {
          ...p,
          status: 'expired' as const,
          photo_data_url: null,
          photo_purged: true,
          purged_at: iso(new Date(nowMs)),
        };
      }
      return p;
    }
    if (p.photo_data_url !== null) {
      count += 1;
      return { ...p, photo_data_url: null, photo_purged: true, purged_at: p.purged_at ?? iso(new Date(nowMs)) };
    }
    return p;
  });
  if (count > 0) update((d) => ({ ...d, choreProofs: next }));
  return count;
}

export { RuleViolationError };
