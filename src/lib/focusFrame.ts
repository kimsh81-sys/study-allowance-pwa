/**
 * 공부하면 용돈줌 v2.0.20 — 공부 중 화면 주변 상태색(집중=초록 · 비집중=노랑) 순수 로직.
 * · 집중 중(타이머가 실제로 흐르며 공부 시간이 쌓이는 상태): 선명한 에메랄드 초록색
 * · 공부중으로 안 읽히는 중(미인식·폰 응시·눈 감음·누움·거치 필요·일시정지·자리 비움·쉬는 시간·아직 확인 중): 선명한 노란색/앰버색
 * 화면 바깥 전체(뷰포트 가장자리)와 두꺼운 외곽 테두리에 이 색을 입혀, 곁눈질(주변시)로도
 * 지금 공부가 인정되고 있는지 바로 구분되게 한다. 카메라 영상 자체는 가리지 않는다.
 * 이 파일의 로직은 단위 테스트(tests/v220FocusBorderAndSplash.test.ts)로 검증한다.
 */

export type FocusFrameState = 'focus' | 'idle';

export interface FocusFrameTheme {
  state: FocusFrameState;
  /** 한국어 상태 이름 (테스트·접근성) */
  label: string;
  /** 화면 주변 전체(뷰포트 바깥 영역) 배경색 */
  bg: string;
  /** 굵은 외곽 테두리 색 */
  border: string;
  /** 외곽 글로우(그림자) 색 */
  glow: string;
  /** 상태 배지·안내용 짧은 설명 */
  hint: string;
}

export const FOCUS_FRAME_COLORS: Record<FocusFrameState, { bg: string; border: string; glow: string }> = {
  focus: { bg: '#16A34A', border: '#22C55E', glow: 'rgba(34, 197, 94, 0.55)' },
  idle: { bg: '#EAB308', border: '#FACC15', glow: 'rgba(250, 204, 21, 0.55)' },
};

export const FOCUS_FRAME_LABELS: Record<FocusFrameState, { label: string; hint: string }> = {
  focus: { label: '집중 중 · 초록', hint: '공부중 · 집중 중' },
  idle: { label: '집중 아님 · 노랑', hint: '공부중으로 읽히지 않음' },
};

/**
 * 화면 주변 상태색 판정.
 * 타이머가 쉬는 시간이 아니고 실제로 흐르고 있을 때(공부 시간이 쌓이는 중)만 초록,
 * 그 밖의 모든 상태(멈춤·자리 비움·폰 응시·눈 감음·누움·거치 필요·아직 확인 중·쉬는 시간)는 노랑.
 */
export function resolveFocusFrameState(args: {
  phase: 'focus' | 'break';
  running: boolean;
}): FocusFrameState {
  return args.phase === 'focus' && args.running ? 'focus' : 'idle';
}

export function getFocusFrameTheme(state: FocusFrameState): FocusFrameTheme {
  return {
    state,
    ...FOCUS_FRAME_LABELS[state],
    ...FOCUS_FRAME_COLORS[state],
  };
}

/**
 * v2.0.20 — 스쿼트 화면 테두리 상태: 어깨·엉덩이·무릎(또는 전신)이 보여 자세를 읽고 있으면 초록,
 * 무릎조차 안 보이거나(no_body) 모델 준비 전(null)이면 노랑.
 */
export function resolveSquatFrameState(
  status: 'no_body' | 'idle' | 'standing' | 'down' | null | undefined,
): FocusFrameState {
  return status === 'standing' || status === 'down' || status === 'idle' ? 'focus' : 'idle';
}

/** WCAG 상대 휘도·대비비 — 텍스트 가독성(4.5:1 이상) 검증용 */
export function relativeLuminance(hex: string): number {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return 0;
  const channels = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(fg: string, bg: string): number {
  const a = relativeLuminance(fg);
  const b = relativeLuminance(bg);
  const [hi, lo] = a >= b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}
