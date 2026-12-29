import { useEffect, useMemo, useRef, useState } from 'react';
import { cancelFinish, submitProofOrFinish, useAppState } from '../data/mockStore';
import {
  applyCaps,
  calcCapUsage,
  calcSessionAmount,
  getTimerPreset,
} from '../lib/points';
import { formatDotDate, formatDuration, formatWon } from '../lib/format';
import type { ProofType } from '../types/v18';

const COUNTDOWN_SECONDS = 10;
const MAX_PHOTO_BYTES = 3 * 1024 * 1024;

/**
 * 종료 시 10초 '오늘 공부 결과 인증' 모달.
 * - 푼 문제 사진 1장 또는 1줄 핵심 요약
 * - 업로드 전 자녀 본인 확인 체크 필수
 * - 보관 기간·삭제 예정일 명시
 * - 10초 안에 인증을 시작하지 않으면 인증 없이 종료(→ 확인 필요로 적립)
 */
export function ChildProofModal() {
  const state = useAppState();
  const pending = state.pendingFinish;
  const rules = state.rules;

  const [proofType, setProofType] = useState<ProofType>('summary');
  const [summary, setSummary] = useState('');
  const [photoName, setPhotoName] = useState<string | null>(null);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(COUNTDOWN_SECONDS);
  const autoSubmittedRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const hasContent = proofType === 'summary' ? summary.trim().length > 0 : Boolean(photoName);

  const expected = useMemo(() => {
    if (!pending) return null;
    const snap = pending.snapshot;
    const raw = calcSessionAmount(snap.activeSeconds, rules.rate_per_hour);
    const usage = calcCapUsage(state.sessions, new Date(snap.endedAtMs));
    return applyCaps(raw, usage.weekUsed, usage.monthUsed, rules.weekly_cap, rules.monthly_cap);
  }, [pending, rules, state.sessions]);

  // 10초 카운트다운 — 인증 내용을 입력하기 시작하면 자동 종료하지 않는다
  useEffect(() => {
    if (!pending) return;
    const deadline = Date.now() + COUNTDOWN_SECONDS * 1000;
    const id = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemaining(left);
      if (left <= 0) window.clearInterval(id);
    }, 200);
    return () => window.clearInterval(id);
  }, [pending]);

  useEffect(() => {
    if (!pending || remaining > 0 || hasContent || autoSubmittedRef.current) return;
    autoSubmittedRef.current = true;
    try {
      submitProofOrFinish(null);
    } catch {
      // 이미 종료된 경우 무시
    }
  }, [pending, remaining, hasContent]);

  if (!pending) return null;
  const snap = pending.snapshot;
  const preset = getTimerPreset(snap.mode);
  const expiresDate = formatDotDate(new Date(Date.now() + rules.proof_retention_days * 24 * 3600 * 1000));

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (!file.type.startsWith('image/')) {
      setError('사진 파일(이미지)만 올릴 수 있어요.');
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setError('사진은 3MB 이하만 올릴 수 있어요. 화면을 캡처하거나 조금 작게 찍어 주세요.');
      return;
    }
    setPhotoName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setPhotoDataUrl(reader.result);
    };
    reader.onerror = () => setPhotoDataUrl(null);
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (proofType === 'summary' && !summary.trim()) {
        setError('오늘 공부한 내용을 한 줄로 적어 주세요.');
        return;
      }
      if (proofType === 'photo' && !photoName) {
        setError('푼 문제 사진 1장을 선택해 주세요.');
        return;
      }
      if (!confirmed) {
        setError('업로드 전에 “제가 직접 공부한 결과가 맞아요” 본인 확인을 체크해 주세요.');
        return;
      }
      submitProofOrFinish({
        proofType,
        summaryText: proofType === 'summary' ? summary : undefined,
        photoName: proofType === 'photo' ? (photoName ?? undefined) : undefined,
        photoDataUrl: proofType === 'photo' ? (photoDataUrl ?? undefined) : undefined,
        childConfirmed: confirmed,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : '결과 인증을 저장하지 못했어요.');
    }
  };

  const handleSkip = () => {
    try {
      submitProofOrFinish(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '세션을 종료하지 못했어요.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="proof-title"
    >
      <form
        className="max-h-[94dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl"
        onSubmit={handleSubmit}
        data-testid="proof-modal"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold text-okay-dark">종료 시 10초 · 증거 중심</div>
            <h2 id="proof-title" className="mt-0.5 text-lg font-extrabold tracking-tight text-ink">
              오늘 공부 결과 인증
            </h2>
          </div>
          <div
            className={`num rounded-full px-3 py-1 text-xs font-extrabold ${
              remaining <= 3 && !hasContent ? 'bg-danger-soft text-danger' : 'bg-okay-soft text-okay-dark'
            }`}
            data-testid="proof-countdown"
          >
            {hasContent ? '시간 멈춤' : `00:${String(remaining).padStart(2, '0')}`}
          </div>
        </div>

        <div className="mt-3 rounded-xl border border-line bg-slate-50 px-3 py-2.5">
          <div className="text-xs text-subink">
            {preset.label} · {formatDuration(snap.activeSeconds)} 공부
            {snap.lectureMode ? ' · PC 인강 모드' : ''}
          </div>
          <div className="num mt-1 text-sm font-bold text-ink">
            적립 예상 {formatWon(expected?.creditedAmount ?? 0)}
            {expected && expected.cappedAmount > 0 && (
              <span className="ml-1 text-[11px] font-medium text-warn-dark">
                (상한으로 {formatWon(expected.cappedAmount)} 제외)
              </span>
            )}
          </div>
          <div className="mt-1 text-[11px] text-muted">
            {hasContent
              ? '인증을 시작했으니 시간 제한 없이 마저 남겨도 돼요.'
              : '10초 안에 인증을 시작하지 않으면 인증 없이 종료되고 ‘확인 필요’로 적립돼요.'}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            className={`rounded-lg py-2 text-sm font-semibold transition ${
              proofType === 'photo' ? 'bg-white text-ink shadow-sm' : 'text-muted'
            }`}
            onClick={() => {
              setProofType('photo');
              setError(null);
            }}
          >
            📷 푼 문제 사진 1장
          </button>
          <button
            type="button"
            className={`rounded-lg py-2 text-sm font-semibold transition ${
              proofType === 'summary' ? 'bg-white text-ink shadow-sm' : 'text-muted'
            }`}
            onClick={() => {
              setProofType('summary');
              setError(null);
            }}
          >
            📝 1줄 핵심 요약
          </button>
        </div>

        {proofType === 'summary' ? (
          <div className="mt-3">
            <label className="label" htmlFor="proof-summary">
              오늘 공부한 내용 한 줄 (120자 이내)
            </label>
            <input
              id="proof-summary"
              className="input"
              placeholder="예: 영어 단어 30개 암기하고 예문 5개 소리 내어 읽음"
              maxLength={120}
              value={summary}
              onChange={(e) => {
                setSummary(e.target.value);
                setError(null);
              }}
            />
            <div className="num mt-1 text-right text-[11px] text-muted">{summary.length}/120</div>
          </div>
        ) : (
          <div className="mt-3">
            <span className="label">푼 문제 사진 1장</span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0])}
            />
            {photoDataUrl ? (
              <div className="rounded-xl border border-line p-2">
                <img src={photoDataUrl} alt="푼 문제 미리보기" className="max-h-44 w-full rounded-lg object-contain" />
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="truncate text-xs text-subink">{photoName}</span>
                  <button
                    type="button"
                    className="btn-soft !px-2.5 !py-1 !text-[11px]"
                    onClick={() => {
                      setPhotoName(null);
                      setPhotoDataUrl(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                  >
                    다른 사진
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="btn-ghost w-full !border-dashed !py-4 !text-xs"
                onClick={() => fileInputRef.current?.click()}
              >
                📷 사진 찍기 또는 앨범에서 1장 고르기
              </button>
            )}
            {photoName && !photoDataUrl && (
              <p className="mt-1 text-[11px] text-subink">선택한 사진: {photoName}</p>
            )}
          </div>
        )}

        <label className="mt-4 flex cursor-pointer items-start gap-2 rounded-xl border border-okay/30 bg-okay-soft/30 px-3 py-2.5">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-[#16A34A]"
            checked={confirmed}
            onChange={(e) => {
              setConfirmed(e.target.checked);
              setError(null);
            }}
            data-testid="proof-confirm-check"
          />
          <span className="text-xs leading-relaxed text-ink">
            <b>본인 확인:</b> 이 내용은 제가 직접 공부한 결과가 맞아요. (업로드 전 자녀 본인 확인 체크)
          </span>
        </label>

        <p className="mt-2 text-[11px] leading-relaxed text-muted">
          보관 기간 {rules.proof_retention_days}일 · 삭제 예정일 <b className="num">{expiresDate}</b> · 내 기록에서
          언제든 직접 삭제할 수 있어요. 부모님도 같은 기록을 봐요.
        </p>

        {error && <p className="mt-2 rounded-xl bg-danger-soft px-3 py-2 text-xs font-medium text-danger">{error}</p>}

        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <button
            type="button"
            className="btn-soft !text-xs"
            onClick={() => cancelFinish()}
          >
            계속 공부하기
          </button>
          <button type="button" className="btn-ghost !text-xs" onClick={handleSkip}>
            인증 없이 끝내기
          </button>
          <button type="submit" className="btn-primary !text-xs" disabled={!confirmed || !hasContent}>
            인증하고 적립하기
          </button>
        </div>
      </form>
    </div>
  );
}
