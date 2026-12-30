import { useState, type ReactNode } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { useAppState, verifyParentPin } from '../data/mockStore';
import { getPayoutBuckets } from '../data/mockStore';
import { AdSlot } from './AdSlot';
import { BottomNav } from './BottomNav';
import { GongbuyongAvatar, GongbuyongMascot } from './GongbuyongMascot';

/**
 * 자녀 레이아웃 — 하단 탭: 홈 · 공부용 · 운동용(곧 오픈) · 마이
 * 공부 탭(/child/study)에는 광고 없음, 기록·용돈 화면에는 학습 문맥 광고(추적 없음)만 배치된다.
 */
export function ChildLayout() {
  const state = useAppState();
  const child = state.members.find((m) => m.role === 'child');
  return (
    <div className="min-h-[100dvh] bg-canvas">
      <header className="sticky top-0 z-20 border-b border-line/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 px-5 py-3">
          <Link to="/child" className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-mint-soft">
              <GongbuyongAvatar className="h-8 w-8" />
            </span>
            <div className="leading-tight">
              <div className="text-[15px] font-extrabold tracking-[-0.02em] text-ink">공부하면 용돈줌</div>
              <div className="mt-0.5 text-[12px] font-medium text-muted">{state.family.name}</div>
            </div>
          </Link>
          <div className="flex items-center gap-1.5">
            <span className="rounded-full bg-slate-50 px-3 py-1.5 text-[13px] font-semibold leading-none text-subink">
              {child?.display_name ?? '학생'}
            </span>
            <Link
              to="/start"
              className="rounded-xl px-2.5 py-2 text-[13px] font-semibold text-muted hover:bg-slate-50 hover:text-ink"
            >
              전환
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 pb-32 pt-5 sm:pt-6">
        <Outlet />
        <p className="mt-10 text-center text-[13px] font-medium text-muted">부모님도 같은 기록을 봐요</p>
      </main>

      <BottomNav role="child" />
    </div>
  );
}

/**
 * 부모 레이아웃 — 하단 탭: 홈(승인·송금) · 공부용(원장) · 운동용(곧 오픈) · 마이(규칙·전환)
 * 광고 슬롯은 부모 화면 전용(비개인맞춤)이다.
 */
export function ParentLayout() {
  const state = useAppState();
  const parent = state.members.find((m) => m.role === 'parent');
  const pendingReviewCount = state.sessions.filter((s) => {
    if (s.confidence_level !== 'needs_review') return false;
    const pendingNet = state.ledger
      .filter((e) => e.session_id === s.id && e.bucket === 'pending')
      .reduce((sum, e) => sum + e.amount, 0);
    return pendingNet > 0;
  }).length;
  const bucketCount = getPayoutBuckets(state).length;
  const reviewBadge = pendingReviewCount + bucketCount;

  return (
    <div className="min-h-[100dvh] bg-canvas">
      <header className="sticky top-0 z-20 border-b border-line/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-5 py-3">
          <Link to="/parent/payouts" className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-mint-soft">
              <GongbuyongAvatar className="h-8 w-8" />
            </span>
            <div className="leading-tight">
              <div className="text-[15px] font-extrabold tracking-[-0.02em] text-ink">공부하면 용돈줌</div>
              <div className="mt-0.5 text-[12px] font-medium text-muted">{state.family.name}</div>
            </div>
          </Link>
          <div className="flex items-center gap-1.5">
            <span className="rounded-full bg-slate-50 px-3 py-1.5 text-[13px] font-semibold leading-none text-subink">
              {parent?.display_name ?? '부모'}
            </span>
            <Link
              to="/start"
              className="rounded-xl px-2.5 py-2 text-[13px] font-semibold text-muted hover:bg-slate-50 hover:text-ink"
            >
              전환
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 pb-32 pt-5 sm:pt-6">
        <Outlet />
        <div className="mt-10">
          <AdSlot placement="parent-footer" />
        </div>
      </main>

      <BottomNav role="parent" badgeCounts={{ home: reviewBadge }} />
    </div>
  );
}

/** 부모 화면 재인증 게이트 — 공용 기기에서 /parent/* 직접 접근 시 PIN 재확인 */
export function ParentReauthGate({ children }: { children: ReactNode }) {
  const state = useAppState();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (state.parentUnlockedAt) return <>{children}</>;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyParentPin(pin)) {
      setError(null);
    } else {
      setError('PIN이 맞지 않아요.');
      setPin('');
    }
  };

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-canvas px-6 py-10">
      <form className="w-full max-w-sm text-center" onSubmit={submit}>
        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-mint-soft">
          <GongbuyongMascot variant="shield" className="h-14 w-14" />
        </div>
        <h2 className="hero-title mt-5 text-[26px]">부모님 확인</h2>
        <p className="mt-2 text-[15px] font-medium text-muted">PIN 4자리를 입력해 주세요.</p>

        <label className="sr-only" htmlFor="gate-pin">
          PIN 4자리
        </label>
        <input
          id="gate-pin"
          className="input num mt-7 text-center text-[24px] font-bold tracking-[0.5em]"
          type="password"
          inputMode="numeric"
          maxLength={4}
          autoFocus
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
          placeholder="••••"
        />
        {error && <p className="mt-3 text-[14px] font-semibold text-danger">{error}</p>}
        <p className="mt-3 text-[13px] font-medium text-muted">체험 PIN 1234</p>

        <button type="submit" className="btn-primary btn-lg mt-6" disabled={pin.length !== 4}>
          확인
        </button>
        <Link to="/start" className="mt-3 inline-block px-4 py-2 text-[14px] font-semibold text-muted hover:text-ink">
          뒤로
        </Link>
      </form>
    </div>
  );
}
