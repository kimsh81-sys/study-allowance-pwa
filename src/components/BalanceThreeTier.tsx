import { formatWon } from '../lib/format';
import type { BalanceThreeTiers } from '../types/v18';

interface BalanceThreeTierProps extends Omit<BalanceThreeTiers, 'paidOut'> {
  variant?: 'compact' | 'full';
  paidOut?: number;
}

/** 포인트 잔액 — 확정(송금 가능) / 확인 대기(부모 확인 전) */
export function BalanceThreeTier({
  confirmed,
  pending,
  paidOut,
  variant = 'full',
}: BalanceThreeTierProps) {
  if (variant === 'compact') {
    return (
      <div className="grid grid-cols-2 gap-2" data-testid="balance-three-tier">
        <div className="rounded-xl border border-okay/20 bg-okay-soft/70 px-3 py-2.5">
          <div className="text-[11px] font-semibold text-subink">확정</div>
          <div className="num mt-0.5 text-lg font-extrabold tracking-tight text-okay-dark">
            {formatWon(confirmed)}
          </div>
        </div>
        <div className="rounded-xl border border-info/20 bg-info-soft/70 px-3 py-2.5">
          <div className="text-[11px] font-semibold text-subink">확인 대기</div>
          <div className="num mt-0.5 text-lg font-extrabold tracking-tight text-blue-800">
            {formatWon(pending)}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2" data-testid="balance-three-tier">
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        <div className="rounded-2xl border border-okay/20 bg-okay-soft/70 px-4 py-4">
          <div className="text-xs font-bold text-subink">확정</div>
          <div className="num mt-1 text-2xl font-extrabold tracking-tight text-okay-dark sm:text-3xl">
            {formatWon(confirmed)}
          </div>
        </div>
        <div className="rounded-2xl border border-info/20 bg-info-soft/70 px-4 py-4">
          <div className="text-xs font-bold text-subink">확인 대기</div>
          <div className="num mt-1 text-2xl font-extrabold tracking-tight text-blue-800 sm:text-3xl">
            {formatWon(pending)}
          </div>
        </div>
      </div>
      {paidOut !== undefined && paidOut > 0 && (
        <p className="num text-right text-[11px] text-muted">지금까지 받은 용돈 {formatWon(paidOut)}</p>
      )}
    </div>
  );
}
