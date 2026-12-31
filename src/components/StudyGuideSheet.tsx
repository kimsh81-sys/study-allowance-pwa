import { useEffect } from 'react';
import { STUDY_GUIDE_COPY } from '../lib/studyGuide';
import { StudyPostureDiagram } from './StudyPostureDiagram';

/**
 * 카메라 촬영 안내 시트 — 촬영 구도(책·노트)만 짧게 담는다.
 * 라이트 화면과 옵시디언 다크 타이머 양쪽에서 같은 내용을 쓴다.
 */
export function StudyGuideSheet({
  open,
  onClose,
  tone = 'light',
}: {
  open: boolean;
  onClose: () => void;
  tone?: 'light' | 'dark';
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const dark = tone === 'dark';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="study-guide-title"
      data-testid="study-guide-sheet"
    >
      <button type="button" aria-label="닫기" className="absolute inset-0 bg-ink/50" onClick={onClose} />
      <div
        className={`relative flex max-h-[88dvh] w-full max-w-md flex-col rounded-t-[28px] border shadow-card sm:rounded-[28px] ${
          dark ? 'border-[#24332D] bg-[#121A17] text-[#F2F5F3]' : 'border-line bg-white'
        }`}
      >
        <div className="flex items-start justify-between gap-3 px-6 pb-2 pt-6">
          <div className="min-w-0">
            <h2
              id="study-guide-title"
              className={`text-[22px] font-extrabold tracking-[-0.02em] ${dark ? 'text-[#F2F5F3]' : 'text-ink'}`}
            >
              {STUDY_GUIDE_COPY.title}
            </h2>
            <p className={`mt-1 text-[14px] font-medium ${dark ? 'text-[#93A69D]' : 'text-muted'}`}>
              {STUDY_GUIDE_COPY.sheetIntro}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 ${
              dark
                ? 'text-[#93A69D] hover:bg-[#1B2823] hover:text-[#F2F5F3] focus-visible:ring-[#34D399]'
                : 'text-muted hover:bg-slate-50 hover:text-ink focus-visible:ring-mint/50'
            }`}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto px-6 py-3">
          {/* v2.0.8 추천 자세 — 약 50cm 거리 · 측면 45°~90° 예시 그림 */}
          <section className="space-y-2.5" data-testid="study-guide-posture">
            <h3 className={`text-[13px] font-bold ${dark ? 'text-[#34D399]' : 'text-mint-dark'}`}>
              {STUDY_GUIDE_COPY.postureTitle}
            </h3>
            <StudyPostureDiagram className="h-auto w-full rounded-[18px]" />
            <p
              className={`text-[17px] font-extrabold leading-snug tracking-[-0.01em] ${
                dark ? 'text-[#F2F5F3]' : 'text-ink'
              }`}
              data-testid="study-guide-posture-angle"
            >
              {STUDY_GUIDE_COPY.postureAngle}
            </p>
            <p
              className={`text-[13px] font-medium leading-relaxed ${dark ? 'text-[#93A69D]' : 'text-subink'}`}
              data-testid="study-guide-posture-line"
            >
              {STUDY_GUIDE_COPY.postureLine}
            </p>
          </section>

          <section
            className={`rounded-2xl px-4 py-4 ${dark ? 'bg-[#0F241D]' : 'bg-mint-soft'}`}
            data-testid="study-guide-framing"
          >
            <h3 className={`text-[13px] font-bold ${dark ? 'text-[#34D399]' : 'text-mint-dark'}`}>
              {STUDY_GUIDE_COPY.framingTitle}
            </h3>
            <p
              className={`mt-1.5 text-[16px] font-bold leading-relaxed ${dark ? 'text-[#F2F5F3]' : 'text-ink'}`}
              data-testid="study-guide-framing-line"
            >
              {STUDY_GUIDE_COPY.framingLine}
            </p>
            <p className={`mt-1.5 text-[13px] font-medium leading-relaxed ${dark ? 'text-[#93A69D]' : 'text-subink'}`}>
              {STUDY_GUIDE_COPY.framingDetail}
            </p>
          </section>
        </div>

        <div className="px-6 pb-8 pt-3">
          <button
            type="button"
            className={dark ? 'flex min-h-[56px] w-full items-center justify-center rounded-2xl bg-[#0E7C5F] px-6 text-[16px] font-bold text-white' : 'btn-primary btn-lg'}
            onClick={onClose}
            data-testid="study-guide-close"
          >
            {STUDY_GUIDE_COPY.close}
          </button>
        </div>
      </div>
    </div>
  );
}
