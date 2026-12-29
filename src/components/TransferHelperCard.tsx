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
    <div className="rounded-2xl border border-okay/25 bg-okay-soft/30 p-4" data-testid="transfer-helper">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[11px] font-bold text-okay-dark">{periodLabel}</div>
          <div className="num mt-0.5 text-3xl font-extrabold tracking-tight text-ink">
            {formatWon(amount)}
          </div>
          <div className="text-xs text-muted">세션 {sessionCount}개</div>
        </div>
        <span className="chip bg-okay-soft text-okay-dark">직접 송금</span>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-line bg-white/90 px-3 py-2.5">
        <div className="min-w-0">
          <div className="text-[11px] text-muted">받는 분</div>
          <div className="truncate text-sm font-semibold text-ink">
            {bank} <span className="num">{accountNumber}</span>
          </div>
        </div>
        <button type="button" className="btn-ghost shrink-0 !px-2.5 !py-1.5 !text-xs" onClick={handleCopyAccount}>
          {copied === 'account' ? '복사됨 ✓' : '계좌 복사'}
        </button>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <button type="button" className="btn-ghost !text-xs" onClick={handleCopyAmount}>
          {copied === 'amount' ? '복사됨 ✓' : '금액 복사'}
        </button>
        <a
          href={deepLink}
          className="btn-blue !text-xs"
          onClick={(e) => {
            if (!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
              e.preventDefault();
              setError('토스 송금은 휴대폰에서 열려요.');
            }
          }}
        >
          토스로 보내기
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

      {error && <p className="mt-2 text-xs font-medium text-danger">{error}</p>}

      {confirming && (
        <div className="mt-3 rounded-xl border border-line bg-white p-3">
          <p className="text-sm font-bold text-ink">보냈어요?</p>
          <p className="num mt-1 text-[11px] text-muted">{formatWon(amount)} · 자녀 화면에 표시돼요</p>
          <input
            id="transfer-ref"
            aria-label="송금 메모"
            className="input mt-2"
            placeholder="메모 (선택) 예: 토스"
            value={transferRef}
            maxLength={30}
            onChange={(e) => setTransferRef(e.target.value)}
          />
          <div className="mt-2 grid grid-cols-2 gap-2">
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
