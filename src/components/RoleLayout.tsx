import { useState, type ReactNode } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { getActiveChildMember, useAppState, verifyParentPin } from '../data/mockStore';
import { getPayoutBuckets } from '../data/mockStore';
import { getChildHeaderTitle } from '../lib/onboarding';
import { calcStudyStreak } from '../lib/insights';
import { AdSlot } from './AdSlot';
import { BottomNav } from './BottomNav';
import { DinoSilhouette, GongbuyongMascot } from './GongbuyongMascot';

/**
 * 자녀 레이아웃 — 하단 탭: 공부용 · 미션용 · 마이 (v2.0.7 홈 탭 제거)
 * 헤더 제목은 탭 이름 대신 풀네임을 보여 준다 — 공부용 `공부하면 용돈줌`, 미션용 `미션하면 용돈줌`.
 * 헤더의 아기 공룡은 얼굴만 있던 원형 아바타 대신 전신 PNG(머리·몸통·꼬리)를 그대로 보여 준다.
 * 공부 탭(/child/study)에는 광고 없음, 기록·용돈 화면에는 학습 문맥 광고(추적 없음)만 배치된다.
 */
export function ChildLayout() {
  const state = useAppState();
  const location = useLocation();
  const child = getActiveChildMember(state);
  const streak = calcStudyStreak(
    state.sessions.filter((s) => s.child_id === child.id),
    new Date(),
  );
  const sectionTitle = getChildHeaderTitle(location.pathname);

  return (
    <div className="min-h-[100dvh] bg-canvas">
      <header className="sticky top-0 z-20 border-b border-line/70 bg-canvas/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 px-5 py-1.5">
          <Link to="/child/study" className="flex min-w-0 items-center gap-2.5" aria-label="공부용으로">
            <DinoSilhouette />
            <div className="min-w-0 leading-tight">
              <div className="truncate text-[17px] font-extrabold tracking-[-0.03em] text-ink">{sectionTitle}</div>
              <div className="mt-0.5 truncate text-[12px] font-medium text-muted">
                {child?.display_name ?? '학생'} · {state.family.name}
              </div>
            </div>
          </Link>
          <div className="flex shrink-0 items-center gap-1">
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-[12px] font-bold leading-none text-subink"
              data-testid="streak-pill"
            >
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-mint" />
              <span className="num">{streak}일 연속</span>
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

      <main className="mx-auto max-w-3xl px-5 pb-32 pt-2 sm:pt-5">
        <Outlet />
      </main>

      <BottomNav role="child" />
    </div>
  );
}

/**
 * 부모 레이아웃 — 하단 탭: 정산서 · 규칙 · 용돈 내역 · 설정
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
  // v2.0.22 — 도착한 약속 변경 제안·기타 사진 인증도 정산서 알림에 포함
  const promisePendingCount =
    state.promiseChangeRequests.filter((r) => r.status === 'pending').length +
    state.choreProofs.filter((p) => p.status === 'pending' && p.photo_data_url).length;
  const reviewBadge = pendingReviewCount + bucketCount + promisePendingCount;

  return (
    <div className="min-h-[100dvh] bg-canvas">
      <header className="sticky top-0 z-20 border-b border-line/70 bg-canvas/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-5 py-2.5">
          <Link to="/parent/payouts" className="flex min-w-0 items-center gap-2.5">
            <DinoSilhouette />
            <div className="min-w-0 leading-tight">
              <div className="truncate text-[17px] font-extrabold tracking-[-0.03em] text-ink">공부하면 용돈줌</div>
              <div className="mt-0.5 truncate text-[12px] font-medium text-muted">
                {state.family.name} · 부모님
              </div>
            </div>
          </Link>
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="rounded-full border border-line bg-white px-3 py-1.5 text-[13px] font-semibold leading-none text-subink">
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

      <main className="mx-auto max-w-5xl px-5 pb-32 pt-4 sm:pt-5">
        <Outlet />
        <div className="mt-10">
          <AdSlot placement="parent-footer" />
        </div>
      </main>

      <BottomNav role="parent" badgeCounts={{ settlement: reviewBadge }} />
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
        <GongbuyongMascot variant="shield" className="mx-auto h-24 w-24" labelled />
        <h2 className="hero-title mt-4 text-[26px]">부모님 확인</h2>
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
