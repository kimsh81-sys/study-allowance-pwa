import { Link } from 'react-router-dom';
import { getActiveChildMember, useAppState } from '../data/mockStore';
import { GongbuyongMascot } from '../components/GongbuyongMascot';
import { APP_VERSION } from '../lib/version';

const CHILD_MY_MENU = [
  { to: '/child/quotes', label: '좋아요한 글귀', desc: '하트 누른 한 줄 모아보기', icon: '❤️' },
  { to: '/family', label: '가족 관리', desc: '가족 구성 · 초대 · 삭제', icon: '👨‍👩‍👧‍👦' },
  { to: '/child/records', label: '내 기록', desc: '공부 기록 · 화면 인증', icon: '📒' },
  { to: '/child/wallet', label: '내 용돈', desc: '확정 · 확인 대기 · 송금 내역', icon: '💰' },
  { to: '/start', label: '역할 전환 · 로그인', desc: '부모님 · 학생 전환, 초대코드', icon: '🔁' },
];

/** /child/my — 마이 탭 (기존 기록·용돈 화면으로 이어지는 메뉴) */
export function ChildMyPage() {
  const state = useAppState();
  const child = getActiveChildMember(state);

  return (
    <div className="space-y-5">
      <section className="flex items-center gap-4 px-1 pt-1">
        <GongbuyongMascot variant="avatar" className="h-16 w-16 shrink-0" labelled />
        <div className="min-w-0">
          <h1 className="truncate text-[24px] font-extrabold tracking-[-0.02em] text-ink">
            {child?.display_name ?? '학생'}님
          </h1>
          <p className="mt-1 text-[14px] font-medium text-muted">{state.family.name} · 학생</p>
        </div>
      </section>

      <section className="card overflow-hidden">
        <ul className="divide-y divide-line">
          {CHILD_MY_MENU.map((item) => (
            <li key={item.to}>
              <Link
                to={item.to}
                data-testid={item.to === '/child/quotes' ? 'my-quotes-link' : undefined}
                className="flex min-h-[68px] items-center gap-3.5 px-5 py-4 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-mint-pale text-[19px]">
                  {item.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-bold text-ink">{item.label}</span>
                  <span className="mt-0.5 block text-[13px] font-medium text-muted">{item.desc}</span>
                </span>
                <span aria-hidden="true" className="text-[20px] text-muted">
                  ›
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <p className="pb-1 text-center text-[12px] font-medium text-muted" data-testid="app-version">
        {APP_VERSION}
      </p>
    </div>
  );
}
