// 공부하면 용돈줌 v2.0.22 — 자연어 약속 잡기 순수 로직
// 어플디자인.pptx 8~9쪽의 "하루에 / 1주일에 / 한달에 · 공부를 / 운동을 / 기타 · 시간/회 · 금액" 빌더를
// 한 줄 문장으로 바꾼다. 예) "1주일에 공부 10시간 → 20,000원", "하루에 설거지 1회 → 500원"
import type {
  AllowancePromise,
  PromiseChangeRequest,
  PromiseKind,
  PromisePeriod,
  PromiseUnit,
} from '../types/v18';

export const PROMISE_PERIODS: Array<{ value: PromisePeriod; word: string; label: string }> = [
  { value: 'daily', word: '하루에', label: '하루에' },
  { value: 'weekly', word: '1주일에', label: '1주일에' },
  { value: 'monthly', word: '한달에', label: '한달에' },
];

export const PROMISE_KINDS: Array<{ value: PromiseKind; word: string; label: string }> = [
  { value: 'study', word: '공부', label: '공부를' },
  { value: 'exercise', word: '운동', label: '운동을' },
  { value: 'other', word: '기타', label: '기타(설거지·학원 출석 등)' },
];

export const PROMISE_UNITS: Array<{ value: PromiseUnit; word: string; label: string }> = [
  { value: 'hour', word: '시간', label: '시간' },
  { value: 'count', word: '회', label: '회' },
];

export const PROMISE_OTHER_PLACEHOLDER = '설거지, 학원 출석 등';
export const PROMISE_OTHER_MAX_LEN = 12;
export const PROMISE_TARGET_MAX = 1000;
export const PROMISE_AMOUNT_MAX = 1_000_000;
export const PROMISE_AMOUNT_MIN = 1;
export const PROMISE_TARGET_MIN = 1;

export function periodWord(period: PromisePeriod): string {
  return PROMISE_PERIODS.find((p) => p.value === period)?.word ?? '하루에';
}

export function unitWord(unit: PromiseUnit): string {
  return PROMISE_UNITS.find((u) => u.value === unit)?.word ?? '회';
}

export function kindWord(kind: PromiseKind, otherLabel?: string | null): string {
  if (kind === 'study') return '공부';
  if (kind === 'exercise') return '운동';
  const cleaned = (otherLabel ?? '').replace(/\s+/g, ' ').trim();
  return cleaned || '기타';
}

export interface PromiseDraft {
  period: PromisePeriod;
  kind: PromiseKind;
  otherLabel?: string | null;
  unit: PromiseUnit;
  target: number;
  amount: number;
}

/** 예) "1주일에 공부 10시간 → 20,000원" / "하루에 설거지 1회 → 500원" */
export function formatPromiseSentence(draft: PromiseDraft): string {
  const target = Number.isFinite(draft.target) ? draft.target : 0;
  const amount = Number.isFinite(draft.amount) ? draft.amount : 0;
  return `${periodWord(draft.period)} ${kindWord(draft.kind, draft.otherLabel)} ${target}${unitWord(draft.unit)} → ${amount.toLocaleString('ko-KR')}원`;
}

/** 저장된 약속을 같은 한 줄 문장으로 */
export function promiseSentence(promise: Pick<AllowancePromise, 'period' | 'kind' | 'other_label' | 'unit' | 'target' | 'amount'>): string {
  return formatPromiseSentence({
    period: promise.period,
    kind: promise.kind,
    otherLabel: promise.other_label,
    unit: promise.unit,
    target: promise.target,
    amount: promise.amount,
  });
}

/** 기타 약속 기본 단위 — 횟수(회) */
export function defaultUnitForKind(kind: PromiseKind): PromiseUnit {
  return kind === 'study' ? 'hour' : 'count';
}

export interface NormalizedPromiseDraft {
  period: PromisePeriod;
  kind: PromiseKind;
  other_label: string | null;
  unit: PromiseUnit;
  target: number;
  amount: number;
  photo_proof_enabled: boolean;
}

/**
 * 빌더 입력을 검증·정규화한다. 잘못된 값이면 한국어 메시지로 throw.
 * · 기타 약속에만 결과물 사진 인증(옵트인)을 허용한다 — 공부·운동은 항상 false.
 * · 사진 인증 기본값은 OFF(photoProofEnabled 를 true 로 넘긴 경우에만 켜짐).
 */
