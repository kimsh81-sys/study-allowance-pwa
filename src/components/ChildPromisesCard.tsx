import { useEffect, useState } from 'react';
import {
  getActiveChildMember,
  purgeExpiredChoreProofs,
  requestPromiseChangeAction,
  submitChorePhotoAction,
  useAppState,
} from '../data/mockStore';
import { CHORE_PHOTO_GUIDE, formatChangeRequestLine, promiseSentence, unitWord } from '../lib/promises';
import { reencodePhotoFile } from '../lib/photoProof';
import type { AllowancePromise } from '../types/v18';

/**
 * v2.0.22 — 자녀 '내 약속' 카드 (미션용 화면).
 * · 진행 중인 약속을 한 줄 문장으로 보여 주고, `변경 제안` 으로 목표·금액을 미리 바꿔 달라고 제안한다.
 *   (사후 판정 시비가 아니라 사전 협상 — 부모가 승인/거절 1탭)
 * · 부모가 결과물 사진 인증을 켠 기타 약속은 `자랑하기 / 사진 보내기` 로 사진을 올린다.
 *   촬영 안내는 "결과물만 찍어 주세요" 딱 한 줄, 사진은 캔버스로 재인코딩해 EXIF(위치정보 등)를 지운 뒤 보낸다.
 */
