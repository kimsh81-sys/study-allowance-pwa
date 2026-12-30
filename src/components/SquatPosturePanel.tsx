import type { ReactNode } from 'react';
import { EXERCISE_COPY } from '../lib/exercise';

/**
 * 스쿼트 자세 판독기 패널 — 자녀 `미션용`(/child/mission)과 부모 `미션용`(/parent/mission)이
 * 같은 컴포넌트를 쓴다 (v2.0.4).
 *
 * · `폰을 세워두고 전신이 보이게 서세요` 안내 박스 + 전신이 보이게 서는 구도 안내
 * · 카메라 자동 인식이 준비되기 전까지는 직접 눌러 세는 로컬 연습 기록(+1개 · +10개 · -10개 · 초기화)
 * · 이 패널은 자세 판독기 'UI 슬롯'이다 — 사진 촬영·스냅샷 저장은 이 컴포넌트가 하지 않는다.
 *   자녀 스냅샷은 부모 설정이 ON일 때 자녀 화면에서만 조용히 저장되고, 부모 미션은 사진을 찍지 않는다.
 */
export interface SquatPosturePanelProps {
  /** data-testid 접두어: 자녀 'squat' · 부모 'parent-squat' */
  prefix: 'squat' | 'parent-squat';
  /** 오늘 누적 횟수 */
  reps: number;
  /** 제목 오른쪽 요약 (예: '30개 · 3세트 인정' / '30개 · 30P') */
  headerSummary: string;
  /** 기록 버튼 아래 줄 (예: '오늘 30개 기록됨') */
  recordedLabel: ReactNode;
  addOneLabel?: string;
  addTenLabel: string;
  minusLabel?: string;
  resetLabel: string;
  addOneDisabled?: boolean;
  addTenDisabled?: boolean;
  minusDisabled?: boolean;
  resetDisabled?: boolean;
  onAddOne: () => void;
  onAddTen: () => void;
  onMinusTen?: () => void;
  onReset: () => void;
}

export function SquatPosturePanel({
  prefix,
  reps,
  headerSummary,
  recordedLabel,
  addOneLabel = '+1개 기록',
  addTenLabel,
  minusLabel,
  resetLabel,
  addOneDisabled = false,
  addTenDisabled = false,
  minusDisabled = false,
  resetDisabled = false,
  onAddOne,
  onAddTen,
  onMinusTen,
  onReset,
}: SquatPosturePanelProps) {
  const t = (name: string) => `${prefix}-${name}`;
  return (
    <section
      className="card card-pad"
      data-testid={t('posture-panel')}
      aria-label="스쿼트 자세 판독기"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="section-title">스쿼트 횟수</h2>
        <span className="num text-[13px] font-semibold text-muted" data-testid={t('posture-summary')}>
          {headerSummary}
        </span>
      </div>

      {/* 자세 판독기 안내 — 자녀·부모가 같은 안내 박스를 본다 */}
      <div className="mt-4 flex items-start gap-3 rounded-2xl bg-mint-pale px-4 py-3.5" data-testid={t('posture-guide')}>
        <span
          aria-hidden="true"
          className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-mint-soft text-[15px] font-bold text-mint-dark"
        >
          ↑
        </span>
        <div className="min-w-0">
          <p className="text-[14px] font-bold leading-snug text-ink" data-testid={t('posture-cue')}>
            {EXERCISE_COPY.setupCue}
          </p>
          <p className="mt-1 text-[13px] font-medium leading-relaxed text-muted">
            폰을 바닥에 세우고 2~3걸음 뒤로 물러나 머리부터 발끝까지 화면에 들어오게 서요.
          </p>
        </div>
      </div>

      <p
        className="mt-4 rounded-2xl bg-slate-50 px-4 py-3 text-[12px] font-medium leading-relaxed text-muted"
        data-testid={t('manual-note')}
      >
        <span className="font-bold text-subink">{EXERCISE_COPY.manualLead}</span> · {EXERCISE_COPY.manualNote}
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={onAddOne}
          disabled={addOneDisabled}
          data-testid={t('plus-1')}
          className={`flex min-h-[64px] flex-col items-center justify-center rounded-2xl border border-line bg-white px-2 text-center shadow-card transition hover:bg-slate-50 active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50 ${
            addOneDisabled ? 'opacity-45' : ''
          }`}
        >
          <span className="num text-[20px] font-extrabold leading-none text-ink">{addOneLabel}</span>
          <span className="mt-1.5 text-[11px] font-medium text-muted">직접 세기 · 하나씩</span>
        </button>
        <button
          type="button"
          onClick={onAddTen}
          disabled={addTenDisabled}
          data-testid={t('plus-10')}
          className={`flex min-h-[64px] flex-col items-center justify-center rounded-2xl px-2 text-center transition active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50 ${
            addTenDisabled ? 'bg-slate-100 text-muted' : 'cta-emerald shadow-mint'
          }`}
        >
          <span className="num text-[20px] font-extrabold leading-none">{addTenLabel}</span>
          <span className="mt-1.5 text-[11px] font-medium opacity-80">직접 세기 · 한 세트</span>
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-muted" data-testid={t('recorded')}>
          {recordedLabel}
        </span>
        <div className="flex items-center gap-1">
          {onMinusTen && minusLabel && (
            <button
              type="button"
              onClick={onMinusTen}
              disabled={minusDisabled}
              data-testid={t('minus')}
              className={`min-h-[44px] rounded-xl border border-line bg-white px-3 text-[13px] font-bold text-subink transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50 ${
                minusDisabled ? 'opacity-45' : ''
              }`}
            >
              <span className="num">{minusLabel}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onReset}
            disabled={resetDisabled}
            data-testid={t('reset')}
            className={`min-h-[44px] rounded-xl px-3 text-[13px] font-semibold text-muted underline decoration-slate-300 underline-offset-4 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50 ${
              resetDisabled ? 'opacity-45' : ''
            }`}
          >
            {resetLabel}
          </button>
        </div>
      </div>
      <span className="sr-only" data-testid={t('posture-reps')}>
        {reps}
      </span>
    </section>
  );
}
