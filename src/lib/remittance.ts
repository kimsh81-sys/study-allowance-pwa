// 공부하면 용돈줌 v2.0.25 — PC·노트북 송금 헬퍼
//
// · 모바일: 토스/카카오페이 송금 딥링크를 그대로 연다 (TransferHelperCard 의 <a href>).
// · PC·노트북: 딥링크를 실제 스캔 가능한 QR(qrcode)로 그리고 계좌·금액·송금 링크를 원클릭 복사한다.
// · 복사 문자열과 QR payload(딥링크)는 이 파일의 순수 함수가 만든다 — 화면과 단위 테스트가 같은 값을 쓴다.
import * as QRCode from 'qrcode';
import { formatWon } from './format';
import { detectDeviceKind, type DeviceKind } from './focusPose';

export const DEFAULT_TOSS_DEEP_LINK_BASE = 'supertoss://send';
export const PC_REMITTANCE_QR_GUIDE = '휴대폰 카메라로 찍으면 송금 화면이 열려요';
export const QR_ERROR_CORRECTION_LEVEL = 'M' as const;
/** QR 규격의 여백(quiet zone) — 4 모듈 */
export const QR_QUIET_ZONE = 4;

export interface TransferAccountInfo {
  bank: string;
  accountNumber: string;
  holder: string;
  tossDeepLinkBase?: string;
  amount: number;
}

function digitsOnly(value: string): string {
  return (value ?? '').replace(/[^0-9]/g, '');
}

/** 모바일 딥링크 = PC QR payload. 등록된 송금 URL 이 비어 있으면 supertoss:// 로 안내한다 */
export function buildTransferDeepLink(info: TransferAccountInfo): string {
  const base = (info.tossDeepLinkBase ?? '').trim() || DEFAULT_TOSS_DEEP_LINK_BASE;
  const amount = Math.max(0, Math.round(Number.isFinite(info.amount) ? info.amount : 0));
  return `${base}?amount=${amount}&bank=${encodeURIComponent(info.bank)}&account=${digitsOnly(info.accountNumber)}`;
}

/** 기존 `계좌 복사` — 은행 계좌번호 예금주 */
export function buildAccountCopyText(info: Pick<TransferAccountInfo, 'bank' | 'accountNumber' | 'holder'>): string {
  return `${info.bank} ${info.accountNumber} ${info.holder}`.trim();
}

/** 기존 `금액 복사` — 숫자만 (은행 앱 금액 칸에 붙여넣기용) */
export function buildAmountCopyText(info: Pick<TransferAccountInfo, 'amount'>): string {
  return String(Math.max(0, Math.round(Number.isFinite(info.amount) ? info.amount : 0)));
}

/** PC 모달 `계좌·금액 복사` — 은행/계좌번호·예금주 + 금액 한 번에 */
export function buildAccountAmountCopyText(
  info: Pick<TransferAccountInfo, 'bank' | 'accountNumber' | 'holder' | 'amount'>,
): string {
  return `${buildAccountCopyText(info)} ${formatWon(info.amount)}`;
}

export function resolveRemittanceDeviceKind(userAgent: string | null | undefined, maxTouchPoints = 0): DeviceKind {
  return detectDeviceKind(userAgent ?? '', Number.isFinite(maxTouchPoints) ? maxTouchPoints : 0);
}

export function isMobileRemittanceClient(): boolean {
  if (typeof navigator === 'undefined') return false;
  return resolveRemittanceDeviceKind(navigator.userAgent, navigator.maxTouchPoints ?? 0) === 'mobile';
}

// ---------------------------------------------------------------------------
// 실제 QR — qrcode 라이브러리의 QR 행렬을 그대로 SVG path 로 그린다 (가짜 그림 아님)
// ---------------------------------------------------------------------------
export interface QrMatrix {
  /** 한 변의 모듈 수 (버전에 따라 21~177) */
  size: number;
  /** row-major, true = 검은 모듈 */
  modules: boolean[];
}

export function buildQrMatrix(text: string): QrMatrix {
  const qr = QRCode.create(text, { errorCorrectionLevel: QR_ERROR_CORRECTION_LEVEL });
  const size = qr.modules.size;
  const data = qr.modules.data;
  const modules: boolean[] = [];
  for (let i = 0; i < size * size; i += 1) modules.push(Boolean(data[i]));
  return { size, modules };
}

export interface QrSvgGeometry {
  /** SVG viewBox ("0 0 N N") — 여백(quiet zone) 포함 */
  viewBox: string;
  /** 여백 포함 전체 모듈 수 */
  total: number;
  /** 검은 모듈 path (1 단위 = 1 모듈) */
  path: string;
}

/** QR 행렬 → SVG path. 각 검은 가로줄을 M{x} {y}h{len}v1h-{len}z 로 이어 붙인다 */
export function buildQrSvgGeometry(matrix: QrMatrix, quietZone: number = QR_QUIET_ZONE): QrSvgGeometry {
  const total = matrix.size + quietZone * 2;
  let path = '';
  for (let row = 0; row < matrix.size; row += 1) {
    let runStart = -1;
    for (let col = 0; col <= matrix.size; col += 1) {
      const dark = col < matrix.size && matrix.modules[row * matrix.size + col];
      if (dark) {
        if (runStart < 0) runStart = col;
      } else if (runStart >= 0) {
        const len = col - runStart;
        path += `M${runStart + quietZone} ${row + quietZone}h${len}v1h-${len}z`;
        runStart = -1;
      }
    }
  }
  return { viewBox: `0 0 ${total} ${total}`, total, path };
}
