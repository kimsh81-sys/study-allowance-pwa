// 공부하면 용돈줌 v1.8 — 도메인 타입 (supabase/migrations/001_init_v1_8.sql 과 1:1 대응)

import type { FocusAggregation } from '../lib/focusPose';

export type Role = 'parent' | 'child';

/** 송금 주기: 기본 weekly(주 1회 모아 송금), 선택 daily(매일 송금) */
export type PayoutCycle = 'weekly' | 'daily';

/** AI·센서는 심판관이 아니라 신뢰도 배지만 표시한다 */
export type ConfidenceLevel = 'good' | 'needs_review';

/** 타이머 5모드: 25/5, 50/10, 90/20, 직접 설정, 자유 공부 */
export type TimerMode = '25_5' | '50_10' | '90_20' | 'custom' | 'free';

/** 종료 시 10초 '오늘 공부 결과 인증' — 푼 문제 사진 1장 또는 1줄 핵심 요약 */
export type ProofType = 'photo' | 'summary';

/** Phase 1은 manual_transfer, 추후 toss_sdk */
export type PayoutMethod = 'manual_transfer' | 'toss_sdk';

/** append-only 원장 버킷. 화면의 잔액 = confirmed / pending (+ paid_out 누적) */
export type LedgerBucket = 'pending' | 'confirmed' | 'paid_out';

export type LedgerEntryType =
  | 'auto_credit' // 세션 종료 시 자동 적립
  | 'review_approve' // 부모 확인 후 확인 대기 → 확정
  | 'deduction' // 차감(음수)
  | 'payout' // 송금 완료 처리(확정 → 송금 완료 버킷)
  | 'adjustment';

export type MetricEventType =
  | 'invite_created'
  | 'invite_redeemed'
  | 'session_completed'
  | 'proof_submitted'
  | 'review_approved'
  | 'review_deducted'
  | 'cap_reached'
  | 'payout_marked_sent';

export type ConsentKind = 'guardian_under14' | 'child_notice_self' | 'child_collection_pause';

export interface Family {
  id: string;
  name: string;
  created_at: string;
}

export interface FamilyMember {
  id: string;
  family_id: string;
  role: Role;
  display_name: string;
  /** 만 14세 미만 여부 (법정대리인 동의 대상) */
  is_under_14: boolean;
  birth_date: string | null;
  joined_at: string;
  /** v2.0.21 — joined(합류 완료, 기본값) / pending(이름만 먼저 등록한 초대 대기) */
  membership_status?: 'joined' | 'pending';
}

/** 1회용 양방향 초대코드 */
export interface FamilyInvite {
  id: string;
  family_id: string;
  code: string;
  target_role: Role;
  issued_by_role: Role;
  issued_by_name: string;
  is_one_time: true;
  used_by_name: string | null;
  used_at: string | null;
  expires_at: string;
  created_at: string;
  /** v2.0.21 — 이름만 먼저 등록(초대 대기)한 가족과 연결된 초대면 그 구성원 id */
  target_member_id?: string | null;
}

export interface Rules {
  family_id: string;
  /** 1시간 = 3,000원 (rate_per_hour) */
  rate_per_hour: number;
  weekly_cap: number;
  monthly_cap: number;
  payout_cycle: PayoutCycle;
  /** PC 인강 모드 허용 (안 A: 고개 yaw/pitch 완화, 착석 중심 느슨한 감지) */
  lecture_mode_enabled: boolean;
  /** 기존 320px 랜덤 스냅샷 — 선택 보조 옵션, 기본 OFF */
  optional_snapshot_enabled: boolean;
  /** 종료 시 결과 인증(사진 1장 또는 1줄 요약) 필수 여부 */
  proof_required: boolean;
  proof_retention_days: number;
  snapshot_retention_days: number;
  updated_at: string;
  updated_by: string;
}

export type RuleField =
  | 'rate_per_hour'
  | 'weekly_cap'
  | 'monthly_cap'
  | 'payout_cycle'
  | 'lecture_mode_enabled'
  | 'optional_snapshot_enabled'
  | 'proof_required'
  | 'proof_retention_days'
  | 'snapshot_retention_days';

/** 규칙 변경 이력 — 부모·자녀 양쪽 화면에 같은 내역이 노출된다 */
export interface RuleChange {
  id: string;
  family_id: string;
  changed_by: string;
  changed_by_name: string;
  field: RuleField;
  label: string;
  old_value: string;
  new_value: string;
  changed_at: string;
}

