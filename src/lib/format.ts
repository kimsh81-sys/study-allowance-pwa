// 표시용 포맷 헬퍼 (모든 숫자는 tabular-nums와 함께 사용)

import type { RuleField } from '../types/v18';

const KR_WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

export function formatWon(amount: number): string {
  const rounded = Math.round(amount);
  const sign = rounded < 0 ? '-' : '';
  return `${sign}${Math.abs(rounded).toLocaleString('ko-KR')}원`;
}

export function formatSignedWon(amount: number): string {
  if (amount > 0) return `+${amount.toLocaleString('ko-KR')}원`;
  if (amount < 0) return `-${Math.abs(amount).toLocaleString('ko-KR')}원`;
  return '0원';
}

export function formatNumber(amount: number): string {
  return Math.round(amount).toLocaleString('ko-KR');
}

/** 초 → mm:ss (1시간 이상이면 h:mm:ss) */
export function formatClock(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  if (h > 0) return `${h}:${mm}:${ss}`;
  return `${mm}:${ss}`;
}

/** 초 → HH:MM:SS (몰입 타이머 링용 — 1시간 미만도 00:00:00 형태) */
export function formatHmsClock(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Date → YYYY-MM-DD (로컬 기준) */
export function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Date → YYYY-MM-DDTHH:mm (datetime-local input 값) */
export function toLocalInputValue(d: Date): string {
  return `${toDateKey(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function parseIso(iso: string | number | Date): Date {
  return iso instanceof Date ? iso : new Date(iso);
}

/** 12월 29일 (화) */
export function formatKoreanDate(iso: string | number | Date): string {
  const d = parseIso(iso);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${KR_WEEKDAYS[d.getDay()]})`;
}

/** 12월 29일 20:52 */
export function formatKoreanDateTime(iso: string | number | Date): string {
  const d = parseIso(iso);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** 2026.12.29 (삭제 예정일 표기용) */
export function formatDotDate(iso: string | number | Date): string {
  const d = parseIso(iso);
  return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`;
}

/** 12월 29일(월)~1월 4일(일) */
export function formatDateRange(startIso: string | number | Date, endIso: string | number | Date): string {
  const a = parseIso(startIso);
  const b = parseIso(endIso);
  return `${a.getMonth() + 1}월 ${a.getDate()}일(${KR_WEEKDAYS[a.getDay()]})~${b.getMonth() + 1}월 ${b.getDate()}일(${KR_WEEKDAYS[b.getDay()]})`;
}

/** 12월 29일 (화) 요일만 */
export function weekdayKo(iso: string | number | Date): string {
  return KR_WEEKDAYS[parseIso(iso).getDay()];
}

/** 분 → "50분" / "1시간 30분" */
export function formatMinutes(totalMin: number): string {
  const m = Math.round(totalMin);
  if (m < 60) return `${m}분`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest === 0 ? `${h}시간` : `${h}시간 ${rest}분`;
}

/** 규칙 변경 이력 값 표시 */
export function formatRuleValue(field: RuleField, raw: string): string {
  if (raw === 'true' || raw === '켜짐') return '켜짐';
  if (raw === 'false' || raw === '꺼짐') return '꺼짐';
  switch (field) {
    case 'rate_per_hour':
      return `${Number(raw).toLocaleString('ko-KR')}원/시간`;
    case 'weekly_cap':
    case 'monthly_cap':
      // v2.0.14 — 0 은 '없음(무제한)'
      return Number(raw) > 0 ? formatWon(Number(raw)) : '없음';
    case 'payout_cycle':
      return raw === 'daily' ? '매일 송금' : raw === 'weekly' ? '주 1회 송금' : raw;
    case 'proof_retention_days':
    case 'snapshot_retention_days':
      return `${raw}일`;
    default:
      return raw;
  }
}

export function formatDuration(seconds: number): string {
  const sec = Math.max(0, Math.round(seconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return m > 0 ? `${h}시간 ${m}분` : `${h}시간`;
  if (m > 0) return s > 0 && m < 10 ? `${m}분 ${s}초` : `${m}분`;
  return `${s}초`;
}
