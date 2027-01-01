import { Link } from 'react-router-dom';
import { getActiveChildMember, useAppState } from '../data/mockStore';
import { QUOTE_THEME_LABELS, formatQuoteAttribution, listLikedQuotes, unlikeQuote, useQuotePrefs, type QuoteTheme } from '../lib/quotes';
import type { Role } from '../types/v18';

export const LIKED_QUOTES_EMPTY_MESSAGE = '아직 찜한 글귀가 없어요. 마음에 드는 한 줄에 ❤️를 눌러 보세요';

/**
 * 마이 → ❤️ 좋아요한 글귀 모아보기 (자녀 /child/quotes · 부모 /parent/quotes)
 * 글귀 옆 ❤️ 로 누른 한 줄들을 최근 순 카드로 보여 주고, 카드의 하트를 다시 누르면 해제된다.
 * 텍스트·저자·출처 스냅샷을 함께 저장하므로 quotes.json 에서 그 글이 빠지거나 비활성화돼도 목록에 그대로 남는다.
 * v2.0.23 — 카드마다 '— 저자, 〈책 제목〉' 출처 표시 (예전 좋아요에 저자가 없으면 주제 라벨로 대체).
 */
export function LikedQuotesPage({ role }: { role: Role }) {
  const state = useAppState();
  const prefs = useQuotePrefs();
  const ownerId =
    role === 'child'
      ? getActiveChildMember(state).id
      : state.members.find((m) => m.role === 'parent')?.id ?? 'parent';
  const liked = listLikedQuotes(prefs, ownerId, role);
  const backTo = role === 'child' ? '/child/my' : '/parent/my';

  return (
    <div className="space-y-5" data-testid="liked-quotes-page">
      <section className="px-1">
        <Link to={backTo} className="text-[13px] font-bold text-mint-dark">
          ‹ 마이
        </Link>
        <h1 className="hero-title mt-1.5 text-[28px]">좋아요한 글귀</h1>
        <p className="mt-1 text-[13px] font-medium text-muted" data-testid="liked-quotes-count">
          {liked.length}개
        </p>
      </section>

      {liked.length === 0 ? (
        <section
          className="card card-pad py-10 text-center text-[14px] font-medium leading-relaxed text-muted"
          data-testid="liked-quotes-empty"
        >
          {LIKED_QUOTES_EMPTY_MESSAGE}
        </section>
      ) : (
        <ul className="space-y-3">
          {liked.map((item) => {
            const attribution = formatQuoteAttribution(item.author, item.source);
            return (
            <li
              key={item.quoteId}
              className="card flex items-start gap-3 px-4 py-4"
              data-testid="liked-quote-card"
              data-quote-id={item.quoteId}
            >
              <div className="min-w-0 flex-1">
                <p className="text-[16px] font-bold leading-snug text-ink" data-testid="liked-quote-text">
                  {item.text}
                </p>
                {attribution ? (
                  <p className="mt-1.5 text-[12px] font-semibold text-muted" data-testid="liked-quote-author">
                    {attribution}
                  </p>
                ) : (
                  item.theme && QUOTE_THEME_LABELS[item.theme as QuoteTheme] && (
                    <p className="mt-1.5 text-[12px] font-semibold text-muted">
                      {QUOTE_THEME_LABELS[item.theme as QuoteTheme]}
                    </p>
                  )
                )}
              </div>
              <button
                type="button"
                aria-label="좋아요 해제"
                aria-pressed="true"
                onClick={() => unlikeQuote(item.quoteId, ownerId)}
                data-testid="liked-quote-remove"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M12 20.5s-7.5-4.6-7.5-10a4.2 4.2 0 0 1 7.5-2.5 4.2 4.2 0 0 1 7.5 2.5c0 5.4-7.5 10-7.5 10z"
                    fill="#E11D48"
                    stroke="#E11D48"
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
