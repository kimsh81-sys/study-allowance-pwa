// 자녀 화면 문맥 광고 — 추적·행태정보 수집 없음.
// 공부/학습과 관련된 예시 광고만 정적으로 배치한다 (목업 데이터).
// 집중 보호: 공부 타이머가 진행 중이거나 일시정지 중이면(active) 광고를 표시하지 않는다.

export type ChildAdPlacement = 'child-home' | 'child-records' | 'child-wallet';

export interface ContextAd {
  id: string;
  category: '인강' | '문제집' | '문구' | '독서실' | '독서' | '영단어';
  title: string;
  subtitle: string;
  cta: string;
}

/** 학습 관련 문맥 광고 예시 (개인 정보·행태 기반 아님) */
export const CONTEXT_ADS: ContextAd[] = [
  {
    id: 'ad_lecture',
    category: '인강',
    title: '중학 인강 첫 달 0원',
    subtitle: '수학·영어 핵심 강의',
    cta: '보기',
  },
  {
    id: 'ad_workbook',
    category: '문제집',
    title: '기출 문제집 1권 무료',
    subtitle: '과목별 오답 노트 포함',
    cta: '받기',
  },
  {
    id: 'ad_stationery',
    category: '문구',
    title: '공부 플래너 세트',
    subtitle: '할 일·목표 체크 노트',
    cta: '보기',
  },
  {
    id: 'ad_studycafe',
    category: '독서실',
    title: '우리 동네 스터디카페',
    subtitle: '학생 1시간 무료 체험',
    cta: '예약',
  },
  {
    id: 'ad_vocab',
    category: '영단어',
    title: '영단어 30일 챌린지',
    subtitle: '하루 10개, 복습 자동',
    cta: '시작',
  },
];

/** 화면별로 관련성 높은 문맥 광고 하나씩 고정 배치 */
const PLACEMENT_AD_ID: Record<ChildAdPlacement, string> = {
  'child-home': 'ad_studycafe',
  'child-records': 'ad_stationery',
  'child-wallet': 'ad_lecture',
};

export const CHILD_AD_PLACEMENTS: ChildAdPlacement[] = ['child-home', 'child-records', 'child-wallet'];

export function isChildAdPlacement(value: string): value is ChildAdPlacement {
  return (CHILD_AD_PLACEMENTS as string[]).includes(value);
}

export function getContextAdForPlacement(placement: ChildAdPlacement): ContextAd {
  const id = PLACEMENT_AD_ID[placement];
  const found = CONTEXT_ADS.find((a) => a.id === id);
  return found ?? CONTEXT_ADS[0];
}

/**
 * 자녀 화면 광고 노출 규칙:
 * - 공부 타이머가 실행 중이거나 일시정지 중(timer !== null)이면 절대 표시하지 않는다.
 * - /child/study 에는 광고 슬롯 자체가 없다.
 */
export function canShowChildContextualAd(timerActive: boolean): boolean {
  return !timerActive;
}

/** 같은 문맥 광고를 반복하지 않도록 화면별 선택 목록 (테스트·검증용) */
export function getChildPlacementAdMap(): Record<ChildAdPlacement, ContextAd> {
  return {
    'child-home': getContextAdForPlacement('child-home'),
    'child-records': getContextAdForPlacement('child-records'),
    'child-wallet': getContextAdForPlacement('child-wallet'),
  };
}
