import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  SQUAT_NUDGE_COPY,
  formatSquatNudgeSubline,
  readSquatRewardPer10,
} from '../lib/studyFocus';

/**
 * 쉬는 시간 · 직접 일시정지 · 세션 종료 직후에 보여 주는 스쿼트(미션용) 유도 배너.
 * 카메라 미공부 자동 일시정지(자리 비움·딴짓)에서는 부르지 않는다 (상태 배지가 우선).
 */
export function SquatNudge({ tone = 'light' }: { tone?: 'light' | 'dark' }) {
  const rewardPer10 = useMemo(() => readSquatRewardPer10(), []);
  const dark = tone === 'dark';

  return (
    <section
      className={`flex items-center justify-between gap-3 rounded-2xl px-4 py-3 ${
        dark ? 'border border-[#1F4A3B] bg-[#10241D]' : 'border border-mint-line bg-mint-pale'
      }`}
      aria-label="스쿼트 유도"
      data-testid="squat-nudge"
    >
      <div className="min-w-0">
        <p className={`text-[14px] font-extrabold leading-snug ${dark ? 'text-[#F2F5F3]' : 'text-ink'}`}>
          {SQUAT_NUDGE_COPY.title}
        </p>
        <p className={`mt-0.5 text-[12px] font-semibold ${dark ? 'text-[#34D399]' : 'text-mint-dark'}`}>
          {formatSquatNudgeSubline(rewardPer10)}
        </p>
      </div>
      <Link
        to={SQUAT_NUDGE_COPY.href}
        className={`inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-[14px] px-3.5 text-[13px] font-bold leading-none text-white transition active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50 ${
          dark ? 'bg-[#0E7C5F] hover:bg-[#0B6B50]' : 'cta-emerald'
        }`}
        data-testid="squat-nudge-link"
      >
        {SQUAT_NUDGE_COPY.cta}
      </Link>
    </section>
  );
}
