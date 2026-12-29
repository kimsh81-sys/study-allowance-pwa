import type { ConfidenceLevel } from '../types/v18';

interface ConfidenceBadgeProps {
  level: ConfidenceLevel;
  reason?: string;
  size?: 'sm' | 'md';
}

/**
 * 세션 신뢰도 배지 — AI·센서는 심판관이 아니라 양호(good) / 확인 필요(needs_review)만 표시한다.
 * 확인 필요 세션은 자녀가 1줄 이의신청을 할 수 있고, 부모 확인 전까지 포인트는 '확인 대기'로 적립된다.
 */
export function ConfidenceBadge({ level, reason, size = 'md' }: ConfidenceBadgeProps) {
  const good = level === 'good';
  const cls =
    size === 'sm'
      ? 'chip px-2 py-0.5 text-[11px]'
      : 'chip px-2.5 py-1 text-xs';
  const tone = good ? 'bg-okay-soft text-okay-dark' : 'bg-warn-soft text-warn-dark';
  return (
    <span className={`${cls} ${tone}`} title={reason}>
      <span aria-hidden="true" className="text-[9px] leading-none">
        {good ? '●' : '▲'}
      </span>
      <span>{good ? '신뢰도 양호' : '확인 필요'}</span>
    </span>
  );
}
