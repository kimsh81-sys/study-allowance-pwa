-- ============================================================================
-- 공부하면 용돈줌 v1.8 — Phase 1 단일 웹 PWA 스키마
-- 파일: supabase/migrations/001_init_v1_8.sql
--
-- v1.8 핵심 규칙이 SQL에 1:1 반영되어 있습니다.
--   1) 역할 분리(부모/자녀) · family 단위 접근 · 1회용 양방향 초대코드
--   2) 포인트 자동 적립(auto_credited) · 주/월 상한 공동 설정 + 변경 이력(양쪽 노출)
--      · 송금 주기 weekly(기본) | daily(선택) · 실제 송금은 부모 수동 + '송금 완료 체크'
--   3) AI·센서는 심판관 X → confidence_level(good | needs_review) 신뢰도 배지
--      · 타이머 5모드(25_5, 50_10, 90_20, custom, free) · PC 인강 모드(lecture_mode, 안 A)
--      · 1줄 이의신청(dispute_note, dispute_status) — 이의신청 중에는 확정 차감 보류
--   4) 증거 중심: 종료 시 10초 결과 인증(study_proofs: photo | summary, child_confirmed_at 필수, expires_at)
--      · 기존 320px 랜덤 스냅샷은 선택 보조 옵션(optional_snapshot_enabled default false)
--   5) 수익 모델/법규 경계: 구독 9,900원 폐기 → 무료 기본 + 향후 '정산·기록 서비스 이용료' 슬롯
--      (용돈 송금액에서 차감 절대 금지 — 원장에 이용료 차감 entry 타입 자체가 없음)
--      · 광고는 부모 화면 전용/비개인맞춤(앱 UI에서 강제, DB와 무관)
--      · 만 14세 미만 법정대리인 동의 + 자녀 본인 고지·동의·중단 수단 분리(consent_records)
--      · 양쪽 동일 데이터 공개: 모든 기록 SELECT 정책이 가족 구성원 전체에 열려 있음
--   6) 성공 지표 계측: phase1_metrics_events + phase1_weekly_metrics / phase1_kpi_summary 뷰
--
-- 대상: Supabase (PostgreSQL 15+)
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 0. 공용 헬퍼
-- ----------------------------------------------------------------------------
create or replace function public.is_family_member(p_family_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.family_members fm
    where fm.family_id = p_family_id
      and fm.user_id = auth.uid()
  );
$$;

create or replace function public.family_role(p_family_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select fm.role
  from public.family_members fm
  where fm.family_id = p_family_id
    and fm.user_id = auth.uid()
  limit 1;
$$;

create or replace function public.is_family_parent(p_family_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.family_role(p_family_id) = 'parent', false);
$$;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. families / family_members / family_invites
-- ----------------------------------------------------------------------------
create table if not exists public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

comment on table public.families is '가족 1팀 = Phase 1 검증 단위 (가족 10팀 목표)';

create table if not exists public.family_members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('parent', 'child')),
  display_name text not null check (char_length(display_name) between 1 and 20),
  birth_date date,
  is_under_14 boolean not null default false,
  joined_at timestamptz not null default now(),
  unique (family_id, user_id)
);

create index if not exists idx_family_members_family on public.family_members(family_id);
create index if not exists idx_family_members_user on public.family_members(user_id);

create table if not exists public.family_invites (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  code text not null unique check (char_length(code) between 6 and 24),
  target_role text not null check (target_role in ('parent', 'child')),
  issued_by uuid not null references auth.users(id) on delete cascade,
  issued_by_role text not null check (issued_by_role in ('parent', 'child')),
  is_one_time boolean not null default true,
  used_by uuid references auth.users(id) on delete set null,
  used_by_name text,
  used_at timestamptz,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_at timestamptz not null default now(),
  check (used_at is null or used_by is not null),
  check (is_one_time = true)  -- v1.8 초대코드는 항상 1회용
);

create index if not exists idx_family_invites_family on public.family_invites(family_id);
create index if not exists idx_family_invites_open on public.family_invites(code) where used_at is null;

comment on table public.family_invites is '1회용 양방향 초대코드: 부모→자녀, 자녀→부모 모두 가능. redeem_family_invite RPC로만 사용 처리';

