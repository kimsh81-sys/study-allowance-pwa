import { useState } from 'react';
import { createPromiseAction, getActiveChildMember, removePromiseAction, useAppState } from '../data/mockStore';
import {
  PROMISE_OTHER_PLACEHOLDER,
  defaultUnitForKind,
  formatPromiseSentence,
  previewPromiseSentence,
  promiseSentence,
} from '../lib/promises';
import type { PromiseKind, PromisePeriod, PromiseUnit } from '../types/v18';

interface Draft {
  period: PromisePeriod;
  kind: PromiseKind;
  otherLabel: string;
  unit: PromiseUnit;
  target: string;
  amount: string;
  photoProof: boolean;
}

const DEFAULT_DRAFT: Draft = {
  period: 'weekly',
  kind: 'study',
  otherLabel: '',
  unit: 'hour',
  target: '10',
  amount: '20000',
  photoProof: false,
};

const PERIOD_OPTIONS: Array<{ value: PromisePeriod; label: string }> = [
  { value: 'daily', label: '하루에' },
  { value: 'weekly', label: '1주일에' },
  { value: 'monthly', label: '한달에' },
];

const KIND_OPTIONS: Array<{ value: PromiseKind; label: string }> = [
  { value: 'study', label: '공부를' },
  { value: 'exercise', label: '운동을' },
  { value: 'other', label: '기타' },
];

const UNIT_OPTIONS: Array<{ value: PromiseUnit; label: string }> = [
  { value: 'hour', label: '시간' },
  { value: 'count', label: '회' },
];

function pill(active: boolean): string {
  return `min-h-[48px] rounded-2xl border-2 px-2 text-[15px] font-bold transition ${
    active ? 'border-mint bg-mint-pale text-mint-dark' : 'border-line bg-white text-subink hover:bg-slate-50'
  }`;
}

/**
 * v2.0.22 — 자연어 `약속 잡기` 빌더 (어플디자인.pptx 8쪽).
 * 주기(하루에/1주일에/한달에) · 종류(공부를/운동을/기타) · 목표(시간/회) + 금액 → 한 줄 문장 미리보기.
 * 액션: 결정 / 결정 후 하나 더 / 취소.
 * 기타 약속일 때만 결과물 사진 인증(옵트인, 기본 OFF)을 켤 수 있다.
 */
