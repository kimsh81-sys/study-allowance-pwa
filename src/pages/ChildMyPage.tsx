import { Link } from 'react-router-dom';
import { useAppState } from '../data/mockStore';
import { GongbuyongAvatar } from '../components/GongbuyongMascot';
import { PRIVACY_COPY } from '../lib/privacyCopy';

const CHILD_MY_MENU = [
  { to: '/child/records', label: '내 기록', desc: '공부 기록 · 화면 인증', icon: '📒' },
  { to: '/child/wallet', label: '내 용돈', desc: '확정 · 확인 대기 · 송금 내역', icon: '💰' },
  { to: '/start', label: '역할 전환 · 로그인', desc: '부모님 · 학생 전환, 초대코드', icon: '🔁' },
];

/** /child/my — 마이 탭 (기존 기록·용돈 화면으로 이어지는 메뉴) */
export function ChildMyPage() {
  const state = useAppState();
  const child = state.members.find((m) => m.role === 'child');

  return (
    <div className="space-y-4">
      <section className="card card-pad flex items-center gap-4">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-mint-soft">
          <GongbuyongAvatar className="h-12 w-12" />
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-xl font-extrabold tracking-tight text-ink">
            {child?.display_name ?? '학생'}님
          </h1>
          <p className="mt-0.5 text-xs text-muted">{state.family.name} · 학생</p>
        </div>
      </section>

      <section className="card overflow-hidden">
        <ul className="divide-y divide-line">
          {CHILD_MY_MENU.map((item) => (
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
      <section className="card card-pad space-y-1.5" data-testid="child-my-privacy">
        <h2 className="section-title">카메라 개인정보 안내</h2>
        <p className="text-[11px] leading-relaxed text-subink">{PRIVACY_COPY.childMySummary}</p>
        <p className="text-[11px] leading-relaxed text-subink">{PRIVACY_COPY.childMySummary2}</p>
        <p className="text-[11px] leading-relaxed text-muted">{PRIVACY_COPY.snapshotConsentNote}</p>
      </section>
    </div>
  );
}
