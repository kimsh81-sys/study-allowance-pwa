import { useEffect, useRef, useState } from 'react';
import {
  advanceQuote,
  ensureQuotesLoaded,
  formatQuoteAttribution,
  isQuoteLiked,
  toggleQuoteLike,
  useQuotePrefs,
  useQuotesState,
  type QuoteAudience,
  type QuoteItem,
} from '../lib/quotes';

interface QuoteBannerProps {
  audience: QuoteAudience;
  /** 좋아요 분리 키 — 자녀는 childId, 부모는 부모 memberId */
  ownerId: string;
  /** 이 값이 바뀌면 다음 글귀로 로테이션 (진입·전환·세션 종료 등) */
  rotateKey?: string | number;
  testId?: string;
  className?: string;
}

/**
 * v2.0.23 — 진짜 명언·책 발췌 한 줄 글귀 배너.
 * 공부 시작 전 / 끝난 뒤 / 홈 카드(자녀), 승인·정산 화면(부모)에 작게 보여 준다.
 * · 진입·전환마다 다음 글로 로테이션 (public/quotes.json 을 런타임에 읽는다)
 * · 문장 아래 '— 저자, 〈책 제목〉' 출처 표기 (source 없으면 저자만)
 * · ❤️ 좋아요 토글(aria-label="좋아요", 빨간 채운 하트 ↔ 빈 하트) · 로컬 저장(author·source 스냅샷 포함)
 * · › 다음 글귀 버튼은 작고 조용하게
 */
export function QuoteBanner({ audience, ownerId, rotateKey, testId, className = '' }: QuoteBannerProps) {
  const quotesState = useQuotesState();
  const prefs = useQuotePrefs();
  const [quote, setQuote] = useState<QuoteItem | null>(null);
  const rotatedToken = useRef<string>('');

  useEffect(() => {
    void ensureQuotesLoaded();
  }, []);

  // 진입·전환(rotateKey) · 글귀 파일 로드 시 다음 글로 한 번만 넘긴다
  useEffect(() => {
    if (!quotesState.loaded) return;
    const token = `${audience}|${rotateKey ?? ''}|${quotesState.quotesVersion}`;
    if (rotatedToken.current === token) return;
    rotatedToken.current = token;
    const picked = advanceQuote(audience, quotesState.quotes);
    if (picked) setQuote(picked);
  }, [quotesState.loaded, quotesState.quotesVersion, quotesState.quotes, audience, rotateKey]);

  if (!quote) return null;

  const liked = isQuoteLiked(prefs, quote.id, ownerId);
  const attribution = formatQuoteAttribution(quote.author, quote.source);

  const handleLike = () => {
    toggleQuoteLike(quote, ownerId);
  };

  const handleNext = () => {
    const picked = advanceQuote(audience, quotesState.quotes);
    if (picked) setQuote(picked);
  };

  return (
    <aside
      data-testid={testId ?? `quote-banner-${audience}`}
      data-quote-id={quote.id}
      data-quote-theme={quote.theme}
      data-quote-author={quote.author}
      data-quote-source={quote.source ?? ''}
      className={`flex items-center gap-1 rounded-2xl border border-line bg-white/90 px-3.5 py-2 ${className}`}
    >
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold leading-snug text-ink" data-testid="quote-text">
          {quote.text}
        </p>
        {attribution && (
          <p className="mt-0.5 truncate text-[11px] font-medium leading-snug text-muted" data-testid="quote-author">
            {attribution}
          </p>
        )}
      </div>
      <button
        type="button"
        aria-label="좋아요"
        aria-pressed={liked}
        onClick={handleLike}
        data-testid="quote-like"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" data-testid="quote-heart">
          <path
            d="M12 20.5s-7.5-4.6-7.5-10a4.2 4.2 0 0 1 7.5-2.5 4.2 4.2 0 0 1 7.5 2.5c0 5.4-7.5 10-7.5 10z"
            fill={liked ? '#E11D48' : 'none'}
            stroke={liked ? '#E11D48' : '#8A948F'}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      <button
        type="button"
        aria-label="다음 글귀"
        onClick={handleNext}
        data-testid="quote-next"
        className="flex h-8 w-7 shrink-0 items-center justify-center rounded-full text-[18px] font-bold leading-none text-muted transition active:scale-95 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
      >
        ›
      </button>
    </aside>
  );
}