export function PromiseBuilderCard() {
  const [draft, setDraft] = useState<Draft>(DEFAULT_DRAFT);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ title: string; sentence: string } | null>(null);

  const patch = (next: Partial<Draft>) => {
    setDraft((prev) => ({ ...prev, ...next }));
    setError(null);
  };

  const chooseKind = (kind: PromiseKind) => {
    patch({
      kind,
      unit: defaultUnitForKind(kind),
      photoProof: kind === 'other' ? draft.photoProof : false,
    });
  };

  const preview = previewPromiseSentence({
    period: draft.period,
    kind: draft.kind,
    otherLabel: draft.otherLabel,
    unit: draft.unit,
    target: Number(draft.target || 0),
    amount: Number(draft.amount || 0),
  });

  const decide = (mode: 'done' | 'another') => {
    try {
      const created = createPromiseAction({
        period: draft.period,
        kind: draft.kind,
        otherLabel: draft.otherLabel,
        unit: draft.unit,
        target: Number(draft.target),
        amount: Number(draft.amount),
        photoProofEnabled: draft.kind === 'other' && draft.photoProof,
        now: new Date(),
      });
      setError(null);
      setNotice({ title: '약속 1개가 등록되었습니다.', sentence: promiseSentence(created) });
      if (mode === 'another') {
        setDraft(DEFAULT_DRAFT);
      }
    } catch (err) {
      setNotice(null);
      setError(err instanceof Error ? err.message : '약속을 저장하지 못했어요.');
    }
  };

  const cancel = () => {
    setDraft(DEFAULT_DRAFT);
    setError(null);
    setNotice(null);
  };

  return (
    <section className="card card-pad space-y-5" data-testid="promise-builder-card">
      <h2 className="section-title">약속 잡기</h2>

      <div>
        <span className="label">주기</span>
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="약속 주기">
          {PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={draft.period === opt.value}
              onClick={() => patch({ period: opt.value })}
              data-testid={`promise-period-${opt.value}`}
              className={pill(draft.period === opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className="label">종류</span>
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="약속 종류">
          {KIND_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={draft.kind === opt.value}
              onClick={() => chooseKind(opt.value)}
              data-testid={`promise-kind-${opt.value}`}
              className={pill(draft.kind === opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {draft.kind === 'other' && (
          <input
            className="input mt-2"
            aria-label="기타 약속 이름"
            placeholder={PROMISE_OTHER_PLACEHOLDER}
            maxLength={12}
            value={draft.otherLabel}
            onChange={(e) => patch({ otherLabel: e.target.value })}
            data-testid="promise-other-label-input"
          />
        )}
      </div>

      <div>
        <span className="label">목표</span>
        <div className="flex items-stretch gap-2">
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            aria-label="목표 수치"
            className="input num !w-[96px] text-center text-[20px] font-extrabold"
            value={draft.target}
            maxLength={4}
            onChange={(e) => patch({ target: e.target.value.replace(/\D/g, '').slice(0, 4) })}
            data-testid="promise-target-input"
          />
          <div className="grid flex-1 grid-cols-2 gap-2" role="group" aria-label="목표 단위">
            {UNIT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                aria-pressed={draft.unit === opt.value}
                onClick={() => patch({ unit: opt.value })}
                data-testid={`promise-unit-${opt.value}`}
                className={pill(draft.unit === opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div>
        <span className="label">금액</span>
        <div className="flex items-center gap-2 rounded-2xl border border-line bg-input px-4 focus-within:border-mint focus-within:ring-2 focus-within:ring-mint/30">
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            aria-label="용돈 금액"
            className="input num min-h-[52px] flex-1 border-0 bg-transparent px-0 text-right text-[22px] font-extrabold focus:ring-0"
            value={draft.amount ? Number(draft.amount).toLocaleString('ko-KR') : ''}
            onChange={(e) => patch({ amount: e.target.value.replace(/\D/g, '').slice(0, 7) })}
            data-testid="promise-amount-input"
          />
          <span className="shrink-0 text-[15px] font-bold text-subink">원</span>
        </div>
      </div>

      {draft.kind === 'other' && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3.5">
          <span className="text-[15px] font-bold text-ink">결과물 사진 인증</span>
          <button
            type="button"
            role="switch"
            aria-checked={draft.photoProof}
            aria-label="결과물 사진 인증"
            onClick={() => patch({ photoProof: !draft.photoProof })}
            data-testid="promise-photo-toggle"
            className={`relative h-7 w-12 shrink-0 rounded-full transition ${draft.photoProof ? 'bg-mint' : 'bg-slate-300'}`}
          >
            <span
              className={`switch-knob absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${
                draft.photoProof ? 'left-[26px]' : 'left-1'
              }`}
            />
          </button>
        </div>
      )}

      <div className="rounded-2xl bg-mint-pale px-4 py-4 text-center" data-testid="promise-preview-box">
        <p className="text-[12px] font-bold text-mint-dark">미리보기</p>
        <p className="num mt-1 text-[20px] font-extrabold leading-snug tracking-[-0.02em] text-ink" data-testid="promise-preview">
          {preview}
        </p>
      </div>

      {notice && (
        <div className="rounded-2xl bg-okay-soft px-4 py-3" data-testid="promise-created-message">
          <p className="text-[14px] font-bold text-okay-dark">{notice.title}</p>
          <p className="num mt-0.5 text-[14px] font-semibold text-okay-dark">{notice.sentence}</p>
        </div>
      )}
      {error && (
        <p className="rounded-2xl bg-danger-soft px-4 py-3 text-[14px] font-semibold text-danger" data-testid="promise-error">
          {error}
        </p>
      )}

      <div className="grid grid-cols-[1fr_1.6fr_0.8fr] gap-2">
        <button type="button" className="btn-primary !min-h-[52px] !px-2 !text-[15px]" onClick={() => decide('done')} data-testid="promise-decide">
          결정
        </button>
        <button type="button" className="btn-soft !min-h-[52px] !px-2 !text-[14px]" onClick={() => decide('another')} data-testid="promise-decide-another">
          결정 후 하나 더
        </button>
        <button type="button" className="btn-ghost !min-h-[52px] !px-2 !text-[15px]" onClick={cancel} data-testid="promise-cancel">
          취소
        </button>
      </div>
    </section>
  );
}

/** 부모: 지금 잡혀 있는 약속 현황 (활성 자녀 기준) */
export function PromiseListCard() {
  const state = useAppState();
  const child = getActiveChildMember(state);
  const promises = state.promises.filter((p) => p.child_id === child.id && p.active);
  const [error, setError] = useState<string | null>(null);

  const handleRemove = (promiseId: string) => {
    try {
      removePromiseAction(promiseId, new Date());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '약속을 삭제하지 못했어요.');
    }
  };

  return (
    <section className="card card-pad space-y-3" data-testid="promise-list-card">
      <div className="flex items-center justify-between gap-2">
        <h2 className="section-title">약속 현황</h2>
        <span className="num text-[14px] font-semibold text-muted">
          {child.display_name} · 약속 {promises.length}개
        </span>
      </div>

      {promises.length === 0 ? (
        <p className="py-4 text-center text-[14px] font-medium text-muted" data-testid="promise-list-empty">
          아직 잡은 약속이 없어요.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {promises.map((p) => {
            const pendingChange = state.promiseChangeRequests.some(
              (r) => r.promise_id === p.id && r.status === 'pending',
            );
            return (
              <li key={p.id} className="flex items-center gap-3 py-3.5" data-testid={`promise-row-${p.id}`}>
                <div className="min-w-0 flex-1">
                  <p className="num text-[16px] font-extrabold leading-snug tracking-[-0.01em] text-ink">
                    {promiseSentence(p)}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    {p.photo_proof_enabled && (
                      <span className="chip bg-info-soft px-2.5 py-1 text-[12px] text-blue-800">사진 인증</span>
                    )}
                    {pendingChange && (
                      <span className="chip bg-warn-soft px-2.5 py-1 text-[12px] text-warn-dark">변경 제안 도착</span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="shrink-0 rounded-xl px-2.5 py-2 text-[13px] font-semibold text-muted hover:text-danger"
                  onClick={() => handleRemove(p.id)}
                  aria-label={`${formatPromiseSentence({ period: p.period, kind: p.kind, otherLabel: p.other_label, unit: p.unit, target: p.target, amount: p.amount })} 삭제`}
                  data-testid={`promise-remove-${p.id}`}
                >
                  삭제
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {error && <p className="rounded-2xl bg-danger-soft px-4 py-3 text-[14px] font-semibold text-danger">{error}</p>}
    </section>
  );
}
