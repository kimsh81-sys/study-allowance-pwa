import { useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAppState, verifyParentPin } from '../data/mockStore';
import { getPayoutBuckets } from '../data/mockStore';
import { AdSlot } from './AdSlot';

function navClass(isActive: boolean): string {
  return `relative flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-semibold transition-colors ${
    isActive ? 'text-info' : 'text-muted hover:text-subink'
  }`;
}

function NavBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="num absolute right-[calc(50%-22px)] top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">
      {count > 9 ? '9+' : count}
    </span>
  );
}

/** 자녀 3탭: 공부 · 기록 · 용돈 (공부 탭은 광고 없음, 나머지는 문맥 광고) */
export function ChildLayout() {
  const state = useAppState();
  const child = state.members.find((m) => m.role === 'child');
  return (
    <div className="min-h-[100dvh] bg-canvas">
      <header className="sticky top-0 z-20 border-b border-line bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 px-4 py-2.5">
          <Link to="/child" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-okay text-base font-extrabold text-white">
              ₩
            </span>
            <div className="leading-tight">
              <div className="text-sm font-extrabold tracking-tight text-ink">공부하면 용돈줌</div>
              <div className="text-[11px] text-muted">{state.family.name}</div>
            </div>
          </Link>
          <div className="flex items-center gap-2">
            <span className="chip bg-okay-soft text-okay-dark">{child?.display_name ?? '학생'}</span>
            <Link to="/start" className="btn-ghost !px-2.5 !py-1.5 !text-[11px]">
              전환
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pb-28 pt-4 sm:pt-5">
        <Outlet />
        <p className="mt-6 text-center text-[11px] text-muted">부모님도 같은 기록을 봐요</p>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 backdrop-blur">
        <div className="mx-auto grid max-w-3xl grid-cols-3">
          <NavLink to="/child/study" className={({ isActive }) => navClass(isActive)}>
            <span aria-hidden="true" className="text-lg leading-none">
              ✏️
            </span>
            공부
          </NavLink>
          <NavLink to="/child/records" className={({ isActive }) => navClass(isActive)}>
            <span aria-hidden="true" className="text-lg leading-none">
              📒
            </span>
            기록
          </NavLink>
          <NavLink to="/child/wallet" className={({ isActive }) => navClass(isActive)}>
            <span aria-hidden="true" className="text-lg leading-none">
              💰
            </span>
            용돈
          </NavLink>
        </div>
      </nav>
    </div>
  );
}

/** 부모 3탭: 송금 · 원장 · 규칙 (광고 슬롯은 부모 화면 전용) */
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
      <header className="sticky top-0 z-20 border-b border-line bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-2.5">
          <Link to="/parent/payouts" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-info text-base font-extrabold text-white">
              ₩
            </span>
            <div className="leading-tight">
              <div className="text-sm font-extrabold tracking-tight text-ink">공부하면 용돈줌</div>
              <div className="text-[11px] text-muted">{state.family.name}</div>
            </div>
          </Link>
          <div className="flex items-center gap-2">
            <span className="chip bg-info-soft text-blue-800">{parent?.display_name ?? '부모'}</span>
            <Link to="/start" className="btn-ghost !px-2.5 !py-1.5 !text-[11px]">
              전환
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-32 pt-4 sm:pt-5">
        <Outlet />
        <div className="mt-6">
          <AdSlot placement="parent-footer" />
        </div>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 backdrop-blur">
        <div className="mx-auto grid max-w-5xl grid-cols-3">
          <NavLink to="/parent/payouts" className={({ isActive }) => navClass(isActive)}>
            <span aria-hidden="true" className="text-lg leading-none">
              📮
            </span>
            송금
            <NavBadge count={reviewBadge} />
          </NavLink>
          <NavLink to="/parent/ledger" className={({ isActive }) => navClass(isActive)}>
            <span aria-hidden="true" className="text-lg leading-none">
              📊
            </span>
            원장
          </NavLink>
          <NavLink to="/parent/rules" className={({ isActive }) => navClass(isActive)}>
            <span aria-hidden="true" className="text-lg leading-none">
              ⚙️
            </span>
            규칙
          </NavLink>
        </div>
      </nav>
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
    <div className="flex min-h-[100dvh] items-center justify-center bg-canvas p-4">
      <form className="card card-pad w-full max-w-sm" onSubmit={submit}>
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-info-soft text-lg">🔒</span>
          <h2 className="text-base font-bold text-ink">부모 PIN</h2>
        </div>
        <label className="label mt-4" htmlFor="gate-pin">
          PIN 4자리
        </label>
        <input
          id="gate-pin"
          className="input num text-center text-lg tracking-[0.5em]"
          type="password"
          inputMode="numeric"
          maxLength={4}
          autoFocus
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
          placeholder="••••"
        />
        {error && <p className="mt-2 text-xs font-medium text-danger">{error}</p>}
        <p className="mt-2 text-[11px] text-muted">체험 PIN 1234</p>
        <div className="mt-4 flex justify-end gap-2">
          <Link to="/start" className="btn-soft !text-xs">
            뒤로
          </Link>
          <button type="submit" className="btn-blue !text-xs" disabled={pin.length !== 4}>
            확인
          </button>
        </div>
      </form>
    </div>
  );
}
