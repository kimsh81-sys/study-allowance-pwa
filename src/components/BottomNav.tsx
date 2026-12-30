import { NavLink, useLocation } from 'react-router-dom';
import { getBottomNavItems, isBottomNavActive, type BottomNavItem, type BottomNavKey } from '../lib/onboarding';
import type { Role } from '../types/v18';

function NavIcon({ name }: { name: BottomNavKey }) {
  const common = {
    width: 24,
    height: 24,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.9,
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
          <path d="M12 6.6C10.4 5.4 8.3 4.8 5.4 4.8v12.4c2.9 0 5 .6 6.6 1.8 1.6-1.2 3.7-1.8 6.6-1.8V4.8c-2.9 0-5 .6-6.6 1.8z" />
          <path d="M12 6.6V19" />
        </svg>
      );
    case 'mission':
      return (
        <svg {...common}>
          <rect x="5" y="4.6" width="14" height="15.8" rx="2.6" />
          <path d="m8.6 12.3 2.3 2.3 4.5-4.7" />
        </svg>
      );
    case 'my':
      return (
        <svg {...common}>
          <circle cx="12" cy="8.2" r="3.4" />
          <path d="M5 19.4c.8-3.4 3.5-5 7-5s6.2 1.6 7 5" />
        </svg>
      );
    case 'settlement':
      return (
        <svg {...common}>
          <rect x="5" y="3.8" width="14" height="16.4" rx="2.4" />
          <path d="M8.6 8.4h6.8M8.6 12h6.8M8.6 15.6h3.8" />
        </svg>
      );
    case 'rules':
      return (
        <svg {...common}>
          <path d="M4.5 7.5h9M17.5 7.5h2M4.5 16.5h2M10.5 16.5h9" />
          <circle cx="15.5" cy="7.5" r="2" />
          <circle cx="8.5" cy="16.5" r="2" />
        </svg>
      );
    case 'ledger':
      return (
        <svg {...common}>
          <path d="M6 3.8h12v15.4l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4-2 1.4z" />
          <path d="M9 8.2h6M9 11.8h6" />
        </svg>
      );
    case 'settings':
    default:
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3" />
          <path d="M12 3.8v2.2M12 18v2.2M4.9 7.9l1.9 1.1M17.2 15l1.9 1.1M4.9 16.1l1.9-1.1M17.2 9l1.9-1.1" />
        </svg>
      );
  }
}

function navClass(active: boolean): string {
  return `relative flex min-h-[62px] flex-col items-center justify-center gap-1.5 py-2 text-[12px] leading-none transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50 ${
    active ? 'font-bold text-mint-dark' : 'font-semibold text-muted hover:text-subink'
  }`;
}

/**
 * 공부하면 용돈줌 하단 내비게이션
 * — 자녀: 홈 · 공부용 · 미션용 · 마이 / 부모: 정산서 · 규칙 · 미션용 · 영수증 · 설정
 * 기존 라우트(/child/records·wallet)는 마이 아래로 이어진다.
 * v2.0.4 — 부모 미션용 탭이 5번째로 늘어 390px 폭에서도 글자가 겹치지 않게 칸·글자 크기를 맞췄다.
 */
export function BottomNav({
  role,
  badgeCounts,
}: {
  role: Role;
  /** 탭 알림 개수 (예: 부모 정산서의 확인 필요·송금 대기 건수) */
  badgeCounts?: Partial<Record<BottomNavKey, number>>;
}) {
  const location = useLocation();
  const items: BottomNavItem[] = getBottomNavItems(role);
  const maxW = role === 'parent' ? 'max-w-5xl' : 'max-w-3xl';
  const cols = items.length >= 5 ? 'grid-cols-5 px-1.5' : 'grid-cols-4 px-3';
  const labelSize = items.length >= 5 ? 'text-[11.5px]' : 'text-[12px]';

  return (
    <nav
      aria-label="하단 메뉴"
      data-testid="bottom-nav"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-canvas/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <div className={`mx-auto grid ${maxW} ${cols}`}>
        {items.map((item) => {
          const active = isBottomNavActive(item, location.pathname, role);
          const count = badgeCounts?.[item.key] ?? 0;
          return (
            <NavLink
              key={item.key}
              to={item.href}
              end={item.key === 'home'}
              className={`${navClass(active)} ${labelSize} whitespace-nowrap`}
              data-testid={`nav-${item.key}`}
              aria-current={active ? 'page' : undefined}
            >
              <span className="relative flex items-center justify-center">
                <NavIcon name={item.key} />
                {count > 0 && (
                  <span className="num absolute -right-4 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-warn px-1 text-[10px] font-bold leading-none text-white">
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
  );
}
