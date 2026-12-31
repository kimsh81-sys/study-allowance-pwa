// 공부하면 용돈줌 v2.0.8 — 공부용 자동 카메라·집중 게이트·타이머 가드 순수 로직
// · v2.0.8: 폰 응시(looking_at_phone)·눈 감음(eyes_closed) 게이트를 추가했다.
//   책 감지(book)는 보조 pill 일 뿐 타이머 진행 조건이 아니다 — 얼굴·시선 판정이 없으면 항상 정지.
//
// · 진입 직후 타이머는 00:00:00 정지 대기 — 자동으로 흐르지 않는다
// · 공부 시작 → 전면 셀프캠(facingMode 'user') 기본 ON, 전면은 미러링 / 후면은 미러링 해제
// · 카메라가 켜져 있는 동안 집중 상태(얼굴·자세·딴짓 물체)에 따라 타이머를 자동 일시정지/재개
// · 카메라/모델 실패 환경에서는 수동 폴백(타이머 계속/일시정지)으로 제어한다
// · 쉬는 시간·직접 일시정지·세션 종료 직후에는 스쿼트(미션용) 유도를 보여 준다
// 이 파일의 로직은 단위 테스트(tests/studyFocus.test.ts)로 검증한다.

import {
  DEFAULT_SQUAT_REWARD_PER_10,
  EXERCISE_LOCAL_STORAGE_KEY,
  isZeroSquatReward,
  parseSquatLocalState,
} from './exercise';
import { formatWon, toDateKey } from './format';

// ---------------------------------------------------------------------------
// 전면 / 후면 카메라
// ---------------------------------------------------------------------------
export type FacingMode = 'user' | 'environment';

/** 공부 시작 시 기본값 — 전면 셀프캠 */
export const DEFAULT_FACING_MODE: FacingMode = 'user';

export function toggleFacingMode(mode: FacingMode): FacingMode {
  return mode === 'user' ? 'environment' : 'user';
}

/** 전면(셀프캠)은 좌우 미러링(scale-x-[-1]), 후면은 미러링 해제 */
export function isMirroredFacing(mode: FacingMode): boolean {
  return mode === 'user';
}

export function facingLabelKo(mode: FacingMode): string {
  return mode === 'user' ? '셀프캠' : '후면캠';
}

