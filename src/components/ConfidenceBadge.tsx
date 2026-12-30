import type { ConfidenceLevel } from '../types/v18';

interface ConfidenceBadgeProps {
  level: ConfidenceLevel;
  reason?: string;
  size?: 'sm' | 'md';
}

/** 세션 신뢰도 배지 — 양호 / 확인 필요 */
export function ConfidenceBadge({ level, reason, size = 'md' }: ConfidenceBadgeProps) {
  const good = level === 'good';
  const cls = size === 'sm' ? 'chip px-2.5 py-1 text-[12px]' : 'chip px-3 py-1.5 text-[13px]';
  const tone = good ? 'bg-okay-soft text-okay-dark' : 'bg-warn-soft text-warn-dark';
  return (
    <span className={`${cls} ${tone}`} title={reason}>
      <span aria-hidden="true" className="text-[8px] leading-none">
        {good ? '●' : '▲'}
      </span>
      <span>{good ? '양호' : '확인 필요'}</span>
    </span>
  );
}
