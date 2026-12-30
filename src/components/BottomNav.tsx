import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  EXERCISE_COMING_SOON,
  getBottomNavItems,
  isBottomNavActive,
  type BottomNavItem,
  type BottomNavKey,
} from '../lib/onboarding';
import type { Role } from '../types/v18';
import { GongbuyongMascot } from './GongbuyongMascot';

function NavIcon({ name }: { name: BottomNavKey }) {
  const stroke = 'currentColor';
  const common = {
    width: 24,
    height: 24,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke,
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  switch (name) {
    case 'home':
      return (
        <svg {...common}>
          <path d="M3.8 11.4 12 4.4l8.2 7" />
          <path d="M6.1 10.2v8.4a1 1 0 0 0 1 1h9.8a1 1 0 0 0 1-1v-8.4" />
          <path d="M10 19.6v-4.7h4v4.7" />
        </svg>
      );
    case 'study':
      return (
        <svg {...common}>
          <path d="M5.2 6a1.6 1.6 0 0 1 1.6-1.6h11v13.9h-11A1.6 1.6 0 0 0 5.2 19.9z" />
          <path d="M5.2 19.9A1.6 1.6 0 0 1 6.8 18.3h11v2.1h-11A1.6 1.6 0 0 1 5.2 19.9z" />
          <path d="M9.4 8.3h4.6" />
        </svg>
      );
    case 'exercise':
      return (
        <svg {...common}>
          <path d="M6.8 8.2v7.6M4 10v4M17.2 8.2v7.6M20 10v4M6.8 12h10.4" />
        </svg>
      );
    case 'my':
    default:
      return (
        <svg {...common}>
          <circle cx="12" cy="8.2" r="3.4" />
          <path d="M5 19.4c.8-3.4 3.5-5 7-5s6.2 1.6 7 5" />
        </svg>
      );
  }
}

function navClass(active: boolean, comingSoon: boolean): string {
  return `relative flex min-h-[62px] flex-col items-center justify-center gap-1 py-2 text-[12px] font-semibold leading-none transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50 ${
    active ? 'text-mint-dark' : comingSoon ? 'text-slate-400' : 'text-muted hover:text-subink'
  }`;
}

/**
 * 공부하면 용돈줌 하단 내비게이션 — 홈 · 공부용 · 운동용(곧 오픈) · 마이
 * 기존 라우트(/child/records·wallet, /parent/ledger·rules)는 마이·공부용 아래로 이어진다.
 */
export function BottomNav({
  role,
  badgeCounts,
}: {
  role: Role;
  /** 탭 알림 개수 (예: 부모 홈의 확인 필요·송금 대기 건수) */
  badgeCounts?: Partial<Record<BottomNavKey, number>>;
}) {
  const location = useLocation();
  const [sheetOpen, setSheetOpen] = useState(false);
  const items: BottomNavItem[] = getBottomNavItems(role);
  const maxW = role === 'parent' ? 'max-w-5xl' : 'max-w-3xl';

  return (
    <>
      <nav
        aria-label="하단 메뉴"
        data-testid="bottom-nav"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
      >
        <div className={`mx-auto grid ${maxW} grid-cols-4 px-2`}>
          {items.map((item) => {
            const active = isBottomNavActive(item, location.pathname, role);
            if (item.comingSoon || !item.href) {
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setSheetOpen(true)}
                  className={navClass(false, true)}
                  data-testid={`nav-${item.key}`}
                  aria-haspopup="dialog"
                >
                  {item.badge && (
                    <span className="absolute right-3 top-1.5 whitespace-nowrap rounded-full bg-slate-100 px-1.5 py-[3px] text-[9px] font-bold leading-none text-muted">
                      {item.badge}
                    </span>
                  )}
                  <span className="relative flex items-center justify-center">
                    <NavIcon name={item.key} />
                  </span>
                  {item.label}
                </button>
              );
            }
            const count = badgeCounts?.[item.key] ?? 0;
            return (
              <NavLink
                key={item.key}
                to={item.href}
                end={item.key === 'home'}
                className={navClass(active, false)}
                data-testid={`nav-${item.key}`}
                aria-current={active ? 'page' : undefined}
              >
                <span className="relative flex items-center justify-center">
                  <NavIcon name={item.key} />
                  {count > 0 && (
                    <span className="num absolute -right-4 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold leading-none text-white">
                      {count > 9 ? '9+' : count}
                    </span>
                  )}
                </span>
                {item.label}
              </NavLink>
            );
          })}
        </div>
      </nav>

      {sheetOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="exercise-coming-soon-title"
        >
          <button type="button" aria-label="닫기" className="absolute inset-0 bg-ink/40" onClick={() => setSheetOpen(false)} />
          <div
            data-testid="exercise-coming-soon"
            className="relative w-full max-w-md rounded-t-[28px] border border-line bg-white px-6 pb-8 pt-7 shadow-card"
          >
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-mint-pale">
              <GongbuyongMascot variant="goal" className="h-14 w-14" />
            </div>
            <h2
              id="exercise-coming-soon-title"
              className="mt-4 text-center text-[22px] font-extrabold tracking-[-0.02em] text-ink"
            >
              {EXERCISE_COMING_SOON.title}
            </h2>
            <p className="mt-2 text-center text-[15px] font-medium leading-relaxed text-muted">
              {EXERCISE_COMING_SOON.body}
            </p>
            <button type="button" className="btn-primary btn-lg mt-6" onClick={() => setSheetOpen(false)}>
              {EXERCISE_COMING_SOON.confirm}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