-- ----------------------------------------------------------------------------
-- 2. rules / rule_change_history
-- ----------------------------------------------------------------------------
create table if not exists public.rules (
  family_id uuid primary key references public.families(id) on delete cascade,
  rate_per_hour int not null default 3000 check (rate_per_hour > 0),
  weekly_cap int not null default 15000 check (weekly_cap >= 0),
  monthly_cap int not null default 50000 check (monthly_cap >= weekly_cap),
  payout_cycle text not null default 'weekly' check (payout_cycle in ('weekly', 'daily')),
  lecture_mode_enabled boolean not null default false,   -- PC 인강 모드 (안 A) 허용
  optional_snapshot_enabled boolean not null default false, -- 기존 320px 랜덤 스냅샷: 선택 보조 옵션, 기본 OFF
  proof_required boolean not null default true,          -- 종료 시 결과 인증 필수
  proof_retention_days int not null default 7 check (proof_retention_days between 1 and 90),
  snapshot_retention_days int not null default 7 check (snapshot_retention_days between 1 and 90),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

comment on column public.rules.payout_cycle is 'weekly(기본, 주 1회 모아 송금) | daily(매일 송금)';
comment on column public.rules.optional_snapshot_enabled is '320px 랜덤 스냅샷은 선택 보조 옵션 — 기본 OFF. 자녀 중단(consent_records.child_collection_pause=false)이 우선한다';

create table if not exists public.rule_change_history (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  changed_by uuid references auth.users(id) on delete set null,
  field text not null check (field in (
    'rate_per_hour', 'weekly_cap', 'monthly_cap', 'payout_cycle',
    'lecture_mode_enabled', 'optional_snapshot_enabled', 'proof_required',
    'proof_retention_days', 'snapshot_retention_days'
  )),
  old_value text,
  new_value text,
  changed_at timestamptz not null default now()
);

create index if not exists idx_rule_change_history_family on public.rule_change_history(family_id, changed_at desc);

comment on table public.rule_change_history is '주/월 상한 등 규칙 변경 이력 — 부모·자녀 양쪽 화면에 같은 내역이 노출된다';

create trigger trg_rules_touch_updated_at
  before update on public.rules
  for each row execute function public.touch_updated_at();

create or replace function public.log_rule_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.rate_per_hour is distinct from old.rate_per_hour then
    insert into public.rule_change_history(family_id, changed_by, field, old_value, new_value)
    values (new.family_id, new.updated_by, 'rate_per_hour', old.rate_per_hour::text, new.rate_per_hour::text);
  end if;
  if new.weekly_cap is distinct from old.weekly_cap then
    insert into public.rule_change_history(family_id, changed_by, field, old_value, new_value)
    values (new.family_id, new.updated_by, 'weekly_cap', old.weekly_cap::text, new.weekly_cap::text);
  end if;
  if new.monthly_cap is distinct from old.monthly_cap then
    insert into public.rule_change_history(family_id, changed_by, field, old_value, new_value)
    values (new.family_id, new.updated_by, 'monthly_cap', old.monthly_cap::text, new.monthly_cap::text);
  end if;
  if new.payout_cycle is distinct from old.payout_cycle then
    insert into public.rule_change_history(family_id, changed_by, field, old_value, new_value)
    values (new.family_id, new.updated_by, 'payout_cycle', old.payout_cycle, new.payout_cycle);
  end if;
  if new.lecture_mode_enabled is distinct from old.lecture_mode_enabled then
    insert into public.rule_change_history(family_id, changed_by, field, old_value, new_value)
    values (new.family_id, new.updated_by, 'lecture_mode_enabled', old.lecture_mode_enabled::text, new.lecture_mode_enabled::text);
  end if;
  if new.optional_snapshot_enabled is distinct from old.optional_snapshot_enabled then
    insert into public.rule_change_history(family_id, changed_by, field, old_value, new_value)
    values (new.family_id, new.updated_by, 'optional_snapshot_enabled', old.optional_snapshot_enabled::text, new.optional_snapshot_enabled::text);
  end if;
  if new.proof_required is distinct from old.proof_required then
    insert into public.rule_change_history(family_id, changed_by, field, old_value, new_value)
    values (new.family_id, new.updated_by, 'proof_required', old.proof_required::text, new.proof_required::text);
  end if;
  if new.proof_retention_days is distinct from old.proof_retention_days then
    insert into public.rule_change_history(family_id, changed_by, field, old_value, new_value)
    values (new.family_id, new.updated_by, 'proof_retention_days', old.proof_retention_days::text, new.proof_retention_days::text);
  end if;
  if new.snapshot_retention_days is distinct from old.snapshot_retention_days then
    insert into public.rule_change_history(family_id, changed_by, field, old_value, new_value)
    values (new.family_id, new.updated_by, 'snapshot_retention_days', old.snapshot_retention_days::text, new.snapshot_retention_days::text);
  end if;
  return new;
end;
$$;

create trigger trg_rules_log_change
  after update on public.rules
  for each row execute function public.log_rule_change();

-- ----------------------------------------------------------------------------
-- 3. study_sessions / study_proofs / optional_snapshots
-- ----------------------------------------------------------------------------
create table if not exists public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  child_id uuid not null references auth.users(id) on delete cascade,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  active_seconds int not null check (active_seconds >= 0),
  paused_seconds int not null default 0 check (paused_seconds >= 0),
  timer_mode text not null check (timer_mode in ('25_5', '50_10', '90_20', 'custom', 'free')),
  planned_focus_min int,
  planned_break_min int,
  lecture_mode boolean not null default false,  -- PC 인강 모드 (안 A: 고개 yaw/pitch 완화 + 착석 중심 느슨한 감지)
  screen_shared boolean not null default false, -- 선택적 getDisplayMedia — 기본 OFF
  confidence_level text not null check (confidence_level in ('good', 'needs_review')),
  confidence_reason text,
  raw_amount int not null default 0 check (raw_amount >= 0),
  credited_amount int not null default 0 check (credited_amount >= 0),
  capped_amount int not null default 0 check (capped_amount >= 0),
  cap_hit text check (cap_hit in ('weekly', 'monthly')),
  auto_credited boolean not null default false, -- 세션 종료 시 자동 적립
  dispute_note text check (dispute_note is null or char_length(dispute_note) <= 80), -- 1줄 이의신청
  dispute_status text not null default 'none' check (dispute_status in ('none', 'open', 'resolved_uphold', 'resolved_adjust')),
  dispute_opened_at timestamptz,
  dispute_resolved_at timestamptz,
  parent_resolution_note text,
  proof_id uuid,
  payout_request_id uuid,
  created_at timestamptz not null default now(),
  check (ended_at >= started_at),
  check (dispute_note is null or position(E'\n' in dispute_note) = 0)
);

create index if not exists idx_study_sessions_family on public.study_sessions(family_id, ended_at desc);
create index if not exists idx_study_sessions_child on public.study_sessions(child_id, ended_at desc);
create index if not exists idx_study_sessions_dispute on public.study_sessions(family_id) where dispute_status = 'open';

comment on table public.study_sessions is '공부 세션. 신뢰도 배지(confidence_level), 타이머 5모드, PC 인강 모드, 1줄 이의신청(dispute_note/status) 포함';
comment on column public.study_sessions.dispute_status is 'open 인 동안에는 부모의 확정 차감이 보류된다 (approve_pending_credit / resolve_study_dispute 참고)';

