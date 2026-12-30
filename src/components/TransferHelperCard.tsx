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

/** 송금 헬퍼 카드 — 직접 송금 후 '송금 완료 체크' */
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
    else setError('복사하지 못했어요.');
  };

  const handleCopyAccount = async () => {
    const ok = await copyText(`${bank} ${accountNumber} ${holder}`);
    if (ok) flashCopied('account');
    else setError('복사하지 못했어요.');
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
      setError(e instanceof Error ? e.message : '처리하지 못했어요.');
    }
  };

  return (
    <div className="rounded-[24px] border border-mint-line bg-mint-pale px-5 py-5 sm:px-6" data-testid="transfer-helper">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[14px] font-bold text-mint-dark">{periodLabel}</div>
          <div className="num mt-1.5 text-[34px] font-extrabold leading-none tracking-[-0.03em] text-ink">
            {formatWon(amount)}
          </div>
          <div className="mt-2 text-[13px] font-medium text-muted">세션 {sessionCount}개 · 직접 송금</div>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3">
        <div className="min-w-0">
          <div className="text-[12px] font-semibold text-muted">받는 분</div>
          <div className="mt-0.5 truncate text-[15px] font-semibold text-ink">
            {bank} <span className="num">{accountNumber}</span>
          </div>
        </div>
        <button
          type="button"
          className="btn-ghost !min-h-[44px] shrink-0 !px-4 !py-2 !text-[14px]"
          onClick={handleCopyAccount}
        >
          {copied === 'account' ? '복사됨 ✓' : '계좌 복사'}
        </button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <button type="button" className="btn-ghost !min-h-[52px]" onClick={handleCopyAmount}>
          {copied === 'amount' ? '복사됨 ✓' : '금액 복사'}
        </button>
        <a
          href={deepLink}
          className="btn-blue !min-h-[52px]"
          onClick={(e) => {
            if (!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
              e.preventDefault();
              setError('토스 송금은 휴대폰에서 열려요.');
            }
          }}
        >
          토스로 보내기
        </a>
      </div>

      {error && <p className="mt-3 text-[14px] font-semibold text-danger">{error}</p>}

      {!confirming && (
        <button
          type="button"
          className="btn-primary btn-lg mt-3"
          onClick={() => {
            setError(null);
            setConfirming(true);
          }}
          data-testid="mark-sent-button"
        >
          송금 완료 체크
        </button>
      )}

      {confirming && (
        <div className="mt-3 rounded-2xl bg-white p-5">
          <p className="text-[17px] font-extrabold tracking-[-0.02em] text-ink">보냈어요?</p>
          <p className="num mt-1 text-[14px] font-medium text-muted">{formatWon(amount)} · 자녀 화면에 표시돼요</p>
          <input
            id="transfer-ref"
            aria-label="송금 메모"
            className="input mt-3"
            placeholder="메모 (선택) 예: 토스"
            value={transferRef}
            maxLength={30}
            onChange={(e) => setTransferRef(e.target.value)}
          />
          <div className="mt-3 grid grid-cols-2 gap-3">
            <button type="button" className="btn-soft !min-h-[48px]" onClick={() => setConfirming(false)}>
              취소
            </button>
            <button type="button" className="btn-primary !min-h-[48px]" onClick={handleConfirm} data-testid="confirm-sent-button">
              네, 보냈어요
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
