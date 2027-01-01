import { useEffect, useMemo, useRef, useState } from 'react';
import { copyTextToClipboard } from '../lib/clipboard';
import { formatWon } from '../lib/format';
import {
  PC_REMITTANCE_QR_GUIDE,
  buildAccountAmountCopyText,
  buildQrMatrix,
  buildQrSvgGeometry,
  buildTransferDeepLink,
  type TransferAccountInfo,
} from '../lib/remittance';

interface PcRemittanceModalProps {
  open: boolean;
  amount: number;
  bank: string;
  accountNumber: string;
  holder: string;
  tossDeepLinkBase: string;
  onClose: () => void;
  /** `송금 완료 처리` — 카드의 기존 송금 완료 확인 단계로 이어 준다 */
  onComplete: () => void;
}

/**
 * v2.0.25 — PC·노트북에서 `토스로 보내기` 를 누르면 뜨는 송금 모달.
 * · 실제 스캔 가능한 QR(딥링크 = 모바일 `토스로 보내기` 와 같은 링크) — qrcode 행렬을 SVG 로 그린다
 * · 안내 1줄: `휴대폰 카메라로 찍으면 송금 화면이 열려요`
 * · `계좌·금액 복사` · `송금 링크 복사` 원클릭 + 토스트, `송금 완료 처리` 는 기존 송금 완료 액션에 연결
 */
export function PcRemittanceModal({
  open,
  amount,
  bank,
  accountNumber,
  holder,
  tossDeepLinkBase,
  onClose,
  onComplete,
}: PcRemittanceModalProps) {
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const account: TransferAccountInfo = useMemo(
    () => ({ bank, accountNumber, holder, tossDeepLinkBase, amount }),
    [bank, accountNumber, holder, tossDeepLinkBase, amount],
  );
  const deepLink = useMemo(() => buildTransferDeepLink(account), [account]);
  const qr = useMemo(() => {
    if (!open) return null;
    return buildQrSvgGeometry(buildQrMatrix(deepLink));
  }, [open, deepLink]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) setToast(null);
  }, [open]);

  if (!open || !qr) return null;

  const flash = (message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2200);
  };

  const handleCopyAccountAmount = async () => {
    const ok = await copyTextToClipboard(buildAccountAmountCopyText(account));
    flash(ok ? '계좌·금액을 복사했어요' : '복사하지 못했어요.');
  };

  const handleCopyLink = async () => {
    const ok = await copyTextToClipboard(deepLink);
    flash(ok ? '송금 링크를 복사했어요' : '복사하지 못했어요.');
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="PC 송금 QR"
      data-testid="pc-remittance-modal"
    >
      <div className="w-full max-w-sm rounded-[28px] border border-line bg-white p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[13px] font-bold text-mint-dark">PC · 노트북 송금</p>
            <h2 className="hero-title mt-1 text-[26px]">토스로 보내기</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            data-testid="remit-close"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-white text-[16px] font-bold text-muted transition hover:text-ink active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
          >
            ✕
          </button>
        </div>

        <div className="mt-3 rounded-2xl bg-slate-50 px-4 py-3">
          <div className="text-[12px] font-semibold text-muted">보낼 금액</div>
          <div
            className="num mt-0.5 text-[32px] font-extrabold leading-none tracking-[-0.03em] text-ink"
            data-testid="remit-amount"
          >
            {formatWon(amount)}
          </div>
          <div className="mt-2 truncate text-[14px] font-semibold text-subink">
            {bank} <span className="num">{accountNumber}</span> · {holder}
          </div>
        </div>

        <div className="mt-4 flex flex-col items-center">
          <div
            className="rounded-[20px] border border-line bg-white p-3 shadow-card"
            data-testid="remit-qr-box"
            data-qr-payload={deepLink}
          >
            <svg
              viewBox={qr.viewBox}
              width="220"
              height="220"
              role="img"
              aria-label="송금 링크 QR 코드"
              data-testid="remit-qr"
              data-qr-size={qr.total}
              shapeRendering="crispEdges"
              className="block h-[220px] w-[220px]"
            >
              <rect x="0" y="0" width={qr.total} height={qr.total} fill="#FFFFFF" />
              <path d={qr.path} fill="#0D1110" />
            </svg>
          </div>
          <p
            className="mt-3 text-center text-[14px] font-bold leading-snug text-ink"
            data-testid="remit-qr-guide"
          >
            {PC_REMITTANCE_QR_GUIDE}
          </p>
        </div>

        {toast && (
          <p
            role="status"
            data-testid="remit-toast"
            className="mt-3 rounded-2xl bg-okay-soft px-4 py-2.5 text-center text-[14px] font-semibold text-okay-dark"
          >
            {toast}
          </p>
        )}

        <div className="mt-4 grid gap-2.5">
          <button
            type="button"
            className="btn-primary btn-lg"
            onClick={() => void handleCopyAccountAmount()}
            data-testid="remit-copy-account-amount"
          >
            계좌·금액 복사
          </button>
          <button
            type="button"
            className="btn-ghost !min-h-[52px]"
            onClick={() => void handleCopyLink()}
            data-testid="remit-copy-link"
          >
            송금 링크 복사
          </button>
          <button
            type="button"
            className="btn-blue !min-h-[52px]"
            onClick={onComplete}
            data-testid="remit-complete"
          >
            송금 완료 처리
          </button>
        </div>
      </div>
    </div>
  );
}
