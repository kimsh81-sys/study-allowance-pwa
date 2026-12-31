import { STUDY_GUIDE_COPY } from '../lib/studyGuide';

/**
 * v2.0.13 추천 자세 예시 — 책상 위 약 50cm 거리에서 폰 카메라가 보는 실사 사진 4장 (2×2).
 *
 * v2.0.8 의 SVG 막대 그림(#0B6B50 선 · #F7F6F2 바탕 · 45°~90° 부채꼴)을 걷어내고,
 * 사용자 지시대로 "예시 사진" 4장을 2×2 그리드로 나란히 보여 준다.
 *   · 정면 · 눈높이        — public/guide/study-pov-front-50cm.jpg
 *   · 측면 45° · 눈높이    — public/guide/study-pov-side45-50cm.jpg
 *   · 정면 · 낮은 거치대    — public/guide/study-pov-low-front-50cm.jpg
 *   · 측면 45° · 낮은 거치대 — public/guide/study-pov-low-side45-50cm.jpg
 * (90° 측면은 인식이 어렵다는 피드백으로 정면 + 45° 두 각도로 대체했다.)
 *
 * · 모든 카드를 aspect-square + object-cover object-top 으로 통일해 사진 비율이 달라도
 *   얼굴과 눈이 잘리지 않는다.
 * · 경로는 import.meta.env.BASE_URL 규칙을 따른다 (GH Pages /study-allowance-pwa/ + CF / 모두 로드).
 * · 카드 아래 모서리에 어두운 반투명 라벨 뱃지만 얹어 라이트/다크 모두 선명하고, 사진을 가리지 않는다.
 * · data-testid 계약: study-posture-diagram, study-posture-photo-{front|side45|low-front|low-side45},
 *   study-posture-label-{...}, study-posture-img-{...}
 */
export const STUDY_POSTURE_PHOTOS = [
  {
    key: 'front',
    file: 'guide/study-pov-front-50cm.jpg',
    label: STUDY_GUIDE_COPY.postureFrontLabel,
    alt: '폰 카메라로 약 50cm 거리, 눈높이에서 정면으로 본 공부 모습 — 책과 노트, 공부하는 얼굴이 함께 보여요',
  },
  {
    key: 'side45',
    file: 'guide/study-pov-side45-50cm.jpg',
    label: STUDY_GUIDE_COPY.postureSideLabel,
    alt: '폰 카메라로 약 50cm 거리, 눈높이에서 측면 45도로 본 공부 모습 — 책과 노트, 공부하는 자세가 함께 보여요',
  },
  {
    key: 'low-front',
    file: 'guide/study-pov-low-front-50cm.jpg',
    label: STUDY_GUIDE_COPY.postureLowFrontLabel,
    alt: '폰 카메라로 약 50cm 거리, 낮은 거치대에서 정면으로 본 공부 모습 — 책과 노트, 공부하는 얼굴이 함께 보여요',
  },
  {
    key: 'low-side45',
    file: 'guide/study-pov-low-side45-50cm.jpg',
    label: STUDY_GUIDE_COPY.postureLowSideLabel,
    alt: '폰 카메라로 약 50cm 거리, 낮은 거치대에서 측면 45도로 본 공부 모습 — 책과 노트, 공부하는 자세가 함께 보여요',
  },
] as const;

export function StudyPostureDiagram({ className }: { className?: string }) {
  const base = import.meta.env.BASE_URL;
  return (
    <div
      className={`grid grid-cols-2 gap-2 ${className ?? ''}`}
      role="group"
      aria-label="추천 자세 예시: 약 50cm 거리에서 정면 또는 측면 45도, 눈높이나 낮은 거치대로 폰을 놓아요"
      data-testid="study-posture-diagram"
    >
      {STUDY_POSTURE_PHOTOS.map((photo) => (
        <figure
          key={photo.key}
          className="relative m-0 aspect-square overflow-hidden rounded-2xl bg-slate-100 ring-1 ring-black/5 dark:bg-[#121A17] dark:ring-white/10"
          data-testid={`study-posture-photo-${photo.key}`}
        >
          <img
            src={`${base}${photo.file}`}
            alt={photo.alt}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover object-top"
            data-testid={`study-posture-img-${photo.key}`}
          />
          <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center p-1.5">
            <span
              className="rounded-full bg-slate-950/70 px-2.5 py-1 text-[11px] font-bold leading-none tracking-[-0.01em] text-white backdrop-blur-[2px]"
              data-testid={`study-posture-label-${photo.key}`}
            >
              {photo.label}
            </span>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