export function ChildPromisesCard() {
  const state = useAppState();
  const child = getActiveChildMember(state);
  const promises = state.promises.filter((p) => p.child_id === child.id && p.active);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [targetDraft, setTargetDraft] = useState('');
  const [amountDraft, setAmountDraft] = useState('');
  const [photoOpenId, setPhotoOpenId] = useState<string | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    purgeExpiredChoreProofs(Date.now());
  }, []);

  const openChange = (promise: AllowancePromise) => {
    setEditingId(promise.id);
    setTargetDraft(String(promise.target));
    setAmountDraft(String(promise.amount));
    setPhotoOpenId(null);
    setError(null);
    setNotice(null);
  };

  const submitChange = (promise: AllowancePromise) => {
    try {
      requestPromiseChangeAction(promise.id, {
        target: Number(targetDraft),
        amount: Number(amountDraft),
        now: new Date(),
      });
      setEditingId(null);
      setError(null);
      setNotice('부모님께 변경 제안을 보냈어요');
    } catch (err) {
      setNotice(null);
      setError(err instanceof Error ? err.message : '변경 제안을 보내지 못했어요.');
    }
  };

  const handlePhotoFile = async (promise: AllowancePromise, file: File | null) => {
    if (!file) return;
    setError(null);
    setNotice(null);
    try {
      setUploadingId(promise.id);
      // 클라이언트 리사이즈 + 캔버스 재인코딩 — 원본 파일·EXIF 는 저장하지 않는다
      const dataUrl = await reencodePhotoFile(file);
      submitChorePhotoAction(promise.id, { photoDataUrl: dataUrl, now: new Date() });
      setPhotoOpenId(null);
      setNotice('부모님께 보냈어요');
    } catch (err) {
      setError(err instanceof Error ? err.message : '사진을 보내지 못했어요.');
    } finally {
      setUploadingId(null);
    }
  };

  return (
    <section className="card card-pad space-y-3" data-testid="child-promises-card">
      <div className="flex items-center justify-between gap-2">
        <h2 className="section-title">내 약속</h2>
        <span className="num text-[14px] font-semibold text-muted">{promises.length}개</span>
      </div>

      {notice && (
        <p className="rounded-2xl bg-okay-soft px-4 py-3 text-[14px] font-semibold text-okay-dark" data-testid="child-promise-notice">
          {notice}
        </p>
      )}
      {error && (
        <p className="rounded-2xl bg-danger-soft px-4 py-3 text-[14px] font-semibold text-danger" data-testid="child-promise-error">
          {error}
        </p>
      )}

      {promises.length === 0 ? (
        <p className="py-4 text-center text-[14px] font-medium text-muted" data-testid="child-promises-empty">
          아직 약속이 없어요.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {promises.map((promise) => {
            const pendingChange = state.promiseChangeRequests.find(
              (r) => r.promise_id === promise.id && r.status === 'pending',
            );
            const proofs = state.choreProofs.filter(
              (p) => p.promise_id === promise.id && p.child_id === child.id,
            );
            const pendingProof = proofs.find((p) => p.status === 'pending');
            const latestProof = proofs[0];
            const editing = editingId === promise.id;
            const photoOpen = photoOpenId === promise.id;

            return (
              <li key={promise.id} className="space-y-2.5 py-4" data-testid={`child-promise-${promise.id}`}>
                <p className="num text-[17px] font-extrabold leading-snug tracking-[-0.01em] text-ink">
                  {promiseSentence(promise)}
                </p>

                {pendingChange ? (
                  <div className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-warn-dark">
                    <span className="chip bg-warn-soft px-2.5 py-1 text-[12px] text-warn-dark">변경 제안 중</span>
                    <span className="num" data-testid={`pending-change-line-${promise.id}`}>
                      {formatChangeRequestLine(pendingChange, promise.unit)}
                    </span>
                  </div>
                ) : (
                  !editing && (
                    <button
                      type="button"
                      onClick={() => openChange(promise)}
                      data-testid={`promise-change-open-${promise.id}`}
                      className="rounded-full border border-line bg-white px-4 py-2 text-[13px] font-bold text-subink transition hover:bg-slate-50"
                    >
                      변경 제안
                    </button>
                  )
                )}

                {editing && (
                  <div className="rounded-2xl bg-slate-50 p-3.5" data-testid={`promise-change-form-${promise.id}`}>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="label">목표 ({unitWord(promise.unit)})</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          className="input num text-center text-[18px] font-extrabold"
                          value={targetDraft}
                          maxLength={4}
                          onChange={(e) => setTargetDraft(e.target.value.replace(/\D/g, '').slice(0, 4))}
                          data-testid={`promise-change-target-${promise.id}`}
                        />
                      </label>
                      <label className="block">
                        <span className="label">금액 (원)</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          className="input num text-center text-[18px] font-extrabold"
                          value={amountDraft}
                          maxLength={7}
                          onChange={(e) => setAmountDraft(e.target.value.replace(/\D/g, '').slice(0, 7))}
                          data-testid={`promise-change-amount-${promise.id}`}
                        />
                      </label>
                    </div>
                    <div className="mt-2.5 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        className="btn-primary !min-h-[48px] !text-[14px]"
                        onClick={() => submitChange(promise)}
                        data-testid={`promise-change-submit-${promise.id}`}
                      >
                        제안 보내기
                      </button>
                      <button
                        type="button"
                        className="btn-ghost !min-h-[48px] !text-[14px]"
                        onClick={() => setEditingId(null)}
                        data-testid={`promise-change-cancel-${promise.id}`}
                      >
                        닫기
                      </button>
                    </div>
                  </div>
                )}

                {promise.kind === 'other' && promise.photo_proof_enabled && (
                  <div className="space-y-2">
                    {pendingProof ? (
                      <p className="text-[13px] font-semibold text-warn-dark" data-testid={`chore-photo-pending-${promise.id}`}>
                        부모님 확인 중
                      </p>
                    ) : (
                      <>
                        {latestProof && latestProof.status === 'approved' && (
                          <p className="text-[13px] font-semibold text-mint-dark" data-testid={`chore-photo-approved-${promise.id}`}>
                            부모님이 승인했어요
                          </p>
                        )}
                        {latestProof && latestProof.status === 'rejected' && (
                          <p className="text-[13px] font-semibold text-danger" data-testid={`chore-photo-rejected-${promise.id}`}>
                            사진이 거절됐어요 · 다시 보내도 돼요
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setPhotoOpenId(photoOpen ? null : promise.id);
                            setEditingId(null);
                            setError(null);
                            setNotice(null);
                          }}
                          data-testid={`chore-photo-open-${promise.id}`}
                          className="rounded-full bg-mint-pale px-4 py-2 text-[13px] font-extrabold text-mint-dark transition hover:bg-mint-soft"
                        >
                          자랑하기 / 사진 보내기
                        </button>
                        {photoOpen && (
                          <div className="rounded-2xl bg-mint-pale px-4 py-3.5" data-testid={`chore-photo-panel-${promise.id}`}>
                            <p className="text-[16px] font-extrabold text-ink" data-testid="chore-photo-guide">
                              {CHORE_PHOTO_GUIDE}
                            </p>
                            <label className="btn-primary mt-2.5 min-h-[50px] cursor-pointer">
                              {uploadingId === promise.id ? '보내는 중…' : '사진 선택'}
                              <input
                                type="file"
                                accept="image/*"
                                className="sr-only"
                                disabled={uploadingId === promise.id}
                                onChange={(e) => {
                                  const file = e.target.files?.[0] ?? null;
                                  e.target.value = '';
                                  void handlePhotoFile(promise, file);
                                }}
                                data-testid={`chore-photo-input-${promise.id}`}
                              />
                            </label>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
