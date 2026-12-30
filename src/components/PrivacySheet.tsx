import { useEffect } from 'react';
import { PRIVACY_COPY } from '../lib/privacyCopy';

/**
 * 개인정보 보호 상세 시트 — 화면에는 한 줄 요약만 두고,
 * PR #4 의 모든 고지 문구는 이 시트 안에 빠짐없이 담는다.
 */
export function PrivacySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const sections: { title: string; lines: string[] }[] = [
    {
      title: '한눈에 보기',
      lines: [
        PRIVACY_COPY.childSeeLine,
        PRIVACY_COPY.childNoSaveLine,
        PRIVACY_COPY.childWhoSeesLine,
        PRIVACY_COPY.childWhenDeleteLine,
      ],
    },
    { title: '기기 안에서만 판정', lines: [PRIVACY_COPY.onDeviceProcessing] },
    { title: '마이크는 켜지 않아요', lines: [PRIVACY_COPY.micNotRequested] },
    {
      title: '스냅샷 (선택 동의)',
      lines: [PRIVACY_COPY.snapshotConsentNote, PRIVACY_COPY.snapshotRetentionLine],
    },
    {
      title: '남는 기록',
      lines: [PRIVACY_COPY.aggregateLogNotice],
    },
    {
      title: '확인 대기 안내',
      lines: [PRIVACY_COPY.parentPendingNote, PRIVACY_COPY.consentSplitNote],
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-sheet-title"
      data-testid="privacy-sheet"
    >
      <button type="button" aria-label="닫기" className="absolute inset-0 bg-ink/50" onClick={onClose} />
      <div className="relative flex max-h-[88dvh] w-full max-w-md flex-col rounded-t-[28px] border border-line bg-white shadow-card sm:rounded-[28px]">
        <div className="flex items-start justify-between gap-3 px-6 pb-2 pt-6">
          <div>
            <h2 id="privacy-sheet-title" className="text-[22px] font-extrabold tracking-[-0.02em] text-ink">
              {PRIVACY_COPY.privacySheetTitle}
            </h2>
            <p className="mt-1 text-[14px] font-medium text-muted">{PRIVACY_COPY.privacySheetIntro}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted hover:bg-slate-50 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto px-6 py-3">
          {sections.map((sec) => (
            <section key={sec.title}>
              <h3 className="text-[15px] font-bold text-ink">{sec.title}</h3>
              {sec.lines.map((line) => (
                <p key={line} className="mt-1.5 text-[14px] font-medium leading-relaxed text-subink">
                  {line}
                </p>
              ))}
            </section>
          ))}
        </div>

        <div className="px-6 pb-8 pt-3">
          <button type="button" className="btn-primary btn-lg" onClick={onClose} data-testid="privacy-sheet-close">
            확인
          </button>
        </div>
      </div>
    </div>
  );
}
