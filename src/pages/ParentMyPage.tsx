import { Link } from 'react-router-dom';
import { useAppState } from '../data/mockStore';

const PARENT_MY_MENU = [
  { to: '/parent/rules', label: '규칙', desc: '시급 · 주·월 상한 · 지급 주기', icon: '⚙️' },
  { to: '/parent/ledger', label: '공부 원장', desc: '승인·차감·송금 기록', icon: '📊' },
  { to: '/start', label: '역할 전환 · 로그인', desc: '부모님 · 학생 전환, 초대코드', icon: '🔁' },
];

/** /parent/my — 마이 탭 (규칙·원장 화면으로 이어지는 메뉴) */
export function ParentMyPage() {
  const state = useAppState();
  const parent = state.members.find((m) => m.role === 'parent');

  return (
    <div className="space-y-4">
      <section className="card card-pad flex items-center gap-4">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-mint-soft text-2xl">👩🏻</span>
        <div className="min-w-0">
          <h1 className="truncate text-xl font-extrabold tracking-tight text-ink">
            {parent?.display_name ?? '부모님'}님
          </h1>
          <p className="mt-0.5 text-xs text-muted">{state.family.name} · 부모님</p>
        </div>
      </section>

      <section className="card overflow-hidden">
        <ul className="divide-y divide-line">
          {PARENT_MY_MENU.map((item) => (
            <li key={item.to}>
              <Link
                to={item.to}
                className="flex min-h-[60px] items-center gap-3 px-4 py-3.5 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/60"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-mint-pale text-lg">
                  {item.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold text-ink">{item.label}</span>
                  <span className="block text-[11px] text-muted">{item.desc}</span>
                </span>
                <span aria-hidden="true" className="text-muted">
                  ›
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <p className="px-2 text-center text-[11px] text-muted">부모 화면은 PIN 재인증으로 보호돼요</p>
    </div>
  );
}