export function getCameraConstraints(mode: FacingMode): MediaStreamConstraints {
  return {
    video: { facingMode: mode, width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false,
  };
}

// ---------------------------------------------------------------------------
// 집중 게이트 — 카메라·얼굴 자세·딴짓 물체 상태를 하나의 상태 배지로 합친다
// ---------------------------------------------------------------------------
export type CameraAiState = 'idle' | 'loading' | 'ready' | 'error';

export type GateStatus =
  | 'starting'
  | 'focused'
  | 'away'
  | 'not-focused'
  | 'distracted'
  | 'phone'
  | 'eyes-closed'
  | 'lying'
  | 'phone-tilt'
  | 'phone-motion'
  | 'camera-error'
  | 'ai-error';

/** v2.0.8 얼굴 판정 결과 — focus=순공, warn=집중 안 됨, phone=폰 응시(즉시 중지), eyes_closed=눈 감음, lying=누운 자세(즉시 중지) */
export type FaceVerdict = 'focus' | 'warn' | 'phone' | 'eyes_closed' | 'lying' | null;

export type GateTone = 'focus' | 'warn' | 'idle' | 'error';

export interface StudyGateInput {
  cameraOn: boolean;
  cameraError: string | null;
  aiState: CameraAiState;
  /** 안정화 후 확정된 얼굴 상태. null = 아직 첫 판정 전 */
  faceState: 'none' | 'present' | null;
  /** 확정된 자세·시선 판정 — focus = 순공, warn = 집중 안 됨, phone = 폰 응시, eyes_closed = 눈 감음 */
  verdictStatus: FaceVerdict;
  /** 딴짓 물체(cell phone · remote · tv · sports ball) 연속 감지로 일시정지 유지 중 */
  distractionActive: boolean;
  /** v2.0.16 — 폰 거치 각도 확인 상태. null/undefined = 센서 없음·미지원·권한 거부(폴백: 차단 안 함), 'pending' = 이벤트는 오는데 정상 거치 미확인, 'ok' = 정상 거치 확인, 'bad' = 눕거나 뒤집힘 */
  phonePosture?: 'ok' | 'pending' | 'bad' | null;
  /** v2.0.16 — 폰이 손에 들려 흔들리는 중 (DeviceMotionEvent, 확정 후) */
  phoneMoving?: boolean;
  /** 책·노트 감지 여부 — 보조 표시용. v2.0.8 게이트 판정에는 쓰지 않는다 (집중 조건 아님) */
  bookDetected?: boolean;
}

export interface StudyGateResult {
  status: GateStatus;
  /** 화면 상태 배지 문구 */
  label: string;
  /** 이 상태에서 타이머가 흘러야 하는지 */
  studying: boolean;
  /** 카메라·모델이 정상이라 자동 판정이 가능한지 (false 면 수동 폴백) */
  canAutoJudge: boolean;
  tone: GateTone;
}

export const STUDY_GATE_LABELS = {
  starting: '카메라 확인 중…',
  focused: '집중 중 · 적립 중',
  away: '자리 비움 · 일시정지',
  notFocused: '집중 안 됨 · 일시정지',
  distracted: '딴짓 감지 · 일시정지',
  phone: '폰 보는 중 · 일시정지',
  eyesClosed: '눈 감음 · 일시정지',
  lying: '누워 있음 · 일시정지',
  phoneTilt: '거치해 주세요 · 일시정지',
  phoneMotion: '폰 움직임 · 일시정지',
  cameraError: '카메라를 켜지 못했어요 · 수동 제어',
  aiError: '집중 판정을 못 켰어요 · 수동 제어',
} as const;

/** 학습 보조 물체 배지 — 책·노트가 화면에 보이면 표시 */
export const BOOK_DETECTED_LABEL = '책 감지됨';

export function evaluateStudyGate(input: StudyGateInput): StudyGateResult {
  if (input.cameraError) {
    return {
      status: 'camera-error',
      label: STUDY_GATE_LABELS.cameraError,
      studying: false,
      canAutoJudge: false,
      tone: 'error',
    };
  }
  if (!input.cameraOn || input.aiState === 'idle' || input.aiState === 'loading') {
    return {
      status: 'starting',
      label: STUDY_GATE_LABELS.starting,
      studying: false,
      canAutoJudge: false,
      tone: 'idle',
    };
  }
  if (input.aiState === 'error') {
    return {
      status: 'ai-error',
      label: STUDY_GATE_LABELS.aiError,
      studying: false,
      canAutoJudge: false,
      tone: 'error',
    };
  }
  if (input.faceState === null) {
    // 모델은 준비됐고 첫 표본을 기다리는 중
    return {
      status: 'starting',
      label: STUDY_GATE_LABELS.starting,
      studying: false,
      canAutoJudge: true,
      tone: 'idle',
    };
  }
  if (input.distractionActive) {
    return {
      status: 'distracted',
      label: STUDY_GATE_LABELS.distracted,
      studying: false,
      canAutoJudge: true,
      tone: 'warn',
    };
  }
  // v2.0.16 우선순위: 자리 비움 > 누워 있음 > 눈 감음 > 폰 보는 중 > 폰 각도 이상 > 폰 움직임
  if (input.faceState === 'none') {
    return {
      status: 'away',
      label: STUDY_GATE_LABELS.away,
      studying: false,
      canAutoJudge: true,
      tone: 'warn',
    };
  }
  if (input.faceState === 'present' && input.verdictStatus === 'lying') {
    return {
      status: 'lying',
      label: STUDY_GATE_LABELS.lying,
      studying: false,
      canAutoJudge: true,
      tone: 'warn',
    };
  }
  if (input.faceState === 'present' && input.verdictStatus === 'eyes_closed') {
    return {
      status: 'eyes-closed',
      label: STUDY_GATE_LABELS.eyesClosed,
      studying: false,
      canAutoJudge: true,
      tone: 'warn',
    };
  }
  // v2.0.8: 폰 응시·눈 감음은 얼굴이 보여도 즉시 정지 (책 감지 bookDetected 여부와 무관)
  if (input.faceState === 'present' && input.verdictStatus === 'phone') {
    return {
      status: 'phone',
      label: STUDY_GATE_LABELS.phone,
      studying: false,
      canAutoJudge: true,
      tone: 'warn',
    };
  }
  // v2.0.16 '거치해야만 시작' — 센서 이벤트가 실제로 오는 기기에서는 정상 거치 각도가 확인되기 전까지,
  // 또는 누움·뒤집힘 각도면 타이머를 0초에서 출발시키지 않는다. 센서가 없으면(null/undefined) 통과.
  if (input.phonePosture === 'pending' || input.phonePosture === 'bad') {
    return {
      status: 'phone-tilt',
      label: STUDY_GATE_LABELS.phoneTilt,
      studying: false,
      canAutoJudge: true,
      tone: 'warn',
    };
  }
  if (input.phoneMoving) {
    return {
      status: 'phone-motion',
      label: STUDY_GATE_LABELS.phoneMotion,
      studying: false,
      canAutoJudge: true,
      tone: 'warn',
    };
  }
  if (input.faceState === 'present' && input.verdictStatus === 'focus') {
    return {
      status: 'focused',
      label: STUDY_GATE_LABELS.focused,
      studying: true,
      canAutoJudge: true,
      tone: 'focus',
    };
  }
  if (input.faceState === 'present' && input.verdictStatus === 'warn') {
    return {
      status: 'not-focused',
      label: STUDY_GATE_LABELS.notFocused,
      studying: false,
      canAutoJudge: true,
      tone: 'warn',
    };
  }
  // 얼굴이 안 보이면 자리 비움 — 타이머 정지 ('책만 비추기' 우회도 여기서 걸러진다)
  return {
    status: 'away',
    label: STUDY_GATE_LABELS.away,
    studying: false,
    canAutoJudge: true,
    tone: 'warn',
  };
}

export function isGateFailure(gate: StudyGateResult): boolean {
  return gate.status === 'camera-error' || gate.status === 'ai-error';
}

// ---------------------------------------------------------------------------
// 타이머 가드 — isStudying 이 false 인 동안 elapsedSec 는 절대 늘지 않는다
// ---------------------------------------------------------------------------
export type ManualOverride = 'auto' | 'run' | 'pause';

export interface StudyTimerGuardState {
  elapsedSec: number;
  isRunning: boolean;
  isStudying: boolean;
}

/** 진입 직후 대기 상태 — 0초, 멈춤, 공부 아님 */
export function createIdleStudyTimer(): StudyTimerGuardState {
  return { elapsedSec: 0, isRunning: false, isStudying: false };
}

export function shouldAccumulateStudy(
  gate: StudyGateResult | null,
  manualOverride: ManualOverride = 'auto',
): boolean {
  if (manualOverride === 'pause') return false;
  if (manualOverride === 'run') return true; // 카메라/모델 실패 시 사용자가 직접 계속
  if (!gate || !gate.canAutoJudge) return false;
  return gate.studying;
}

export interface StudyTimerStepInput {
  gate: StudyGateResult | null;
  manualOverride?: ManualOverride;
  deltaSec: number;
}

export function stepStudyTimer(
  state: StudyTimerGuardState,
  input: StudyTimerStepInput,
): StudyTimerGuardState {
  const studying = shouldAccumulateStudy(input.gate, input.manualOverride ?? 'auto');
  if (!studying) {
    return { elapsedSec: state.elapsedSec, isRunning: false, isStudying: false };
  }
  const delta = Number.isFinite(input.deltaSec) ? Math.max(0, input.deltaSec) : 0;
  return { elapsedSec: state.elapsedSec + delta, isRunning: true, isStudying: true };
}

// ---------------------------------------------------------------------------
// 세션 상태 배지
// ---------------------------------------------------------------------------
export type SessionBadgeTone = 'focus' | 'warn' | 'idle' | 'break';

export interface SessionBadge {
  label: string;
  tone: SessionBadgeTone;
}

export function resolveSessionBadge(args: {
  phase: 'focus' | 'break';
  gate: StudyGateResult;
  manualOverride: ManualOverride;
}): SessionBadge {
  if (args.phase === 'break') return { label: '쉬는 시간', tone: 'break' };
  if (args.manualOverride === 'pause') return { label: '잠깐 멈춤 · 일시정지', tone: 'warn' };
  if (args.manualOverride === 'run') return { label: '수동 진행 중 · 적립 중', tone: 'focus' };
  if (args.gate.canAutoJudge === false) {
    return { label: args.gate.label, tone: args.gate.status === 'starting' ? 'idle' : 'warn' };
  }
  return { label: args.gate.label, tone: args.gate.tone === 'error' ? 'warn' : args.gate.tone };
}

// ---------------------------------------------------------------------------
// 용돈 누계 카드 — 실제 규칙 기반 보상 한 줄
// ---------------------------------------------------------------------------
export function formatStudyRewardRule(ratePerHour: number): string {
  const rate = Math.max(0, Math.round(Number.isFinite(ratePerHour) ? ratePerHour : 0));
  const perMin = Math.round(rate / 60);
  if (perMin <= 0) return `60분마다 ${formatWon(rate)}`;
  return `60분마다 ${formatWon(rate)} · 1분마다 ${formatWon(perMin)}`;
}

// ---------------------------------------------------------------------------
// 쉬는 시간 → 스쿼트(미션용) 유도
// ---------------------------------------------------------------------------
export const SQUAT_NUDGE_COPY = {
  title: '공부하다 졸릴 때 스쿼트 한 번!',
  cta: '스쿼트 하러 가기',
  href: '/child/mission',
} as const;

/** 미션용에 저장된 10개당 보상 금액(기본 100원)을 읽는다 */
export function readSquatRewardPer10(): number {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_SQUAT_REWARD_PER_10;
    const parsed = parseSquatLocalState(
      localStorage.getItem(EXERCISE_LOCAL_STORAGE_KEY),
      toDateKey(new Date()),
    );
    return parsed.rewardPer10;
  } catch {
    return DEFAULT_SQUAT_REWARD_PER_10;
  }
}

