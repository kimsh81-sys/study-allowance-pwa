import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAppState } from '../data/mockStore';
import { GongbuyongMascot } from '../components/GongbuyongMascot';
import { PrivacySheet } from '../components/PrivacySheet';
import { PRIVACY_COPY } from '../lib/privacyCopy';
import { APP_VERSION } from '../lib/version';

const CHILD_MY_MENU = [
  { to: '/child/records', label: '내 기록', desc: '공부 기록 · 화면 인증', icon: '📒' },
  { to: '/child/wallet', label: '내 용돈', desc: '확정 · 확인 대기 · 송금 내역', icon: '💰' },
  { to: '/start', label: '역할 전환 · 로그인', desc: '부모님 · 학생 전환, 초대코드', icon: '🔁' },
];

/** /child/my — 마이 탭 (기존 기록·용돈 화면으로 이어지는 메뉴) */
export function ChildMyPage() {
  const state = useAppState();
  const child = state.members.find((m) => m.role === 'child');
  const [privacyOpen, setPrivacyOpen] = useState(false);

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
                className="flex min-h-[68px] items-center gap-3.5 px-5 py-4 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-mint-pale text-[19px]">
                  {item.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-bold text-ink">{item.label}</span>
                  <span className="mt-0.5 block text-[13px] font-medium text-muted">{item.desc}</span>
                </span>
                <span aria-hidden="true" className="text-[20px] text-slate-400">
                  ›
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-[24px] bg-slate-50 px-5 py-4" data-testid="child-my-privacy">
        <h2 className="text-[15px] font-bold text-ink">카메라 개인정보 안내</h2>
        <p className="mt-1.5 text-[14px] font-medium leading-relaxed text-subink">{PRIVACY_COPY.childMySummary}</p>
        <div className="mt-2 flex items-center justify-between gap-3">
          <p className="text-[13px] font-medium text-muted">{PRIVACY_COPY.summaryLine}</p>
          <button
            type="button"
            onClick={() => setPrivacyOpen(true)}
            className="shrink-0 text-[14px] font-bold text-mint-dark"
          >
            자세히 ›
          </button>
        </div>
      </section>

      <PrivacySheet open={privacyOpen} onClose={() => setPrivacyOpen(false)} />

      <p className="pb-1 text-center text-[12px] font-medium text-muted" data-testid="app-version">
        {APP_VERSION}
      </p>
    </div>
  );
}
