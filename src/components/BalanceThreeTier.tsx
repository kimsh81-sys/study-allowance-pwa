import { formatWon } from '../lib/format';
import type { BalanceThreeTiers } from '../types/v18';

interface BalanceThreeTierProps extends Omit<BalanceThreeTiers, 'paidOut'> {
  variant?: 'compact' | 'full';
  paidOut?: number;
}

/** 포인트 잔액 — 확정(송금 가능) / 확인 대기(부모 확인 전) / 지급 완료 */
export function BalanceThreeTier({
  confirmed,
  pending,
  paidOut,
  variant = 'full',
}: BalanceThreeTierProps) {
  if (variant === 'compact') {
    return (
      <div className="grid grid-cols-2 gap-3" data-testid="balance-three-tier">
        <div className="rounded-2xl bg-mint-pale px-4 py-3.5">
          <div className="text-[13px] font-semibold text-mint-dark">확정</div>
          <div className="num mt-1.5 text-[24px] font-extrabold leading-none tracking-[-0.02em] text-ink">
            {formatWon(confirmed)}
          </div>
        </div>
        <div className="rounded-2xl bg-slate-50 px-4 py-3.5">
          <div className="text-[13px] font-semibold text-muted">확인 대기</div>
          <div className="num mt-1.5 text-[24px] font-extrabold leading-none tracking-[-0.02em] text-subink">
            {formatWon(pending)}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="balance-three-tier">
      <div>
        <div className="text-[14px] font-semibold text-muted">확정 용돈</div>
        <div className="num mt-1.5 text-[40px] font-extrabold leading-none tracking-[-0.03em] text-ink">
          {formatWon(confirmed)}
        </div>
      </div>
      <div className={`grid gap-3 ${paidOut !== undefined ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <div className="rounded-2xl bg-slate-50 px-4 py-4">
          <div className="text-[13px] font-semibold text-muted">확인 대기</div>
          <div className="num mt-1.5 text-[20px] font-extrabold leading-none tracking-[-0.02em] text-subink">
            {formatWon(pending)}
          </div>
        </div>
        {paidOut !== undefined && (
          <div className="rounded-2xl bg-slate-50 px-4 py-4">
            <div className="text-[13px] font-semibold text-muted">지급 완료</div>
            <div className="num mt-1.5 text-[20px] font-extrabold leading-none tracking-[-0.02em] text-subink">
              {formatWon(paidOut)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
