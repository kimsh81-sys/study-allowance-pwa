import { useAppState } from '../data/mockStore';
import {
  canShowChildContextualAd,
  getContextAdForPlacement,
  isChildAdPlacement,
} from '../lib/ads';

export type AdPlacement = 'parent-footer' | 'parent-rules' | 'child-home' | 'child-records' | 'child-wallet';

/**
 * 광고 슬롯.
 * - 부모 화면(/parent/*): 비개인맞춤 플레이스홀더
 * - 자녀 화면(/child 홈·기록·용돈): 학습 관련 문맥 광고(추적 없음) 1개.
 *   공부 타이머가 진행 중이거나 일시정지 중이면 렌더링하지 않는다.
 *   /child/study(공부 탭)에는 이 컴포넌트를 사용하지 않는다.
 */
export function AdSlot({ placement }: { placement: AdPlacement }) {
  const state = useAppState();

  if (isChildAdPlacement(placement)) {
    if (!canShowChildContextualAd(state.timer !== null)) return null;
    const ad = getContextAdForPlacement(placement);
    return (
      <aside
        aria-label="문맥 광고 (개인 추적 없음)"
        data-ad-slot={placement}
        data-ad-type="contextual"
        data-ad-tracking="none"
        className="rounded-[24px] border border-line bg-slate-50 px-5 py-4"
      >
        <div className="flex items-center gap-1.5 text-[12px] font-bold text-muted">
          <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] tracking-wider text-subink">AD</span>
          <span>학습 문맥 광고 · 개인 추적 없음</span>
        </div>
        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-[15px] font-bold text-ink">{ad.title}</div>
            <div className="mt-0.5 truncate text-[13px] font-medium text-muted">{ad.subtitle}</div>
          </div>
          <span className="shrink-0 rounded-xl bg-mint-soft px-3 py-2 text-[13px] font-bold text-mint-dark">
            {ad.cta}
          </span>
        </div>
      </aside>
    );
  }

  return (
    <aside
      aria-label="광고 자리 (비개인맞춤)"
      data-ad-slot={placement}
      data-ad-type="parent-non-personalized"
      className="rounded-[24px] border border-dashed border-line bg-slate-50 px-5 py-4 text-center"
    >
      <div className="text-[11px] font-bold uppercase tracking-wider text-muted">AD · 비개인맞춤</div>
      <p className="mt-1 text-[13px] font-medium text-muted">부모 화면 광고 자리</p>
    </aside>
  );
}