export function normalizePromiseDraft(
  input: PromiseDraft & { photoProofEnabled?: boolean },
): NormalizedPromiseDraft {
  if (!PROMISE_PERIODS.some((p) => p.value === input.period)) {
    throw new Error('약속 주기를 골라 주세요.');
  }
  if (!PROMISE_KINDS.some((k) => k.value === input.kind)) {
    throw new Error('약속 종류를 골라 주세요.');
  }
  const unit: PromiseUnit = input.unit === 'hour' ? 'hour' : 'count';
  const target = Math.floor(Number(input.target));
  const amount = Math.floor(Number(input.amount));
  if (!Number.isFinite(target) || target < PROMISE_TARGET_MIN || target > PROMISE_TARGET_MAX) {
    throw new Error(`목표는 ${PROMISE_TARGET_MIN}~${PROMISE_TARGET_MAX} 사이로 정해 주세요.`);
  }
  if (!Number.isFinite(amount) || amount < PROMISE_AMOUNT_MIN || amount > PROMISE_AMOUNT_MAX) {
    throw new Error('금액은 1원 이상으로 정해 주세요.');
  }
  let otherLabel: string | null = null;
  if (input.kind === 'other') {
    const cleaned = (input.otherLabel ?? '').replace(/\s+/g, ' ').trim();
    if (cleaned.length > PROMISE_OTHER_MAX_LEN) {
      throw new Error(`기타 이름은 ${PROMISE_OTHER_MAX_LEN}자까지 적을 수 있어요.`);
    }
    otherLabel = cleaned || '기타';
  }
  return {
    period: input.period,
    kind: input.kind,
    other_label: otherLabel,
    unit,
    target,
    amount,
    // 기타일 때만, 명시적으로 켠 경우에만 true (기본 OFF)
    photo_proof_enabled: input.kind === 'other' && input.photoProofEnabled === true,
  };
}

/** 빌더 프리뷰 — 아직 저장 전 초안 */
export function previewPromiseSentence(draft: PromiseDraft): string {
  return formatPromiseSentence(draft);
}

/**
 * 부모 화면 '변경 제안 한 줄' — 바뀐 항목만 보여 준다.
 * 예) "10시간 → 7시간 · 20,000원 → 15,000원"
 */
export function formatChangeRequestLine(
  req: Pick<PromiseChangeRequest, 'prev_target' | 'prev_amount' | 'proposed_target' | 'proposed_amount'>,
  unit: PromiseUnit,
): string {
  const parts: string[] = [];
  if (req.prev_target !== req.proposed_target) {
    parts.push(`${req.prev_target}${unitWord(unit)} → ${req.proposed_target}${unitWord(unit)}`);
  }
  if (req.prev_amount !== req.proposed_amount) {
    parts.push(`${req.prev_amount.toLocaleString('ko-KR')}원 → ${req.proposed_amount.toLocaleString('ko-KR')}원`);
  }
  return parts.join(' · ');
}

/** 변경 제안이 현재 약속과 실제로 다른지 */
export function isMeaningfulChange(
  prev: { target: number; amount: number },
  next: { target: number; amount: number },
): boolean {
  return prev.target !== next.target || prev.amount !== next.amount;
}

export function validateChangeProposal(
  prev: { target: number; amount: number },
  next: { target: number; amount: number },
): void {
  const target = Math.floor(Number(next.target));
  const amount = Math.floor(Number(next.amount));
  if (!Number.isFinite(target) || target < PROMISE_TARGET_MIN || target > PROMISE_TARGET_MAX) {
    throw new Error(`목표는 ${PROMISE_TARGET_MIN}~${PROMISE_TARGET_MAX} 사이로 정해 주세요.`);
  }
  if (!Number.isFinite(amount) || amount < PROMISE_AMOUNT_MIN || amount > PROMISE_AMOUNT_MAX) {
    throw new Error('금액은 1원 이상으로 정해 주세요.');
  }
  if (!isMeaningfulChange(prev, { target, amount })) {
    throw new Error('지금 약속과 다른 목표나 금액을 적어 주세요.');
  }
}

/** 사진 인증 안내 — 딱 이 한 줄만 보여 준다 */
export const CHORE_PHOTO_GUIDE = '결과물만 찍어 주세요';
export const CHORE_PHOTO_RETENTION_DAYS = 7;
export const CHORE_PHOTO_RETENTION_MS = CHORE_PHOTO_RETENTION_DAYS * 24 * 3600 * 1000;
