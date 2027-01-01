import type { GongbuyongMascotVariant } from '../lib/onboarding';

/**
 * 공부용 마스코트 — 인라인 SVG 대신 @3x 투명 PNG(public/mascot)를 <img> 로 그린다.
 *
 * 삼성 인터넷의 '웹페이지 자동 다크'(강제 다크)는 prefers-color-scheme: dark 를 무시하고
 * 라이트 테마를 자체 색 변환으로 어둡게 만든다. 이 변환은 인라인 SVG 도형의 색까지
 * 명도 밴드로 끌어올려(작은 도형은 반전) 갈색 눈동자·입이 밝은 회색/분홍으로 뒤집혀
 * "이상한 얼굴"이 됐다. <img> 비트맵은 색을 뒤집지 않으므로(약간 톤다운만 됨)
 * 어떤 폰·다크모드에서도 원래의 갈색 눈동자·분홍 볼터치가 그대로 보인다.
 *
 * PNG 는 scripts 없이 Playwright 로 SVG 원본을 3배 해상도(240 viewBox → 768px)로
 * 투명 배경 렌더한 것이다. 문구·도형을 바꾸면 PNG 도 다시 구워야 한다.
 */
const MASCOT_FILE: Record<GongbuyongMascotVariant, string> = {
  reading: 'mascot-reading.png',
  avatar: 'mascot-avatar.png',
  trophy: 'mascot-trophy.png',
  goal: 'mascot-goal.png',
  ai: 'mascot-ai.png',
  piggy: 'mascot-piggy.png',
  shield: 'mascot-shield.png',
  workout: 'mascot-workout.png',
  // v2.0.17 — 공부하는 모습(둥근 안경 + 펼친 책 + 노란 연필) 아기 공룡
  study: 'mascot-study.png',
};

/** 스크린리더용 마스코트 이름 — 운동 머리끈 공룡(v2.0.10)만 따로 부른다 */
const MASCOT_ALT: Record<GongbuyongMascotVariant, string> = {
  reading: '공부용 아기 공룡 마스코트',
  avatar: '공부용 아기 공룡 마스코트',
  trophy: '공부용 아기 공룡 마스코트',
  goal: '공부용 아기 공룡 마스코트',
  ai: '공부용 아기 공룡 마스코트',
  piggy: '공부용 아기 공룡 마스코트',
  shield: '공부용 아기 공룡 마스코트',
  workout: '운동 머리끈을 쓴 아기 공룡 마스코트',
  study: '안경을 쓰고 책과 연필을 든 공부하는 아기 공룡 마스코트',
};

const mascotUrl = (file: string) => `${import.meta.env.BASE_URL}mascot/${file}`;

interface MascotProps {
  variant?: GongbuyongMascotVariant;
  className?: string;
  /** 장식용이면 false(기본) — 스크린리더는 이름을 읽지 않는다 */
  labelled?: boolean;
  /** 검증용 data-testid */
  testId?: string;
}

/** 민트색 아기 공룡 `공부용` — 3배 해상도 PNG 마스코트 (전신) */
export function GongbuyongMascot({ variant = 'reading', className, labelled = false, testId }: MascotProps) {
  return (
    <img
      src={mascotUrl(MASCOT_FILE[variant] ?? MASCOT_FILE.reading)}
      alt={labelled ? MASCOT_ALT[variant] ?? MASCOT_ALT.reading : ''}
      aria-hidden={labelled ? undefined : true}
      draggable={false}
      data-testid={testId}
      className={`gb-mascot-img select-none ${className ?? ''}`}
    />
  );
}

/**
 * 헤더 공룡 실루엣 심볼 (v2.0.1) — public/mascot/dino-mark.png 의 알파를 마스크로 쓰고
 * 색은 currentColor(기본 딥 포레스트 에메랄드 #0B6B50)로 칠한다. 다크에서는 text 색을 바꾸면 된다.
 */
export function DinoSilhouette({ className }: { className?: string }) {
  const url = mascotUrl('dino-mark.png');
  return (
    <span
      aria-hidden="true"
      data-testid="dino-silhouette"
      className={`inline-block shrink-0 bg-current ${className ?? 'h-7 w-7 text-mint'}`}
      style={{
        WebkitMaskImage: `url(${url})`,
        maskImage: `url(${url})`,
        WebkitMaskRepeat: 'no-repeat',
        maskRepeat: 'no-repeat',
        WebkitMaskSize: 'contain',
        maskSize: 'contain',
        WebkitMaskPosition: 'center',
        maskPosition: 'center',
      }}
    />
  );
}

/**
 * 전신 아기 공룡 (기본 포즈) — 얼굴만 있던 원형 avatar.png 를 대신한다.
 * 머리·몸통·꼬리가 그대로 보이는 투명 PNG(public/mascot/mascot-avatar.png)를 <img> 로 그린다.
 */
export function GongbuyongAvatar({ className }: { className?: string }) {
  return (
    <img
      src={mascotUrl('mascot-avatar.png')}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`gb-mascot-img select-none ${className ?? ''}`}
    />
  );
}
