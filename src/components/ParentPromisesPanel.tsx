import { useEffect, useState } from 'react';
import {
  approveChoreProofAction,
  approvePromiseChangeAction,
  purgeExpiredChoreProofs,
  rejectChoreProofAction,
  rejectPromiseChangeAction,
  useAppState,
} from '../data/mockStore';
import { formatChangeRequestLine, promiseSentence } from '../lib/promises';
import type { AllowancePromise } from '../types/v18';

function proofLabel(promise: AllowancePromise | undefined): string {
  if (!promise) return '기타 약속';
  return promise.other_label || '기타';
}

/**
 * v2.0.22 — 부모 정산서 안의 '약속' 처리 카드.
 * ① 자녀가 미리 보낸 약속 변경 제안 → 한 줄 확인 + [승인]/[거절] 1탭 (승인 시 약속 조건 즉시 변경)
 * ② 기타 약속 결과물 사진 인증 → 썸네일 탭 → 확대 모달 → [승인]/[거절] 1탭 (즉시 사진 데이터 삭제, 기록만 남김)
 */
export function ParentPromisesPanel({
  childId,
  selectedIds,
  onToggleSelected,
}: {
  childId: string;
  /** v2.0.24 — 정산서 전체/선택 승인용 체크 상태 (키: `change:{id}` · `chore:{id}`) */
  selectedIds?: Set<string>;
  onToggleSelected?: (key: string) => void;
}) {
  const state = useAppState();
  const [error, setError] = useState<string | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);

  // 화면 진입 시 미처리 사진 인증의 7일 만료를 먼저 정리한다
  useEffect(() => {
    purgeExpiredChoreProofs(Date.now());
  }, []);

  const pendingRequests = state.promiseChangeRequests.filter(
    (r) => r.child_id === childId && r.status === 'pending',
  );
  const pendingProofs = state.choreProofs.filter(
    (p) => p.child_id === childId && p.status === 'pending' && p.photo_data_url,
  );
  const decidedProofs = state.choreProofs
    .filter((p) => p.child_id === childId && p.status !== 'pending')
    .sort((a, b) => (b.decided_at ?? '').localeCompare(a.decided_at ?? ''))
    .slice(0, 3);

  const viewing = viewingId ? pendingProofs.find((p) => p.id === viewingId) ?? null : null;

  if (pendingRequests.length === 0 && pendingProofs.length === 0 && decidedProofs.length === 0) {
    return null;
  }

  const run = (fn: () => void) => {
    try {
      fn();
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '처리하지 못했어요.');
    }
  };

  const handleApproveChange = (requestId: string) => run(() => approvePromiseChangeAction(requestId, new Date()));
  const handleRejectChange = (requestId: string) => run(() => rejectPromiseChangeAction(requestId, new Date()));

  const handleApproveProof = (proofId: string) =>
    run(() => {
      approveChoreProofAction(proofId, new Date());
      setViewingId(null);
    });
  const handleRejectProof = (proofId: string) =>
    run(() => {
      rejectChoreProofAction(proofId, new Date());
      setViewingId(null);
    });

  return (
    <section className="space-y-3" data-testid="parent-promises-panel">
      {(pendingRequests.length > 0 || pendingProofs.length > 0) && (
        <div className="flex items-center justify-between gap-2 px-1">
          <h2 className="section-title">약속</h2>
          <span className="num text-[14px] font-semibold text-muted">
            {pendingRequests.length + pendingProofs.length}건
          </span>
        </div>
      )}

      {error && <p className="rounded-2xl bg-danger-soft px-4 py-3 text-[14px] font-semibold text-danger">{error}</p>}

      {pendingRequests.map((r) => {
        const promise = state.promises.find((p) => p.id === r.promise_id);
        return (
          <article key={r.id} className="card card-pad" data-testid={`change-request-${r.id}`}>
            <label className="mb-2 flex min-h-[32px] cursor-pointer items-center gap-2 text-[13px] font-bold text-muted">
              <input
                type="checkbox"
                checked={Boolean(selectedIds?.has(`change:${r.id}`))}
                onChange={() => onToggleSelected?.(`change:${r.id}`)}
                data-testid={`select-change-${r.id}`}
                className="h-5 w-5 accent-mint"
              />
              선택
            </label>
            <p className="text-[15px] font-extrabold text-ink">{r.requested_by_name}님의 약속 변경 제안</p>
            {promise && (
              <p className="num mt-1 text-[13px] font-semibold text-muted">{promiseSentence(promise)}</p>
            )}
            <p className="num mt-1.5 text-[19px] font-extrabold tracking-[-0.01em] text-warn-dark" data-testid="change-request-diff">
              {promise ? formatChangeRequestLine(r, promise.unit) : `${r.prev_amount}원 → ${r.proposed_amount}원`}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                className="btn-primary !min-h-[50px]"
                onClick={() => handleApproveChange(r.id)}
                data-testid={`change-approve-${r.id}`}
              >
                승인
              </button>
              <button
                type="button"
                className="btn-ghost !min-h-[50px]"
                onClick={() => handleRejectChange(r.id)}
                data-testid={`change-reject-${r.id}`}
              >
                거절
              </button>
            </div>
          </article>
        );
      })}

      {pendingProofs.map((p) => {
        const promise = state.promises.find((x) => x.id === p.promise_id);
        return (
          <article key={p.id} className="card flex items-center gap-3 px-4 py-3" data-testid={`chore-proof-card-${p.id}`}>
            <input
              type="checkbox"
              checked={Boolean(selectedIds?.has(`chore:${p.id}`))}
              onChange={() => onToggleSelected?.(`chore:${p.id}`)}
              aria-label="사진 인증 선택"
              data-testid={`select-chore-${p.id}`}
              className="h-5 w-5 shrink-0 accent-mint"
            />
            <button
              type="button"
              onClick={() => setViewingId(p.id)}
              aria-label={`${proofLabel(promise)} 사진 확대`}
              data-testid={`chore-proof-thumb-${p.id}`}
              className="shrink-0 overflow-hidden rounded-xl border border-line focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
            >
              <img
                src={p.photo_data_url ?? ''}
                alt={`${proofLabel(promise)} 결과물 사진`}
                className="h-[72px] w-[72px] object-cover"
              />
            </button>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-extrabold text-ink">{proofLabel(promise)}</p>
              {promise && <p className="num mt-0.5 text-[13px] font-semibold text-muted">{promiseSentence(promise)}</p>}
              <p className="mt-1 text-[12px] font-semibold text-warn-dark">사진 확인 대기</p>
            </div>
            <span aria-hidden="true" className="shrink-0 text-[20px] text-muted">›</span>
          </article>
        );
      })}

      {decidedProofs.length > 0 && (
        <ul className="px-1 text-[13px] font-medium text-muted" data-testid="chore-proof-log">
          {decidedProofs.map((p) => {
            const promise = state.promises.find((x) => x.id === p.promise_id);
            const statusLabel = p.status === 'approved' ? '승인' : p.status === 'rejected' ? '거절' : '7일 만료';
            return (
              <li key={p.id} className="flex items-center justify-between gap-2 py-1" data-testid={`chore-proof-log-${p.id}`}>
                <span>
                  {proofLabel(promise)} · {statusLabel}
                </span>
                <span className="text-[12px]">사진 삭제됨</span>
              </li>
            );
          })}
        </ul>
      )}

      {viewing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-5 py-8"
          role="dialog"
          aria-modal="true"
          aria-label="결과물 사진 확인"
          data-testid="chore-proof-modal"
        >
          <div className="w-full max-w-sm rounded-[24px] bg-white p-4 shadow-card">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[15px] font-extrabold text-ink">
                {proofLabel(state.promises.find((x) => x.id === viewing.promise_id))} 결과물
              </p>
              <button
                type="button"
                aria-label="닫기"
                onClick={() => setViewingId(null)}
                data-testid="chore-proof-modal-close"
                className="flex h-9 w-9 items-center justify-center rounded-full text-[16px] font-bold text-muted hover:bg-slate-50"
              >
                ✕
              </button>
            </div>
            <img
              src={viewing.photo_data_url ?? ''}
              alt="결과물 사진 확대"
              data-testid="chore-proof-modal-image"
              className="mt-3 max-h-[52vh] w-full rounded-2xl border border-line object-contain"
            />
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                className="btn-primary !min-h-[54px]"
                onClick={() => handleApproveProof(viewing.id)}
                data-testid="chore-proof-approve"
              >
                승인
              </button>
              <button
                type="button"
                className="btn-ghost !min-h-[54px]"
                onClick={() => handleRejectProof(viewing.id)}
                data-testid="chore-proof-reject"
              >
                거절
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
