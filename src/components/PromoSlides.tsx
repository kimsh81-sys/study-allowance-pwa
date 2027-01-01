import { useRef, useState } from 'react';
import { GongbuyongMascot } from './GongbuyongMascot';
import { PROMO_SLIDES } from '../lib/family';

interface PromoSlidesProps {
  /** 마지막 장의 `시작하기` 또는 우상단 `건너뛰기`를 누르면 호출 */
  onDone: () => void;
  /** 상단 건너뛰기 문구 (기본 `건너뛰기`) */
  skipLabel?: string;
}

/**
 * 공부하면 용돈줌 v2.0.21 — 초대 링크로 합류하기 직전에 반드시 먼저 보여 주는 홍보·소개 슬라이드 4장.
 * · 좌우 스와이프 · 키보드 화살표 · `다음` 버튼으로 넘기고, 우상단 `건너뛰기`로 바로 합류 화면으로 간다.
 * · 깔끔하고 큼직하게: 큰 마스코트 + 큰 제목 + 한 줄 설명 + 점 인디케이터.
 */
export function PromoSlides({ onDone, skipLabel = '건너뛰기' }: PromoSlidesProps) {
  const [index, setIndex] = useState(0);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const slide = PROMO_SLIDES[index];
  const isLast = index === PROMO_SLIDES.length - 1;

  const goNext = () => {
    if (isLast) {
      onDone();
      return;
    }
    setIndex((i) => Math.min(PROMO_SLIDES.length - 1, i + 1));
  };

  const goPrev = () => setIndex((i) => Math.max(0, i - 1));

  return (
    <div
      className="fixed inset-0 z-[90] flex flex-col bg-canvas"
      role="dialog"
      aria-modal="true"
      aria-label="공부하면 용돈줌 소개"
      data-testid="promo-slides"
    >
      <div
        className="flex items-center justify-between px-5 pt-4"
        style={{ paddingTop: 'max(1rem, env(safe-area-inset-top))' }}
      >
        <span className="chip bg-mint-soft text-mint-dark">
          <GongbuyongMascot variant="avatar" className="h-5 w-5" />
          공부용
        </span>
        <button
          type="button"
          onClick={onDone}
          className="rounded-full px-4 py-2.5 text-[15px] font-bold text-muted hover:bg-slate-50 hover:text-subink focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
          data-testid="promo-skip"
        >
          {skipLabel}
        </button>
      </div>

      <div
        className="flex flex-1 flex-col items-center justify-center px-6 py-6 text-center"
        tabIndex={0}
        role="group"
        aria-roledescription="소개 슬라이드"
        aria-label={`${index + 1} / ${PROMO_SLIDES.length}`}
        data-testid="promo-slide-viewport"
        onTouchStart={(e) => {
          touchStartX.current = e.touches[0]?.clientX ?? null;
          touchStartY.current = e.touches[0]?.clientY ?? null;
        }}
        onTouchEnd={(e) => {
          const startX = touchStartX.current;
          const startY = touchStartY.current;
          touchStartX.current = null;
          touchStartY.current = null;
          if (startX == null) return;
          const dx = (e.changedTouches[0]?.clientX ?? startX) - startX;
          const dy = (e.changedTouches[0]?.clientY ?? startY ?? 0) - (startY ?? 0);
          if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return;
          if (dx < 0) goNext();
          else goPrev();
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') goNext();
          if (e.key === 'ArrowLeft') goPrev();
        }}
      >
        <div key={slide.id} className="flex flex-col items-center" data-testid={`promo-slide-${slide.id}`} data-slide-index={index}>
          <span className="chip bg-warn-soft px-3.5 py-1.5 text-[14px] font-bold text-warn-dark">{slide.step}</span>
          <div className={`mt-6 flex h-52 w-52 items-center justify-center rounded-full sm:h-64 sm:w-64 ${slide.ring}`}>
            <GongbuyongMascot variant={slide.mascot} className="h-44 w-44 sm:h-52 sm:w-52" labelled />
          </div>
          <h1 className="mt-8 whitespace-pre-line text-[32px] font-extrabold leading-[1.2] tracking-[-0.03em] text-ink">
            {slide.title}
          </h1>
          <p className="mt-4 max-w-[19rem] text-[17px] font-semibold leading-relaxed text-subink">{slide.body}</p>
        </div>
      </div>

      <div className="px-6 pb-8" style={{ paddingBottom: 'max(2rem, env(safe-area-inset-bottom))' }}>
        <div className="flex items-center justify-center gap-2" role="tablist" aria-label="소개 슬라이드 위치">
          {PROMO_SLIDES.map((s, i) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={`${i + 1}번째 소개`}
              onClick={() => setIndex(i)}
              className={`h-2.5 rounded-full transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50 ${
                i === index ? 'w-7 bg-mint' : 'w-2.5 bg-slate-300'
              }`}
              data-testid={`promo-dot-${i}`}
            />
          ))}
        </div>
        <p className="num mt-3 text-center text-[13px] font-semibold text-muted">
          {index + 1} / {PROMO_SLIDES.length}
        </p>
        <button type="button" className="btn-primary btn-lg mt-4" onClick={goNext} data-testid="promo-next">
          {isLast ? '시작하기' : '다음'}
        </button>
      </div>
    </div>
  );
}