export interface StudySession {
  id: string;
  family_id: string;
  child_id: string;
  started_at: string;
  ended_at: string;
  /** 실제 집중한 시간(초). 쉬는 시간·일시정지는 제외 */
  active_seconds: number;
  paused_seconds: number;
  timer_mode: TimerMode;
  planned_focus_min: number | null;
  planned_break_min: number | null;
  /** PC 인강 모드 (안 A) */
  lecture_mode: boolean;
  /** 선택적 getDisplayMedia 화면 공유 — 기본 OFF */
  screen_shared: boolean;
  confidence_level: ConfidenceLevel;
  confidence_reason: string;
  raw_amount: number;
  credited_amount: number;
  capped_amount: number;
  cap_hit: 'weekly' | 'monthly' | null;
  /** 포인트는 세션 종료 시 자동 적립된다 */
  auto_credited: boolean;
  /** 웹캠 고개 판정(화면 인증)으로 집중이 확인된 세션 — 수동 결과 인증(사진·요약)을 대신한다 */
  screen_verified?: boolean;
  /** v2.0.19 — 창 닫기·백그라운드 이탈 10분 경과로 이탈 직전 공부 시간만 반영하고 자동 종료된 세션 */
  auto_finished?: boolean;
  /**
   * 화면 인증 집계 스냅샷 — 종료 시 confirmed/pending 판정에 쓴 숫자 카운터 (영상·랜드마크 없음).
   * Supabase 후속 마이그레이션 매핑: focus_ratio, coverage_ratio, total_samples, focus_samples,
   * no_face_samples, warning_samples, away_count, sampled_ms, focus_duration_ms
   */
  focus_metrics?: FocusAggregation;
  proof_id: string | null;
  payout_request_id: string | null;
  created_at: string;
}

export interface StudyProof {
  id: string;
  session_id: string;
  family_id: string;
  child_id: string;
  proof_type: ProofType;
  /** 1줄 핵심 요약 (proof_type = summary) */
  summary_text: string | null;
  /** 푼 문제 사진 파일명 (실제 업로드는 Supabase Storage, mock은 미리보기만) */
  photo_name: string | null;
  photo_data_url: string | null;
  /** 업로드 전 자녀 본인 확인 체크 시각 (필수) */
  child_confirmed_at: string;
  retention_days: number;
  created_at: string;
  /** 보관 기간 만료 = 삭제 예정일 */
  expires_at: string;
  deleted_at: string | null;
}

/** v2.0.24 — 공부 중 3장 저수지 샘플링 스냅샷 (기본 ON · 부모가 끌 수 있음 · 7일 뒤 자동 삭제) */
export interface OptionalSnapshot {
  id: string;
  session_id: string;
  family_id: string;
  child_id: string;
  storage_label: string;
  /** v2.0.24 — 긴 변 최대 480px 저화질 JPEG */
  width_px: number;
  taken_at: string;
  expires_at: string;
  deleted_at: string | null;
  /** 480px JPEG data URL — 7일 뒤 자동 삭제 */
  image_data_url?: string | null;
}

/** append-only 용돈 내역 원장. 수정·삭제 대신 반대 기입으로 상태를 옮긴다 */
export interface LedgerEntry {
  id: string;
  family_id: string;
  child_id: string;
  session_id: string | null;
  payout_request_id: string | null;
  /** 한 번의 상태 이동을 묶는 id (예: pending -X, confirmed +X) */
  transfer_group_id: string | null;
  entry_type: LedgerEntryType;
  bucket: LedgerBucket;
  /** 부호 있는 원화 금액. 적립 +, 차감/이동 출금 - */
  amount: number;
  auto_credited: boolean;
  memo: string | null;
  created_at: string;
}

export interface PayoutRequest {
  id: string;
  family_id: string;
  child_id: string;
  payout_cycle: PayoutCycle;
  period_start: string;
  period_end: string;
  period_label: string;
  amount: number;
  status: 'pending' | 'marked_sent' | 'cancelled';
  method: PayoutMethod;
  transfer_ref: string | null;
  marked_sent_at: string | null;
  marked_sent_by: string | null;
  session_ids: string[];
  memo: string | null;
  created_at: string;
}

export interface ConsentRecord {
  id: string;
  family_id: string;
  child_id: string;
  kind: ConsentKind;
  title: string;
  granted: boolean;
  granted_at: string | null;
  granted_by_name: string | null;
  note: string;
}

export interface MetricEvent {
  id: string;
  family_id: string;
  event_type: MetricEventType;
  session_id: string | null;
  payload: Record<string, string | number | boolean | null>;
  created_at: string;
}

