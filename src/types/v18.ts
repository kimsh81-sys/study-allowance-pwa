// 공부하면 용돈줌 v1.8 — 도메인 타입 (supabase/migrations/001_init_v1_8.sql 과 1:1 대응)

export type Role = 'parent' | 'child';

/** 송금 주기: 기본 weekly(주 1회 모아 송금), 선택 daily(매일 송금) */
export type PayoutCycle = 'weekly' | 'daily';

/** AI·센서는 심판관이 아니라 신뢰도 배지만 표시한다 */
export type ConfidenceLevel = 'good' | 'needs_review';

/** 타이머 5모드: 25/5, 50/10, 90/20, 직접 설정, 자유 공부 */
export type TimerMode = '25_5' | '50_10' | '90_20' | 'custom' | 'free';

/** 종료 시 10초 '오늘 공부 결과 인증' — 푼 문제 사진 1장 또는 1줄 핵심 요약 */
export type ProofType = 'photo' | 'summary';

/** 1줄 이의신청 상태 — open 인 동안에는 포인트 확정 차감이 보류된다 */
export type DisputeStatus = 'none' | 'open' | 'resolved_uphold' | 'resolved_adjust';

/** Phase 1은 manual_transfer, 추후 toss_sdk */
export type PayoutMethod = 'manual_transfer' | 'toss_sdk';

/** append-only 원장 버킷. 화면의 3단계 잔액 = confirmed / pending / on_hold */
export type LedgerBucket = 'pending' | 'confirmed' | 'on_hold' | 'paid_out';

export type LedgerEntryType =
  | 'auto_credit' // 세션 종료 시 자동 적립
  | 'review_approve' // 부모 확인 후 확인 대기 → 확정
  | 'dispute_hold' // 이의신청으로 보류 버킷으로 이동
  | 'dispute_release' // 이의신청 해결 후 확정으로 이동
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
  | 'dispute_opened'
  | 'dispute_resolved'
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
  dispute_note: string | null;
  dispute_status: DisputeStatus;
  dispute_opened_at: string | null;
  dispute_resolved_at: string | null;
  parent_resolution_note: string | null;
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

/** 기존 320px 랜덤 스냅샷 — 선택 보조 옵션(기본 OFF)으로만 유지 */
export interface OptionalSnapshot {
  id: string;
  session_id: string;
  family_id: string;
  child_id: string;
  storage_label: string;
  width_px: 320;
  taken_at: string;
  expires_at: string;
  deleted_at: string | null;
}

/** append-only 포인트 원장. 수정·삭제 대신 반대 기입으로 상태를 옮긴다 */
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
}

export interface BalanceThreeTiers {
  /** 확정 잔액 — 송금 가능 */
  confirmed: number;
  /** 확인 대기 — 신뢰도 '확인 필요' 세션, 부모 확인 전 */
  pending: number;
  /** 이의신청 보류 — 이의신청 중이라 확정 차감이 보류된 금액 */
  onHold: number;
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