export function formatSquatNudgeSubline(rewardPer10: number): string {
  return isZeroSquatReward(rewardPer10) ? '10개당 기록만 · 용돈 없음' : `10개당 ${formatWon(rewardPer10)}`;
}

export interface SquatNudgeContext {
  /** 타이머 단계 — 'break' 이면 쉬는 시간 */
  phase?: 'focus' | 'break' | null;
  /** 사용자가 직접 '잠깐 쉬기'로 멈춘 상태 */
  manualPaused?: boolean;
  /** 카메라 미공부 자동 일시정지(자리 비움·딴짓·폰 보는 중·비집중) — 이때는 상태 배지가 우선이라 유도를 숨긴다 */
  autoPaused?: boolean;
  /** v2.0.8 눈 감음(졸음) 자동 일시정지 — '졸릴 때 스쿼트 한 번!' 유도를 보여 준다 */
  eyesClosed?: boolean;
  /** 세션을 막 끝낸 직후 */
  justFinished?: boolean;
}

export function shouldShowSquatNudge(ctx: SquatNudgeContext): boolean {
  if (ctx.phase === 'break') return true;
  if (ctx.eyesClosed) return true;
  if (ctx.autoPaused) return false;
  if (ctx.manualPaused) return true;
  return Boolean(ctx.justFinished);
}