create table if not exists public.study_proofs (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.study_sessions(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  child_id uuid not null references auth.users(id) on delete cascade,
  proof_type text not null check (proof_type in ('photo', 'summary')),
  summary_text text check (summary_text is null or char_length(summary_text) <= 120),
  photo_path text,   -- Supabase Storage 경로 (비공개 버킷 study-proofs)
  photo_name text,
  child_confirmed_at timestamptz not null,  -- 업로드 전 자녀 본인 확인 체크 (필수)
  retention_days int not null default 30 check (retention_days between 1 and 90),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,          -- 삭제 예정일
  deleted_at timestamptz,
  check (
    (proof_type = 'summary' and summary_text is not null and char_length(btrim(summary_text)) > 0)
    or (proof_type = 'photo' and (photo_path is not null or photo_name is not null))
  ),
  check (summary_text is null or position(E'\n' in summary_text) = 0),
  check (expires_at > created_at)
);

create index if not exists idx_study_proofs_session on public.study_proofs(session_id);
create index if not exists idx_study_proofs_family on public.study_proofs(family_id, created_at desc);

comment on table public.study_proofs is '종료 시 10초 결과 인증 — 푼 문제 사진 1장 또는 1줄 핵심 요약. child_confirmed_at(본인 확인) 필수, expires_at(삭제 예정일) 명시';

create table if not exists public.optional_snapshots (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.study_sessions(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  child_id uuid not null references auth.users(id) on delete cascade,
  storage_path text not null,
  width_px int not null default 320 check (width_px = 320),
  taken_at timestamptz not null default now(),
  expires_at timestamptz not null,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_optional_snapshots_session on public.optional_snapshots(session_id);

comment on table public.optional_snapshots is '기존 320px 랜덤 스냅샷 — 선택 보조 옵션(기본 OFF). rules.optional_snapshot_enabled=true 이고 자녀가 수집 중단하지 않았을 때만 수집';

-- ----------------------------------------------------------------------------
-- 4. payout_requests / point_ledger (append-only)
-- ----------------------------------------------------------------------------
create table if not exists public.payout_requests (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  child_id uuid not null references auth.users(id) on delete cascade,
  payout_cycle text not null check (payout_cycle in ('weekly', 'daily')),
  period_start date not null,
  period_end date not null,
  period_label text,
  amount int not null check (amount > 0),
  status text not null default 'pending' check (status in ('pending', 'marked_sent', 'cancelled')),
  method text not null default 'manual_transfer' check (method in ('manual_transfer', 'toss_sdk')),
  transfer_ref text,
  marked_sent_at timestamptz,
  marked_sent_by uuid references auth.users(id) on delete set null,
  session_ids uuid[] not null default '{}',
  memo text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (period_end >= period_start),
  unique (family_id, child_id, payout_cycle, period_start)
);

create index if not exists idx_payout_requests_family on public.payout_requests(family_id, created_at desc);

create trigger trg_payout_requests_touch_updated_at
  before update on public.payout_requests
  for each row execute function public.touch_updated_at();

comment on table public.payout_requests is 'Phase 1: method=manual_transfer (부모가 토스/은행으로 직접 송금 후 mark_payout_sent RPC로 완료 체크). 추후 toss_sdk 확장';
comment on column public.payout_requests.amount is '용돈 송금액. 구독/이용료 등 어떤 수수료도 여기서 차감하지 않는다 (v1.8 수익 모델 경계)';

create table if not exists public.point_ledger (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  child_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid references public.study_sessions(id) on delete set null,
  payout_request_id uuid references public.payout_requests(id) on delete set null,
  transfer_group_id uuid,
  entry_type text not null check (entry_type in (
    'auto_credit', 'review_approve', 'dispute_hold', 'dispute_release', 'deduction', 'payout', 'adjustment'
  )),
  bucket text not null check (bucket in ('pending', 'confirmed', 'on_hold', 'paid_out')),
  amount int not null check (amount <> 0),
  auto_credited boolean not null default false,
  memo text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_point_ledger_family on public.point_ledger(family_id, created_at desc);
create index if not exists idx_point_ledger_session on public.point_ledger(session_id);
create index if not exists idx_point_ledger_child_bucket on public.point_ledger(child_id, bucket);

comment on table public.point_ledger is 'append-only 포인트 원장. UPDATE/DELETE 금지(트리거로 강제). 상태 이동은 반대 기입 행을 추가한다. 버킷: pending(확인 대기) / confirmed(확정) / on_hold(이의신청 보류) / paid_out(송금 완료)';
comment on column public.point_ledger.auto_credited is '세션 종료 시 자동 적립 여부 (세션당 1건, auto_credit)';

-- append-only 강제: 수정·삭제·TRUNCATE 금지
create or replace function public.enforce_point_ledger_append_only()
returns trigger
language plpgsql
as $$
begin
  raise exception 'point_ledger is append-only: use reversing entries (현재 동작: %)', tg_op
    using errcode = '55000';
end;
$$;

create trigger trg_point_ledger_no_update_delete
  before update or delete on public.point_ledger
  for each row execute function public.enforce_point_ledger_append_only();

create trigger trg_point_ledger_no_truncate
  before truncate on public.point_ledger
  for each statement execute function public.enforce_point_ledger_append_only();

-- study_sessions ↔ study_proofs / payout_requests FK (순환 참조라 테이블 생성 후에 추가)
alter table public.study_sessions
  add constraint study_sessions_proof_id_fkey
    foreign key (proof_id) references public.study_proofs(id) on delete set null;

alter table public.study_sessions
  add constraint study_sessions_payout_request_id_fkey
    foreign key (payout_request_id) references public.payout_requests(id) on delete set null;

-- ----------------------------------------------------------------------------
-- 5. consent_records (법정대리인 동의 · 자녀 본인 고지/동의 · 자녀 중단 수단 분리)
-- ----------------------------------------------------------------------------
create table if not exists public.consent_records (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  child_id uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('guardian_under14', 'child_notice_self', 'child_collection_pause')),
  title text not null,
  granted boolean not null default false,
  granted_by uuid references auth.users(id) on delete set null,
  granted_at timestamptz,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists idx_consent_records_family on public.consent_records(family_id, kind, created_at desc);

comment on table public.consent_records is '만 14세 미만 법정대리인 동의(guardian_under14) / 자녀 본인 고지·동의(child_notice_self) / 자녀 수집 중단 수단(child_collection_pause, granted=false = 중단)을 서로 다른 행으로 분리 보관';

-- ----------------------------------------------------------------------------
-- 6. phase1_metrics_events (성공 지표 계측 이벤트 로그)
-- ----------------------------------------------------------------------------
create table if not exists public.phase1_metrics_events (
  id uuid primary key default gen_random_uuid(),
  family_id uuid references public.families(id) on delete cascade,
  event_type text not null check (event_type in (
    'invite_created', 'invite_redeemed', 'session_completed', 'proof_submitted',
    'review_approved', 'review_deducted', 'dispute_opened', 'dispute_resolved',
    'cap_reached', 'payout_marked_sent'
  )),
  session_id uuid references public.study_sessions(id) on delete set null,
  actor_id uuid references auth.users(id) on delete set null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_phase1_metrics_family on public.phase1_metrics_events(family_id, created_at);
create index if not exists idx_phase1_metrics_type on public.phase1_metrics_events(event_type, created_at);

-- ============================================================================
-- 7. RPC 함수 (보안 definer · 규칙을 DB에서 강제)
-- ============================================================================

-- 7.1 가족 생성 (부모 가입 부트스트랩): families + parent member + 기본 rules
create or replace function public.create_family(p_name text, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_family_id uuid := gen_random_uuid();
begin
  if v_uid is null then
    raise exception '로그인이 필요해요.' using errcode = '28000';
  end if;
  insert into public.families(id, name, created_by)
  values (v_family_id, coalesce(nullif(btrim(p_name), ''), '우리 가족'), v_uid);
  insert into public.family_members(family_id, user_id, role, display_name)
  values (v_family_id, v_uid, 'parent', coalesce(nullif(btrim(p_display_name), ''), '부모님'));
  insert into public.rules(family_id, updated_by) values (v_family_id, v_uid);
  return v_family_id;
end;
$$;

-- 7.2 1회용 양방향 초대코드 사용 — 만료·사용 여부·대상 역할 검사 후 구성원 등록
create or replace function public.redeem_family_invite(
  p_code text,
  p_display_name text,
  p_birth_date date default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite public.family_invites;
  v_uid uuid := auth.uid();
  v_name text;
  v_is_under_14 boolean;
begin
  if v_uid is null then
    raise exception '로그인이 필요해요.' using errcode = '28000';
  end if;

  select * into v_invite
  from public.family_invites
  where upper(code) = upper(btrim(p_code))
  for update;

  if not found then
    raise exception '초대코드를 찾을 수 없어요. 코드를 다시 확인해 주세요.' using errcode = 'P0001';
  end if;
  if v_invite.used_at is not null then
    raise exception '이미 사용된 1회용 초대코드예요.' using errcode = 'P0001';
  end if;
  if v_invite.expires_at < now() then
    raise exception '초대코드가 만료됐어요. 새 코드를 받아 주세요.' using errcode = 'P0001';
  end if;

  v_name := coalesce(
    nullif(btrim(p_display_name), ''),
    case when v_invite.target_role = 'parent' then '부모님' else '학생' end
  );
  v_is_under_14 := (p_birth_date is not null and p_birth_date > (current_date - interval '14 years')::date);

  insert into public.family_members(family_id, user_id, role, display_name, birth_date, is_under_14)
  values (v_invite.family_id, v_uid, v_invite.target_role, v_name, p_birth_date, v_is_under_14)
  on conflict (family_id, user_id) do update
    set display_name = excluded.display_name,
        birth_date = coalesce(excluded.birth_date, public.family_members.birth_date),
        is_under_14 = excluded.is_under_14 or public.family_members.is_under_14;

  update public.family_invites
     set used_by = v_uid, used_by_name = v_name, used_at = now()
   where id = v_invite.id
     and used_at is null;

  insert into public.phase1_metrics_events(family_id, event_type, actor_id, payload)
  values (v_invite.family_id, 'invite_redeemed', v_uid, jsonb_build_object('role', v_invite.target_role));

  return v_invite.family_id;
end;
$$;

-- 7.3 세션 종료 + 포인트 자동 적립 (자녀)
--     - 주(월요일 00:00 KST) / 월(1일 00:00 KST) 상한을 함께 적용
--     - good → confirmed, needs_review → pending (부모 확인 전)
--     - auto_credited = true 로 원장에 1건 기입
create or replace function public.finish_study_session(
  p_session_id uuid,
  p_started_at timestamptz,
  p_ended_at timestamptz,
  p_active_seconds int,
  p_paused_seconds int,
  p_timer_mode text,
  p_lecture_mode boolean,
  p_screen_shared boolean,
  p_confidence_level text,
  p_confidence_reason text,
  p_planned_focus_min int default null,
  p_planned_break_min int default null
)
returns public.study_sessions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_family_id uuid;
  v_rules public.rules;
  v_week_start timestamptz;
  v_month_start timestamptz;
  v_week_used int;
  v_month_used int;
  v_raw int;
  v_week_remaining int;
  v_month_remaining int;
  v_credited int;
  v_capped int;
  v_cap_hit text;
  v_bucket text;
  v_session public.study_sessions;
begin
  if v_uid is null then
    raise exception '로그인이 필요해요.' using errcode = '28000';
  end if;

  select fm.family_id into v_family_id
  from public.family_members fm
  where fm.user_id = v_uid and fm.role = 'child'
  order by fm.joined_at
  limit 1;

  if v_family_id is null then
    raise exception '자녀 구성원만 세션을 종료할 수 있어요.' using errcode = '42501';
  end if;

  select * into v_rules from public.rules where family_id = v_family_id;
  if not found then
    raise exception '가족 규칙이 없어요.' using errcode = 'P0001';
  end if;

  -- 주/월 경계 (KST 기준)
  v_week_start := date_trunc('week', p_ended_at at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  v_month_start := date_trunc('month', p_ended_at at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';

  select coalesce(sum(credited_amount), 0) into v_week_used
  from public.study_sessions
  where child_id = v_uid
    and ended_at >= v_week_start
    and ended_at < v_week_start + interval '7 days';

  select coalesce(sum(credited_amount), 0) into v_month_used
  from public.study_sessions
  where child_id = v_uid
    and ended_at >= v_month_start
    and ended_at < v_month_start + interval '1 month';

  -- 단가 × 시간 → 10원 단위 내림
  v_raw := (floor((p_active_seconds * v_rules.rate_per_hour / 3600.0) / 10.0) * 10)::int;
  v_week_remaining := greatest(0, v_rules.weekly_cap - v_week_used);
  v_month_remaining := greatest(0, v_rules.monthly_cap - v_month_used);
  v_credited := least(v_raw, v_week_remaining, v_month_remaining);
  v_capped := v_raw - v_credited;
  if v_capped > 0 then
    v_cap_hit := case when v_week_remaining <= v_month_remaining then 'weekly' else 'monthly' end;
  end if;
  v_bucket := case when p_confidence_level = 'good' then 'confirmed' else 'pending' end;

  insert into public.study_sessions(
    id, family_id, child_id, started_at, ended_at, active_seconds, paused_seconds,
    timer_mode, planned_focus_min, planned_break_min, lecture_mode, screen_shared,
    confidence_level, confidence_reason, raw_amount, credited_amount, capped_amount,
    cap_hit, auto_credited
  )
  values (
    p_session_id, v_family_id, v_uid, p_started_at, p_ended_at, p_active_seconds, coalesce(p_paused_seconds, 0),
    p_timer_mode, p_planned_focus_min, p_planned_break_min,
    coalesce(p_lecture_mode, false), coalesce(p_screen_shared, false),
    p_confidence_level, p_confidence_reason, v_raw, v_credited, v_capped,
    v_cap_hit, v_credited > 0
  )
  returning * into v_session;

  if v_credited > 0 then
    insert into public.point_ledger(
      family_id, child_id, session_id, entry_type, bucket, amount, auto_credited, memo, created_by
    )
    values (
      v_family_id, v_uid, v_session.id, 'auto_credit', v_bucket, v_credited, true,
      case when v_capped > 0
           then '자동 적립 (상한으로 ' || v_capped || '원 제외)'
           else '세션 종료 자동 적립' end,
      v_uid
    );
  end if;

  insert into public.phase1_metrics_events(family_id, event_type, session_id, actor_id, payload)
  values (
    v_family_id, 'session_completed', v_session.id, v_uid,
    jsonb_build_object(
      'active_seconds', p_active_seconds,
      'credited', v_credited,
      'bucket', v_bucket,
      'confidence', p_confidence_level,
      'timer_mode', p_timer_mode
    )
  );

  if v_cap_hit is not null then
    insert into public.phase1_metrics_events(family_id, event_type, session_id, actor_id, payload)
    values (
      v_family_id, 'cap_reached', v_session.id, v_uid,
      jsonb_build_object('cap_hit', v_cap_hit, 'capped_amount', v_capped)
    );
  end if;

  return v_session;
end;
$$;

-- 7.4 결과 인증 (자녀 본인 확인 체크 필수 · 보관 기간/삭제 예정일 자동 계산)
create or replace function public.submit_study_proof(
  p_session_id uuid,
  p_proof_type text,
  p_child_confirmed boolean,
  p_summary_text text default null,
  p_photo_path text default null,
  p_photo_name text default null
)
returns public.study_proofs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.study_sessions;
  v_days int;
  v_proof public.study_proofs;
begin
  if v_uid is null then
    raise exception '로그인이 필요해요.' using errcode = '28000';
  end if;
  if coalesce(p_child_confirmed, false) is not true then
    raise exception '업로드 전 자녀 본인 확인 체크가 필요해요.' using errcode = 'P0001';
  end if;

  select * into v_session
  from public.study_sessions
  where id = p_session_id and child_id = v_uid;
  if not found then
    raise exception '세션을 찾을 수 없어요.' using errcode = 'P0001';
  end if;

  select proof_retention_days into v_days from public.rules where family_id = v_session.family_id;
  v_days := coalesce(v_days, 30);

  insert into public.study_proofs(
    session_id, family_id, child_id, proof_type, summary_text, photo_path, photo_name,
    child_confirmed_at, retention_days, expires_at
  )
  values (
    p_session_id, v_session.family_id, v_uid, p_proof_type,
    nullif(btrim(p_summary_text), ''), p_photo_path, p_photo_name,
    now(), v_days, now() + make_interval(days => v_days)
  )
  returning * into v_proof;

  update public.study_sessions set proof_id = v_proof.id where id = p_session_id;

  insert into public.phase1_metrics_events(family_id, event_type, session_id, actor_id, payload)
  values (v_session.family_id, 'proof_submitted', p_session_id, v_uid, jsonb_build_object('proof_type', p_proof_type));

  return v_proof;
end;
$$;

-- 7.5 1줄 이의신청 (자녀) — 포인트를 on_hold 버킷으로 옮긴다
create or replace function public.open_dispute(p_session_id uuid, p_note text)
returns public.study_sessions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_session public.study_sessions;
  v_note text;
  v_pending int;
  v_confirmed int;
  v_from text;
  v_amount int;
  v_group uuid := gen_random_uuid();
begin
  if v_uid is null then
    raise exception '로그인이 필요해요.' using errcode = '28000';
  end if;

  v_note := regexp_replace(btrim(coalesce(p_note, '')), '\s+', ' ', 'g');
  if v_note = '' then
    raise exception '이의신청 이유를 한 줄로 적어 주세요.' using errcode = 'P0001';
  end if;
  if char_length(v_note) > 80 then
    raise exception '이의신청은 한 줄(80자)까지만 적을 수 있어요.' using errcode = 'P0001';
  end if;

  select * into v_session
  from public.study_sessions
  where id = p_session_id and child_id = v_uid
  for update;

  if not found then
    raise exception '세션을 찾을 수 없어요.' using errcode = 'P0001';
  end if;
  if v_session.dispute_status <> 'none' then
    raise exception '이미 이의신청했거나 해결된 세션이에요.' using errcode = 'P0001';
  end if;

  select
    coalesce(sum(amount) filter (where bucket = 'pending'), 0),
    coalesce(sum(amount) filter (where bucket = 'confirmed'), 0)
  into v_pending, v_confirmed
  from public.point_ledger
  where session_id = p_session_id;

  if v_pending > 0 then
    v_from := 'pending';
    v_amount := v_pending;
  elsif v_confirmed > 0 then
    v_from := 'confirmed';
    v_amount := v_confirmed;
  else
    raise exception '이의신청할 수 있는 적립 포인트가 없어요.' using errcode = 'P0001';
  end if;

  insert into public.point_ledger(
    family_id, child_id, session_id, transfer_group_id, entry_type, bucket, amount, auto_credited, memo, created_by
  )
  values
    (v_session.family_id, v_uid, p_session_id, v_group, 'dispute_hold', v_from, -v_amount, false, '이의신청 보류: ' || v_note, v_uid),
    (v_session.family_id, v_uid, p_session_id, v_group, 'dispute_hold', 'on_hold', v_amount, false, '이의신청 보류: ' || v_note, v_uid);

  update public.study_sessions
     set dispute_note = v_note,
         dispute_status = 'open',
         dispute_opened_at = now(),
         dispute_resolved_at = null
   where id = p_session_id
  returning * into v_session;

  insert into public.phase1_metrics_events(family_id, event_type, session_id, actor_id, payload)
  values (v_session.family_id, 'dispute_opened', p_session_id, v_uid, jsonb_build_object('note', v_note));

  return v_session;
end;
$$;

-- 7.6 확인 필요 세션 승인/차감 (부모)
--     이의신청 중(dispute_status = 'open')이면 확정 차감을 보류하고 예외를 던진다.
create or replace function public.approve_pending_credit(
  p_session_id uuid,
  p_deduct_amount int default 0,
  p_memo text default null
)
returns public.study_sessions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.study_sessions;
  v_pending int;
  v_deduct int;
  v_group uuid := gen_random_uuid();
  v_memo text;
begin
  select * into v_session from public.study_sessions where id = p_session_id for update;
  if not found then
    raise exception '세션을 찾을 수 없어요.' using errcode = 'P0001';
  end if;
  if not public.is_family_parent(v_session.family_id) then
    raise exception '부모만 확인할 수 있어요.' using errcode = '42501';
  end if;
  if v_session.dispute_status = 'open' then
    raise exception '이의신청 중에는 포인트 확정 차감이 보류됩니다.' using errcode = 'P0001';
  end if;

  select coalesce(sum(amount), 0) into v_pending
  from public.point_ledger
  where session_id = p_session_id and bucket = 'pending';

  if v_pending <= 0 then
    raise exception '확인 대기 중인 포인트가 없어요.' using errcode = 'P0001';
  end if;

  v_deduct := greatest(0, least(coalesce(p_deduct_amount, 0), v_pending));
  v_memo := coalesce(nullif(btrim(p_memo), ''), '부모 확인 후 확정');

  -- pending → confirmed
  insert into public.point_ledger(
    family_id, child_id, session_id, transfer_group_id, entry_type, bucket, amount, auto_credited, memo, created_by
  )
  values
    (v_session.family_id, v_session.child_id, p_session_id, v_group, 'review_approve', 'pending', -v_pending, false, v_memo, auth.uid()),
    (v_session.family_id, v_session.child_id, p_session_id, v_group, 'review_approve', 'confirmed', v_pending, false, v_memo, auth.uid());

  if v_deduct > 0 then
    insert into public.point_ledger(
      family_id, child_id, session_id, entry_type, bucket, amount, auto_credited, memo, created_by
    )
    values (
      v_session.family_id, v_session.child_id, p_session_id, 'deduction', 'confirmed', -v_deduct, false,
      coalesce(nullif(btrim(p_memo), ''), '부모 차감'), auth.uid()
    );
  end if;

  insert into public.phase1_metrics_events(family_id, event_type, session_id, actor_id, payload)
  values (
    v_session.family_id,
    case when v_deduct > 0 then 'review_deducted' else 'review_approved' end,
    p_session_id, auth.uid(),
    jsonb_build_object('deduction', v_deduct)
  );

  return v_session;
end;
$$;

-- 7.7 이의신청 해결 (부모)
--     - uphold: 자녀 인용(전액 on_hold → confirmed)
--     - adjust: 일부만 차감(음수 deduction) 후 나머지 on_hold → confirmed
create or replace function public.resolve_study_dispute(
  p_session_id uuid,
  p_decision text,
  p_deduct_amount int default 0,
  p_note text default null
)
returns public.study_sessions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.study_sessions;
  v_held int;
  v_deduct int;
  v_release int;
  v_group uuid := gen_random_uuid();
  v_memo text;
begin
  if p_decision not in ('uphold', 'adjust') then
    raise exception '결정은 uphold 또는 adjust 여야 해요.' using errcode = 'P0001';
  end if;

  select * into v_session from public.study_sessions where id = p_session_id for update;
  if not found then
    raise exception '세션을 찾을 수 없어요.' using errcode = 'P0001';
  end if;
  if not public.is_family_parent(v_session.family_id) then
    raise exception '부모만 이의신청을 해결할 수 있어요.' using errcode = '42501';
  end if;
  if v_session.dispute_status <> 'open' then
    raise exception '진행 중인 이의신청이 없어요.' using errcode = 'P0001';
  end if;

  select coalesce(sum(amount), 0) into v_held
  from public.point_ledger
  where session_id = p_session_id and bucket = 'on_hold';

  if v_held <= 0 then
    raise exception '보류 중인 포인트가 없어요.' using errcode = 'P0001';
  end if;

  v_deduct := case when p_decision = 'adjust'
                   then greatest(0, least(coalesce(p_deduct_amount, 0), v_held))
                   else 0 end;
  v_release := v_held - v_deduct;
  v_memo := coalesce(
    nullif(btrim(p_note), ''),
    case when p_decision = 'uphold' then '이의신청 인용' else '이의신청 조정 후 확정' end
  );

  if v_deduct > 0 then
    insert into public.point_ledger(
      family_id, child_id, session_id, entry_type, bucket, amount, auto_credited, memo, created_by
    )
    values (
      v_session.family_id, v_session.child_id, p_session_id, 'deduction', 'on_hold', -v_deduct, false,
      coalesce(nullif(btrim(p_note), ''), '이의신청 조정 차감'), auth.uid()
    );
  end if;

  if v_release > 0 then
    insert into public.point_ledger(
      family_id, child_id, session_id, transfer_group_id, entry_type, bucket, amount, auto_credited, memo, created_by
    )
    values
      (v_session.family_id, v_session.child_id, p_session_id, v_group, 'dispute_release', 'on_hold', -v_release, false, v_memo, auth.uid()),
      (v_session.family_id, v_session.child_id, p_session_id, v_group, 'dispute_release', 'confirmed', v_release, false, v_memo, auth.uid());
  end if;

  update public.study_sessions
     set dispute_status = case when p_decision = 'uphold' then 'resolved_uphold' else 'resolved_adjust' end,
         dispute_resolved_at = now(),
         parent_resolution_note = nullif(btrim(p_note), '')
   where id = p_session_id
  returning * into v_session;

  insert into public.phase1_metrics_events(family_id, event_type, session_id, actor_id, payload)
  values (
    v_session.family_id, 'dispute_resolved', p_session_id, auth.uid(),
    jsonb_build_object('decision', p_decision, 'deduction', v_deduct)
  );

  return v_session;
end;
$$;

-- 7.8 송금 완료 체크 (부모) — 확정 잔액을 paid_out 으로 옮기고 payout_request 를 marked_sent 로
create or replace function public.mark_payout_sent(
  p_payout_request_id uuid,
  p_transfer_ref text default null
)
returns public.payout_requests
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req public.payout_requests;
  v_group uuid := gen_random_uuid();
begin
  select * into v_req from public.payout_requests where id = p_payout_request_id for update;
  if not found then
    raise exception '송금 요청을 찾을 수 없어요.' using errcode = 'P0001';
  end if;
  if not public.is_family_parent(v_req.family_id) then
    raise exception '부모만 송금 완료를 체크할 수 있어요.' using errcode = '42501';
  end if;
  if v_req.status = 'marked_sent' then
    raise exception '이미 송금 완료 체크된 요청이에요.' using errcode = 'P0001';
  end if;
  if v_req.status <> 'pending' then
    raise exception '송금 대기 상태가 아니에요.' using errcode = 'P0001';
  end if;

  insert into public.point_ledger(
    family_id, child_id, payout_request_id, transfer_group_id, entry_type, bucket, amount, auto_credited, memo, created_by
  )
  values
    (v_req.family_id, v_req.child_id, v_req.id, v_group, 'payout', 'confirmed', -v_req.amount, false, '부모 송금 완료 체크', auth.uid()),
    (v_req.family_id, v_req.child_id, v_req.id, v_group, 'payout', 'paid_out', v_req.amount, false, '송금 완료', auth.uid());

  update public.study_sessions
     set payout_request_id = v_req.id
   where id = any(v_req.session_ids);

  update public.payout_requests
     set status = 'marked_sent',
         marked_sent_at = now(),
         marked_sent_by = auth.uid(),
         transfer_ref = coalesce(nullif(btrim(p_transfer_ref), ''), transfer_ref)
   where id = v_req.id
  returning * into v_req;

  insert into public.phase1_metrics_events(family_id, event_type, actor_id, payload)
  values (
    v_req.family_id, 'payout_marked_sent', auth.uid(),
    jsonb_build_object('amount', v_req.amount, 'method', v_req.method, 'payout_cycle', v_req.payout_cycle)
  );

  return v_req;
end;
$$;

-- 7.9 자녀는 세션의 적립·확정 필드를 직접 바꿀 수 없다 (이의신청은 open_dispute RPC만)
create or replace function public.guard_session_child_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null
     and old.child_id = auth.uid()
     and not public.is_family_parent(old.family_id)
  then
    if new.credited_amount is distinct from old.credited_amount
       or new.raw_amount is distinct from old.raw_amount
       or new.capped_amount is distinct from old.capped_amount
       or new.cap_hit is distinct from old.cap_hit
       or new.confidence_level is distinct from old.confidence_level
       or new.confidence_reason is distinct from old.confidence_reason
       or new.auto_credited is distinct from old.auto_credited
       or new.payout_request_id is distinct from old.payout_request_id
       or new.family_id is distinct from old.family_id
       or new.child_id is distinct from old.child_id
       or new.started_at is distinct from old.started_at
       or new.ended_at is distinct from old.ended_at
       or new.active_seconds is distinct from old.active_seconds
    then
      raise exception '자녀는 세션의 적립·확정 필드를 직접 바꿀 수 없어요. 이의신청은 open_dispute RPC를 사용해 주세요.'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_study_sessions_guard_child
  before update on public.study_sessions
  for each row execute function public.guard_session_child_update();

-- ============================================================================
-- 8. 뷰 — 3단계 잔액 & Phase 1 성공 지표
-- ============================================================================

-- 8.1 자녀별 3단계 잔액 (확정 / 확인 대기 / 이의신청 보류)
create or replace view public.child_point_balances
with (security_invoker = true) as
select
  family_id,
  child_id,
  coalesce(sum(amount) filter (where bucket = 'confirmed'), 0)::int as confirmed_balance,
  coalesce(sum(amount) filter (where bucket = 'pending'), 0)::int as pending_balance,
  coalesce(sum(amount) filter (where bucket = 'on_hold'), 0)::int as on_hold_balance,
  coalesce(sum(amount) filter (where bucket = 'paid_out'), 0)::int as paid_out_total
from public.point_ledger
group by family_id, child_id;

-- 8.2 가족 × 주(KST 월요일 시작) 지표
--   - approved_to_sent        : 그 주에 적립(승인)이 있었고 실제 송금 완료 체크도 있었는지
--   - cap_exhausted           : 그 주에 상한으로 일부 금액이 잘렸는지 (cap_reached 이벤트)
--   - returned_after_cap      : 상한 소진 다음 7일 안에 다시 세션을 완료했는지
--   - dispute_rate            : 이의신청 수 / 확인 필요 세션 수
create or replace view public.phase1_weekly_metrics
with (security_invoker = true) as
with weeks as (
  select
    f.id as family_id,
    gs::date as week_start
  from public.families f
  cross join lateral generate_series(
    date_trunc('week', (f.created_at at time zone 'Asia/Seoul'))::timestamp,
    date_trunc('week', (now() at time zone 'Asia/Seoul'))::timestamp,
    interval '1 week'
  ) as gs
),
per_week as (
  select
    w.family_id,
    w.week_start,
    count(s.id) as sessions_completed,
    count(s.id) filter (where s.confidence_level = 'needs_review') as needs_review_sessions,
    count(s.id) filter (where s.dispute_status <> 'none') as disputed_sessions,
    coalesce(sum(s.credited_amount), 0)::int as credited_amount
  from weeks w
  left join public.study_sessions s
    on s.family_id = w.family_id
   and (s.ended_at at time zone 'Asia/Seoul')::date >= w.week_start
   and (s.ended_at at time zone 'Asia/Seoul')::date < w.week_start + 7
  group by w.family_id, w.week_start
),
events_week as (
  select
    w.family_id,
    w.week_start,
    count(e.id) filter (where e.event_type = 'dispute_opened') as disputes_opened,
    count(e.id) filter (where e.event_type in ('review_approved', 'review_deducted')) as reviews_resolved,
    count(e.id) filter (where e.event_type = 'payout_marked_sent') as payout_marks,
    coalesce(sum((e.payload->>'amount')::int) filter (where e.event_type = 'payout_marked_sent'), 0)::int as payout_sent_amount,
    count(e.id) filter (where e.event_type = 'cap_reached') as cap_reached_events
  from weeks w
  left join public.phase1_metrics_events e
    on e.family_id = w.family_id
   and (e.created_at at time zone 'Asia/Seoul')::date >= w.week_start
   and (e.created_at at time zone 'Asia/Seoul')::date < w.week_start + 7
  group by w.family_id, w.week_start
),
cap_weeks as (
  select family_id, week_start, (cap_reached_events > 0) as cap_exhausted
  from events_week
),
return_after_cap as (
  select
    cw.family_id,
    cw.week_start,
    exists (
      select 1
      from public.study_sessions s
      where s.family_id = cw.family_id
        and s.ended_at >= ((cw.week_start + 7)::timestamp at time zone 'Asia/Seoul')
        and s.ended_at < ((cw.week_start + 14)::timestamp at time zone 'Asia/Seoul')
    ) as returned_after_cap
  from cap_weeks cw
  where cw.cap_exhausted
)
select
  pw.family_id,
  pw.week_start,
  row_number() over (partition by pw.family_id order by pw.week_start)::int as family_week_no,
  pw.sessions_completed::int as sessions_completed,
  pw.needs_review_sessions::int as needs_review_sessions,
  pw.disputed_sessions::int as disputed_sessions,
  pw.credited_amount,
  (pw.credited_amount > 0) as approved,
  ew.reviews_resolved::int as reviews_resolved,
  ew.disputes_opened::int as disputes_opened,
  ew.payout_marks::int as payout_marks,
  ew.payout_sent_amount,
  coalesce(cw.cap_exhausted, false) as cap_exhausted,
  coalesce(rc.returned_after_cap, false) as returned_after_cap,
  (pw.credited_amount > 0 and ew.payout_sent_amount > 0) as approved_to_sent,
  coalesce(
    round(ew.disputes_opened::numeric / nullif(pw.needs_review_sessions, 0), 3),
    0
  ) as dispute_rate
from per_week pw
join events_week ew
  on ew.family_id = pw.family_id
 and ew.week_start = pw.week_start
left join cap_weeks cw
  on cw.family_id = pw.family_id
 and cw.week_start = pw.week_start
left join return_after_cap rc
  on rc.family_id = pw.family_id
 and rc.week_start = pw.week_start;

-- 8.3 Phase 1 검증 지표 3종 요약 (가족 10팀 기준)
--   ① week2_approved_to_sent_family_rate : 2주차에 승인(적립)이 있었던 가족 중 실제 송금 완료 체크까지 간 가족 비율
--   ② cap_return_rate                    : 상한을 소진한 가족-주 중 다음 7일 안에 다시 공부한 비율
--   ③ dispute_rate                       : 확인 필요 세션 대비 이의신청 비율
create or replace view public.phase1_kpi_summary
with (security_invoker = true) as
with first_week as (
  select family_id, min(week_start) as week1_start
  from public.phase1_weekly_metrics
  group by family_id
),
week2 as (
  select m.*
  from public.phase1_weekly_metrics m
  join first_week fw
    on fw.family_id = m.family_id
   and m.week_start = fw.week1_start + 7
),
cap as (
  select * from public.phase1_weekly_metrics where cap_exhausted
)
select
  round(
    (select count(*) filter (where approved_to_sent) from week2)::numeric
      / nullif((select count(*) filter (where credited_amount > 0) from week2), 0),
    3
  ) as week2_approved_to_sent_family_rate,
  round(
    (select count(*) filter (where returned_after_cap) from cap)::numeric
      / nullif((select count(*) from cap), 0),
    3
  ) as cap_return_rate,
  round(
    coalesce(
      (select sum(disputes_opened)::numeric / nullif(sum(needs_review_sessions), 0) from public.phase1_weekly_metrics),
      0
    ),
    3
  ) as dispute_rate,
  (select count(distinct family_id) from public.phase1_weekly_metrics)::int as families_tracked,
  (select count(*) from week2)::int as families_in_week2;

-- ============================================================================
-- 9. RLS — 전 테이블 활성화 + 부모/자녀/가족 단위 정책
--    (양쪽 동일 데이터 공개 원칙: 기록 SELECT 는 가족 구성원 전체에 열림)
-- ============================================================================
alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.family_invites enable row level security;
alter table public.rules enable row level security;
alter table public.rule_change_history enable row level security;
alter table public.study_sessions enable row level security;
alter table public.study_proofs enable row level security;
alter table public.optional_snapshots enable row level security;
alter table public.payout_requests enable row level security;
alter table public.point_ledger enable row level security;
alter table public.consent_records enable row level security;
alter table public.phase1_metrics_events enable row level security;

-- 9.1 families
create policy families_select_member on public.families
  for select using (public.is_family_member(id));

create policy families_insert_self on public.families
  for insert with check (created_by = auth.uid());

create policy families_update_parent on public.families
  for update using (public.is_family_parent(id))
  with check (public.is_family_parent(id));

-- 9.2 family_members
create policy family_members_select_family on public.family_members
  for select using (public.is_family_member(family_id));

-- 부모 부트스트랩: 자기가 만든 family 에 자기 자신을 parent 로 등록
create policy family_members_insert_bootstrap_parent on public.family_members
  for insert with check (
    user_id = auth.uid()
    and role = 'parent'
    and exists (
      select 1 from public.families f
      where f.id = family_id and f.created_by = auth.uid()
    )
  );

create policy family_members_update_parent on public.family_members
  for update using (public.is_family_parent(family_id))
  with check (public.is_family_parent(family_id));

-- 자녀 구성원 등록은 redeem_family_invite RPC(security definer)로만

-- 9.3 family_invites (초대코드)
create policy family_invites_select_member on public.family_invites
  for select using (public.is_family_member(family_id));

create policy family_invites_insert_member on public.family_invites
  for insert with check (
    public.is_family_member(family_id)
    and issued_by = auth.uid()
    and issued_by_role = public.family_role(family_id)
  );

create policy family_invites_delete_parent_unused on public.family_invites
  for delete using (public.is_family_parent(family_id) and used_at is null);

-- 사용 처리(used_at)는 redeem_family_invite RPC 로만 (1회용 강제)

-- 9.4 rules (부모 수정 · 가족 전체 조회)
create policy rules_select_family on public.rules
  for select using (public.is_family_member(family_id));

create policy rules_insert_parent on public.rules
  for insert with check (public.is_family_parent(family_id));

create policy rules_update_parent on public.rules
  for update using (public.is_family_parent(family_id))
  with check (public.is_family_parent(family_id));

-- 9.5 rule_change_history (양쪽 노출 · 쓰기는 트리거만)
create policy rule_change_history_select_family on public.rule_change_history
  for select using (public.is_family_member(family_id));

-- 9.6 study_sessions
create policy study_sessions_select_family on public.study_sessions
  for select using (public.is_family_member(family_id));

create policy study_sessions_insert_child_self on public.study_sessions
  for insert with check (
    child_id = auth.uid()
    and public.family_role(family_id) = 'child'
  );

create policy study_sessions_update_child_self on public.study_sessions
  for update using (
    child_id = auth.uid()
    and public.family_role(family_id) = 'child'
  )
  with check (child_id = auth.uid());

create policy study_sessions_update_parent on public.study_sessions
  for update using (public.is_family_parent(family_id))
  with check (public.is_family_parent(family_id));

-- 9.7 study_proofs (가족 전체 조회 · 자녀 업로드/삭제(중단 수단) · 부모는 조회만)
create policy study_proofs_select_family on public.study_proofs
  for select using (public.is_family_member(family_id));

create policy study_proofs_insert_child_self on public.study_proofs
  for insert with check (
    child_id = auth.uid()
    and public.family_role(family_id) = 'child'
    and child_confirmed_at is not null
  );

create policy study_proofs_update_child_self on public.study_proofs
  for update using (child_id = auth.uid())
  with check (child_id = auth.uid());

create policy study_proofs_delete_child_self on public.study_proofs
  for delete using (child_id = auth.uid());

-- 9.8 optional_snapshots (기본 OFF · 규칙 ON + 자녀 미중단일 때만 자녀 업로드)
create policy optional_snapshots_select_family on public.optional_snapshots
  for select using (public.is_family_member(family_id));

create policy optional_snapshots_insert_child_self on public.optional_snapshots
  for insert with check (
    child_id = auth.uid()
    and public.family_role(family_id) = 'child'
    and exists (
      select 1 from public.rules r
      where r.family_id = family_id and r.optional_snapshot_enabled = true
    )
    and coalesce(
      (
        select c.granted
        from public.consent_records c
        where c.family_id = family_id
          and c.kind = 'child_collection_pause'
        order by c.created_at desc
        limit 1
      ),
      true
    ) = true
  );

create policy optional_snapshots_update_child_self on public.optional_snapshots
  for update using (child_id = auth.uid())
  with check (child_id = auth.uid());

create policy optional_snapshots_delete_family on public.optional_snapshots
  for delete using (public.is_family_member(family_id));

-- 9.9 payout_requests (가족 전체 조회 · 부모 생성/수정 · 완료 체크는 mark_payout_sent RPC)
create policy payout_requests_select_family on public.payout_requests
  for select using (public.is_family_member(family_id));

create policy payout_requests_insert_parent on public.payout_requests
  for insert with check (
    public.is_family_parent(family_id)
    and status = 'pending'
    and method in ('manual_transfer', 'toss_sdk')
  );

create policy payout_requests_update_parent on public.payout_requests
  for update using (public.is_family_parent(family_id))
  with check (public.is_family_parent(family_id));

-- 9.10 point_ledger (append-only: SELECT 만 허용, 쓰기는 RPC/트리거만)
create policy point_ledger_select_family on public.point_ledger
  for select using (public.is_family_member(family_id));

-- 9.11 consent_records
--   - guardian_under14: 부모만
--   - child_notice_self / child_collection_pause: 자녀 본인만
create policy consent_records_select_family on public.consent_records
  for select using (public.is_family_member(family_id));

create policy consent_records_insert_member on public.consent_records
  for insert with check (
    public.is_family_member(family_id)
    and granted_by = auth.uid()
    and (
      (kind = 'guardian_under14' and public.is_family_parent(family_id))
      or (kind in ('child_notice_self', 'child_collection_pause') and child_id = auth.uid())
    )
  );

create policy consent_records_update_guardian_or_child on public.consent_records
  for update using (
    (kind = 'guardian_under14' and public.is_family_parent(family_id))
    or (kind in ('child_notice_self', 'child_collection_pause') and child_id = auth.uid())
  )
  with check (
    (kind = 'guardian_under14' and public.is_family_parent(family_id))
    or (kind in ('child_notice_self', 'child_collection_pause') and child_id = auth.uid())
  );

-- 9.12 phase1_metrics_events
create policy phase1_metrics_events_select_family on public.phase1_metrics_events
  for select using (family_id is not null and public.is_family_member(family_id));

create policy phase1_metrics_events_insert_family on public.phase1_metrics_events
  for insert with check (
    family_id is not null
    and public.is_family_member(family_id)
    and (actor_id = auth.uid() or actor_id is null)
  );

-- ============================================================================
-- 10. 권한 (함수 실행 권한을 로그인 사용자로 제한)
-- ============================================================================
revoke all on function public.create_family(text, text) from public, anon;
revoke all on function public.redeem_family_invite(text, text, date) from public, anon;
revoke all on function public.finish_study_session(
  uuid, timestamptz, timestamptz, int, int, text, boolean, boolean, text, text, int, int
) from public, anon;
revoke all on function public.submit_study_proof(uuid, text, boolean, text, text, text) from public, anon;
revoke all on function public.open_dispute(uuid, text) from public, anon;
revoke all on function public.approve_pending_credit(uuid, int, text) from public, anon;
revoke all on function public.resolve_study_dispute(uuid, text, int, text) from public, anon;
revoke all on function public.mark_payout_sent(uuid, text) from public, anon;

grant execute on function public.create_family(text, text) to authenticated;
grant execute on function public.redeem_family_invite(text, text, date) to authenticated;
grant execute on function public.finish_study_session(
  uuid, timestamptz, timestamptz, int, int, text, boolean, boolean, text, text, int, int
) to authenticated;
grant execute on function public.submit_study_proof(uuid, text, boolean, text, text, text) to authenticated;
grant execute on function public.open_dispute(uuid, text) to authenticated;
grant execute on function public.approve_pending_credit(uuid, int, text) to authenticated;
grant execute on function public.resolve_study_dispute(uuid, text, int, text) to authenticated;
grant execute on function public.mark_payout_sent(uuid, text) to authenticated;

grant select on public.child_point_balances to authenticated;
grant select on public.phase1_weekly_metrics to authenticated;
grant select on public.phase1_kpi_summary to authenticated;

-- ============================================================================
-- 11. Supabase Storage 메모 (비공개 버킷 study-proofs / study-snapshots)
--   대시보드 > Storage 에서 버킷을 만들고 아래 정책을 적용한다 (SQL 로 자동 생성하지 않음).
--
--   -- study-proofs: 가족 구성원만 읽기, 자녀 본인 폴더(child_id/...)에만 업로드·삭제
--   -- (storage.objects 정책 예시)
--   -- create policy proof_read on storage.objects for select
--   --   using (bucket_id = 'study-proofs'
--   --          and public.is_family_member((storage.foldername(name))[1]::uuid));
--   -- create policy proof_insert on storage.objects for insert
--   --   with check (bucket_id = 'study-proofs' and (storage.foldername(name))[2]::uuid = auth.uid());
--   -- create policy proof_delete on storage.objects for delete
--   --   using (bucket_id = 'study-proofs' and (storage.foldername(name))[2]::uuid = auth.uid());
--   -- 경로 규칙: {family_id}/{child_id}/{session_id}/{filename}
--
--   정리(보관 기간 만료) 배치 예시:
--   -- delete from storage.objects
--   --  where bucket_id = 'study-proofs'
--   --    and (storage.foldername(name))[3] in (
--   --          select id::text from public.study_proofs where expires_at < now() and deleted_at is null
--   --        );
--   -- update public.study_proofs set deleted_at = now() where expires_at < now() and deleted_at is null;
--
--   광고 정책(부모 화면 전용 · 비개인맞춤)은 앱 레이어에서 강제한다 — 자녀 라우트(/child/*)는 AdSlot 을 렌더링하지 않는다.
--   수익 모델: 구독 9,900원 폐기 → 무료 기본. 향후 '정산·기록 서비스 이용료'는 별도 결제 슬롯이며
--   point_ledger / payout_requests 어디에서도 용돈 송금액을 차감하지 않는다.
-- ============================================================================
