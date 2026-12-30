import { useEffect, useMemo, useRef, useState } from 'react';
import { cancelFinish, submitProofOrFinish, useAppState } from '../data/mockStore';
import { applyCaps, calcCapUsage, calcSessionAmount, getTimerPreset } from '../lib/points';
import { formatDotDate, formatDuration, formatWon } from '../lib/format';
import { PRIVACY_COPY, SNAPSHOT_RETENTION_DAYS } from '../lib/privacyCopy';
import type { ProofType } from '../types/v18';

const COUNTDOWN_SECONDS = 10;
const MAX_PHOTO_BYTES = 3 * 1024 * 1024;

/** 종료 시 10초 '오늘 공부 결과 인증' 모달 */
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
  const expiresDate = formatDotDate(new Date(Date.now() + SNAPSHOT_RETENTION_DAYS * 24 * 3600 * 1000));

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (!file.type.startsWith('image/')) {
      setError('사진 파일만 올릴 수 있어요.');
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setError('3MB 이하 사진만 올릴 수 있어요.');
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
        setError('한 줄 요약을 적어 주세요.');
        return;
      }
      if (proofType === 'photo' && !photoName) {
        setError('사진 1장을 골라 주세요.');
        return;
      }
      if (!confirmed) {
        setError('본인 확인을 체크해 주세요.');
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
      setError(err instanceof Error ? err.message : '저장하지 못했어요.');
    }
  };

  const handleSkip = () => {
    try {
      submitProofOrFinish(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '종료하지 못했어요.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/60 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="proof-title"
      data-testid="proof-modal"
    >
      <form
        className="max-h-[94dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl"
        onSubmit={handleSubmit}
      >
        <div className="flex items-start justify-between gap-2">
          <h2 id="proof-title" className="text-lg font-extrabold tracking-tight text-ink">
            오늘 공부 결과 인증
          </h2>
          <div
            className={`num rounded-full px-3 py-1 text-xs font-extrabold ${
              remaining <= 3 && !hasContent ? 'bg-danger-soft text-danger' : 'bg-okay-soft text-okay-dark'
            }`}
            data-testid="proof-countdown"
          >
            {hasContent ? '시간 멈춤' : `00:${String(remaining).padStart(2, '0')}`}
          </div>
        </div>

        <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2.5">
          <div className="text-xs text-subink">
            {preset.label} · {formatDuration(snap.activeSeconds)}
            {snap.lectureMode ? ' · PC 인강' : ''}
          </div>
          <div className="num mt-1 text-base font-extrabold text-ink">
            적립 예상 {formatWon(expected?.creditedAmount ?? 0)}
            {expected && expected.cappedAmount > 0 && (
              <span className="ml-1 text-[11px] font-medium text-warn-dark">
                상한 초과 {formatWon(expected.cappedAmount)}
              </span>
            )}
          </div>
          <div className="mt-1 text-[11px] text-muted">
            {hasContent ? '시간 제한 없음' : '10초 지나면 인증 없이 종료'}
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
            📷 사진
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
            📝 한 줄 요약
          </button>
        </div>

        {proofType === 'summary' ? (
          <div className="mt-3">
            <input
              id="proof-summary"
              aria-label="공부한 내용 한 줄"
              className="input"
              placeholder="예: 영어 단어 30개 외움"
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
                📷 사진 찍기 · 앨범
              </button>
            )}
          </div>
        )}

        <label className="mt-4 flex cursor-pointer items-center gap-2 rounded-xl bg-okay-soft/40 px-3 py-3">
          <input
            type="checkbox"
            className="h-4 w-4 accent-[#16A34A]"
            checked={confirmed}
            onChange={(e) => {
              setConfirmed(e.target.checked);
              setError(null);
            }}
            data-testid="proof-confirm-check"
          />
          <span className="text-xs font-semibold text-ink">제가 직접 공부했어요</span>
        </label>

        <p className="mt-2 text-[11px] text-muted">
          {PRIVACY_COPY.snapshotRetentionShort} · <span className="num">{expiresDate}</span> 삭제
        </p>

        {error && <p className="mt-2 rounded-xl bg-danger-soft px-3 py-2 text-xs font-medium text-danger">{error}</p>}

        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <button type="button" className="btn-soft !text-xs" onClick={() => cancelFinish()}>
            계속 공부
          </button>
          <button type="button" className="btn-ghost !text-xs" onClick={handleSkip}>
            인증 없이 끝내기
          </button>
          <button type="submit" className="btn-primary !text-xs" disabled={!confirmed || !hasContent}>
            인증하고 적립
          </button>
        </div>
      </form>
    </div>
  );
}