/** 타이머 진행 상태 (store에 두어 탭을 옮겨도 이어짐) */
export interface TimerState {
  mode: TimerMode;
  phase: 'focus' | 'break';
  running: boolean;
  session_started_at: number; // epoch ms
  last_tick_at: number; // epoch ms
  paused_at: number | null;
  /** 현재 세그먼트에서 누적된 시간 (ms) */
  segment_elapsed_ms: number;
  /** 이전에 완료한 집중 세그먼트 누적 (ms) */
  focus_accum_ms: number;
  paused_ms: number;
  cycle: number;
  planned_focus_sec: number | null;
  planned_break_sec: number | null;
  lecture_mode: boolean;
  screen_share_enabled: boolean;
  /** v2.0.19 — 창이 닫히거나 백그라운드로 넘어간 시각 (epoch ms). 없으면 null */
  backgrounded_at?: number | null;
  /** v2.0.19 — 이탈 시점까지의 누적 공부 시간(ms). 방치 시간은 포함하지 않는다 */
  elapsed_ms_at_leave?: number | null;
  /** v2.0.19 — 자동 종료 정산 중복 반영 방지 플래그 */
  auto_finish_claimed?: boolean;
}

export interface BalanceThreeTiers {
  /** 확정 잔액 — 송금 가능 */
  confirmed: number;
  /** 확인 대기 — 신뢰도 '확인 필요' 세션, 부모 확인 전 */
  pending: number;
  /** 송금 완료 누적 */
  paidOut: number;
}

export interface PayoutBucket {
  key: string;
  period_start: string;
  period_end: string;
  period_label: string;
  amount: number;
  sessions: StudySession[];
}

/** 부모 재인증(공용 기기 전환) 슬롯 상태 */
export interface ParentReauthState {
  unlocked_at: number | null;
}

// ---------------------------------------------------------------------------
// v2.0.22 — 자연어 약속 잡기 · 사전 약속 변경 요청 · 기타 결과물 사진 인증
// ---------------------------------------------------------------------------

/** 약속 주기: 하루에 / 1주일에 / 한달에 */
export type PromisePeriod = 'daily' | 'weekly' | 'monthly';

/** 약속 종류: 공부를 / 운동을 / 기타(설거지·학원 출석 등) */
export type PromiseKind = 'study' | 'exercise' | 'other';

/** 목표 단위: 시간 / 회 */
export type PromiseUnit = 'hour' | 'count';

/** 부모가 자연어로 만든 약속 1개 (기존 시간당 단가·스쿼트 규칙과 별도로 공존) */
export interface AllowancePromise {
  id: string;
  family_id: string;
  /** 이 약속의 대상 자녀 (v2.0.21 childId 분리와 호환) */
  child_id: string;
  period: PromisePeriod;
  kind: PromiseKind;
  /** kind === 'other' 일 때의 이름 (예: 설거지, 과학학원 출석) */
  other_label: string | null;
  unit: PromiseUnit;
  /** 목표 수치 (시간 또는 횟수) */
  target: number;
  /** 달성 시 용돈(원) */
  amount: number;
  /** 기타 약속의 결과물 사진 인증 — 부모가 명시적으로 켠 경우에만 true (기본 OFF) */
  photo_proof_enabled: boolean;
  active: boolean;
  created_by_name: string;
  created_at: string;
  updated_at: string;
}

/** 자녀가 진행 중인 약속의 목표·금액을 미리 바꿔 달라고 제안하는 경량 협상 (사후 이의제기 아님) */
export type PromiseChangeStatus = 'pending' | 'approved' | 'rejected';

export interface PromiseChangeRequest {
  id: string;
  family_id: string;
  promise_id: string;
  child_id: string;
  requested_by_name: string;
  /** 제안 당시 약속 조건 — 부모 화면의 '10시간 → 7시간' 표시에 쓴다 */
  prev_target: number;
  prev_amount: number;
  proposed_target: number;
  proposed_amount: number;
  status: PromiseChangeStatus;
  created_at: string;
  decided_at: string | null;
  decided_by_name: string | null;
}

/** 기타(설거지·학원 출석 등) 약속의 결과물 사진 인증 — 옵트인 */
export type ChoreProofStatus = 'pending' | 'approved' | 'rejected' | 'expired';

export interface ChoreProof {
  id: string;
  family_id: string;
  promise_id: string;
  child_id: string;
  /** 캔버스로 재인코딩한 JPEG dataURL — 승인·거절·7일 만료 즉시 null 로 지운다 */
  photo_data_url: string | null;
  status: ChoreProofStatus;
  created_at: string;
  /** 업로드 + 7일 — 미처리 사진 자동 삭제 기준 */
  expires_at: string;
  decided_at: string | null;
  decided_by_name: string | null;
  /** 사진 데이터가 지워졌는지 (기록 로그만 남았는지) */
  photo_purged: boolean;
  purged_at: string | null;
}
