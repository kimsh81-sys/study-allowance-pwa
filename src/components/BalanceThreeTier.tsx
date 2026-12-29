import { formatWon } from '../lib/format';
import type { BalanceThreeTiers } from '../types/v18';

interface BalanceThreeTierProps extends Omit<BalanceThreeTiers, 'paidOut'> {
  variant?: 'compact' | 'full';
  paidOut?: number;
}

/**
 * 포인트 잔액 3단계:
 *  - 확정 잔액(confirmed): 송금 가능한 금액
 *  - 확인 대기(pending): 신뢰도 '확인 필요' 세션 — 부모 확인 전
 *  - 이의신청 보류(onHold): 이의신청 중이라 확정 차감이 보류된 금액
 */
export function BalanceThreeTier({
  confirmed,
  pending,
  onHold,
  paidOut,
  variant = 'full',
}: BalanceThreeTierProps) {
  const tiers = [
    {
      key: 'confirmed',
      label: '확정 잔액',
      caption: '송금 가능',
      amount: confirmed,
      box: 'bg-okay-soft/70 border-okay/20',
      text: 'text-okay-dark',
    },
    {
      key: 'pending',
      label: '확인 대기',
      caption: '부모 확인 전',
      amount: pending,
      box: 'bg-info-soft/70 border-info/20',
      text: 'text-blue-800',
    },
    {
      key: 'onHold',
      label: '이의신청 보류',
      caption: '차감 보류 중',
      amount: onHold,
      box: 'bg-warn-soft/80 border-warn/25',
      text: 'text-warn-dark',
    },
  ];

  if (variant === 'compact') {
    return (
      <div className="grid grid-cols-3 gap-2" data-testid="balance-three-tier">
        {tiers.map((t) => (
          <div key={t.key} className={`rounded-xl border px-2.5 py-2 ${t.box}`}>
            <div className="text-[11px] font-semibold text-subink">{t.label}</div>
            <div className={`num mt-0.5 text-[15px] font-extrabold tracking-tight ${t.text}`}>
              {formatWon(t.amount)}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-2" data-testid="balance-three-tier">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {tiers.map((t) => (
          <div key={t.key} className={`rounded-2xl border px-4 py-3.5 ${t.box}`}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-bold text-subink">{t.label}</span>
              <span className="text-[11px] font-medium text-muted">{t.caption}</span>
            </div>
            <div className={`num mt-1 text-2xl font-extrabold tracking-tight ${t.text}`}>
              {formatWon(t.amount)}
            </div>
          </div>
        ))}
      </div>
      {paidOut !== undefined && (
        <p className="num text-right text-[11px] text-muted">지금까지 송금 완료된 금액 {formatWon(paidOut)}</p>
      )}
    </div>
  );
}
