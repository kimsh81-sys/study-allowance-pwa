/**
 * 광고 슬롯 — 부모 화면(/parent/*) 전용 · 비개인맞춤 플레이스홀더.
 * 자녀 공부 화면(/child/*)에는 광고가 절대 렌더링되지 않는다 (AdSlot 을 import 하지 않음).
 * Phase 1에서는 광고 네트워크를 붙이지 않고 자리와 정책 경계만 표시한다.
 */
export function AdSlot({ placement }: { placement: 'parent-footer' | 'parent-rules' }) {
  return (
    <aside
      aria-label="광고 자리 (부모 화면 전용 · 비개인맞춤)"
      data-ad-slot={placement}
      data-ad-scope="parent-only-non-personalized"
      className="rounded-2xl border border-dashed border-line bg-white/70 px-4 py-3 text-center"
    >
      <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
        광고 자리 · 부모 화면 전용 · 비개인맞춤
      </div>
      <p className="mt-1 text-xs text-muted">
        자녀 공부 화면에는 광고가 0개예요. 여기에는 맞춤형이 아닌 광고만, Phase 1 이후에 붙여요.
      </p>
    </aside>
  );
}
