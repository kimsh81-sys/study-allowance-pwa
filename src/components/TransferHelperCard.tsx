import { useEffect, useRef, useState } from 'react';
import { formatWon } from '../lib/format';
import type { PayoutMethod } from '../types/v18';

interface TransferHelperCardProps {
  amount: number;
  periodLabel: string;
  sessionCount: number;
  bank: string;
  accountNumber: string;
  holder: string;
  tossDeepLinkBase: string;
  onMarkSent: (payload: { method: PayoutMethod; transferRef: string | null }) => void;
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/**
 * Phase 1 송금 헬퍼 카드 — 부모가 토스/은행으로 직접 보낸 뒤 '송금 완료 체크'를 누른다.
 * 금액·계좌 원클릭 복사, 토스 송금 딥링크(휴대폰), 완료 체크(확인 단계 포함)를 제공한다.
 * 앱은 돈을 보관하거나 송금을 실행하지 않으며, 이용료가 용돈에서 차감되는 일도 없다.
 */
export function TransferHelperCard({
  amount,
  periodLabel,
  sessionCount,
  bank,
  accountNumber,
  holder,
  tossDeepLinkBase,
  onMarkSent,
}: TransferHelperCardProps) {
  const [copied, setCopied] = useState<'amount' | 'account' | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [transferRef, setTransferRef] = useState('');
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const flashCopied = (which: 'amount' | 'account') => {
    setCopied(which);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(null), 1600);
  };

  const handleCopyAmount = async () => {
    const ok = await copyText(String(amount));
    if (ok) flashCopied('amount');
    else setError('복사에 실패했어요. 금액을 길게 눌러 직접 복사해 주세요.');
  };

  const handleCopyAccount = async () => {
    const ok = await copyText(`${bank} ${accountNumber} ${holder}`);
    if (ok) flashCopied('account');
    else setError('복사에 실패했어요. 계좌를 직접 확인해 주세요.');
  };

  const accountDigits = accountNumber.replace(/[^0-9]/g, '');
  const deepLink = `${tossDeepLinkBase}?amount=${amount}&bank=${encodeURIComponent(bank)}&account=${accountDigits}`;

  const handleConfirm = () => {
    try {
      onMarkSent({ method: 'manual_transfer', transferRef: transferRef.trim() || '직접 송금' });
      setConfirming(false);
      setTransferRef('');
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : '송금 완료 처리에 실패했어요.');
    }
  };

  return (
    <div className="rounded-2xl border border-okay/25 bg-okay-soft/30 p-4" data-testid="transfer-helper">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-[11px] font-bold text-okay-dark">송금 대기 · {periodLabel}</div>
          <div className="num mt-0.5 text-2xl font-extrabold tracking-tight text-ink">
            {formatWon(amount)}
          </div>
          <div className="text-xs text-muted">세션 {sessionCount}개 묶음 · 수수료 차감 없음</div>
        </div>
        <span className="chip bg-okay-soft text-okay-dark">직접 송금 → 완료 체크</span>
      </div>

      <div className="mt-3 rounded-xl bg-white/90 border border-line px-3 py-2.5">
        <div className="text-[11px] font-semibold text-muted">받는 분</div>
        <div className="mt-0.5 flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold text-ink">
            {bank} <span className="num font-bold">{accountNumber}</span>
            <span className="ml-1 text-xs font-normal text-muted">({holder})</span>
          </div>
          <button type="button" className="btn-ghost !px-2.5 !py-1.5 !text-xs" onClick={handleCopyAccount}>
            {copied === 'account' ? '복사됨 ✓' : '계좌 복사'}
          </button>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <button type="button" className="btn-ghost !text-xs" onClick={handleCopyAmount}>
          {copied === 'amount' ? `금액 복사됨 ✓ (${amount.toLocaleString('ko-KR')}원)` : '금액 복사'}
        </button>
        <a
          href={deepLink}
          className="btn-blue !text-xs"
          onClick={(e) => {
            // 데스크톱에서는 토스 앱이 없으므로 안내만 남긴다
            if (!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
              e.preventDefault();
              setError('토스 딥링크는 휴대폰에서 열려요. PC에서는 금액·계좌를 복사해 직접 보내 주세요.');
            }
          }}
        >
          토스로 보내기 (휴대폰)
        </a>
        <button
          type="button"
          className="btn-primary !text-xs"
          onClick={() => {
            setError(null);
            setConfirming(true);
          }}
          data-testid="mark-sent-button"
        >
          송금 완료 체크
        </button>
      </div>

      <p className="mt-2 text-[11px] leading-relaxed text-muted">
        앱은 송금을 실행하지 않아요. 부모님이 직접 보낸 뒤 완료만 체크하면 자녀 화면에 “부모님이 보냈어요”로
        표시돼요. 향후 별도 ‘정산·기록 서비스 이용료’가 생겨도 <b>용돈 송금액에서 차감하지 않습니다.</b>
      </p>

      {error && <p className="mt-2 text-xs font-medium text-danger">{error}</p>}

      {confirming && (
        <div className="mt-3 rounded-xl border border-line bg-white p-3">
          <p className="text-sm font-semibold text-ink">정말 보냈어요?</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            송금은 되돌릴 수 없어요. 완료 체크하면 확정 잔액 {formatWon(amount)}이 ‘송금 완료’로 넘어가고 자녀
            화면에 표시돼요.
          </p>
          <label className="label mt-2" htmlFor="transfer-ref">
            송금 메모 (선택)
          </label>
          <input
            id="transfer-ref"
            className="input"
            placeholder="예: 토스 송금"
            value={transferRef}
            maxLength={30}
            onChange={(e) => setTransferRef(e.target.value)}
          />
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" className="btn-soft !text-xs" onClick={() => setConfirming(false)}>
              취소
            </button>
            <button type="button" className="btn-primary !text-xs" onClick={handleConfirm} data-testid="confirm-sent-button">
              네, 보냈어요
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
