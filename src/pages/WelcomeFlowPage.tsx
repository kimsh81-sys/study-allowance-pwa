import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { enterRole, useAppState } from '../data/mockStore';
import { dataBackend, supabase } from '../lib/supabaseClient';
import { GongbuyongMascot } from '../components/GongbuyongMascot';
import { RoleAvatar } from '../components/RoleAvatar';
import { FamilyInvitePanel } from '../components/FamilyInvitePanel';
import { FamilyMembersPanel } from '../components/FamilyMembersPanel';
import { resolveSelfMember } from '../lib/family';
import {
  LANGUAGE_OPTIONS,
  ROLE_OPTIONS,
  SOCIAL_PROVIDERS,
  completeOnboarding,
  getOnboardingCards,
  resolveSocialLoginAction,
  writeOnboardingState,
  type AppLanguage,
  type SocialProvider,
} from '../lib/onboarding';
import type { Role } from '../types/v18';

type Stage = 'login' | 'role' | 'onboarding' | 'family-invite' | 'family-members' | 'family-invite-target';

function BackIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 5 8 12l7 7" />
    </svg>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5 10 17.5 19 7.5" />
    </svg>
  );
}

/** 간편 로그인 브랜드 마크 — v2.0.6: 밋밋한 동일 흰 버튼 대신 각 서비스의 색 포인트를 살린다 */
function ProviderMark({ id }: { id: SocialProvider['id'] }) {
  if (id === 'google') {
    return (
      <span className="provider-mark flex h-8 w-8 items-center justify-center rounded-full bg-white">
        <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
          <path
            fill="#FFC107"
            d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"
          />
          <path
            fill="#FF3D00"
            d="m6.306 14.691 6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"
          />
          <path
            fill="#4CAF50"
            d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238A11.91 11.91 0 0 1 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"
          />
          <path
            fill="#1976D2"
            d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"
          />
        </svg>
      </span>
    );
  }
  if (id === 'naver') {
    return (
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#03C75A] text-[16px] font-black leading-none text-white">
        N
      </span>
    );
  }
  return (
    <span className="flex h-8 w-8 items-center justify-center">
      <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M12 4.2C7 4.2 3 7.3 3 11.2c0 2.5 1.6 4.7 4.1 6L6 20l3.7-2.1c.75.18 1.52.27 2.3.27 5 0 9-3.1 9-7.17S17 4.2 12 4.2z"
          fill="#191600"
        />
      </svg>
    </span>
  );
}

const PROVIDER_CLASS: Record<SocialProvider['id'], string> = {
  google: 'border-line bg-white text-ink shadow-[0_1px_2px_rgba(17,24,21,0.06)] hover:bg-slate-50',
  naver: 'border-[#03C75A]/35 bg-white text-ink shadow-[0_1px_2px_rgba(17,24,21,0.06)] hover:bg-slate-50',
  kakao: 'border-transparent bg-[#FEE500] text-[#191600] shadow-[0_1px_2px_rgba(17,24,21,0.08)] hover:brightness-[0.97]',
};

/**
 * 공부하면 용돈줌 시작 흐름 — 간편 로그인 → 역할 선택 → 온보딩 카드 → 홈 진입.
 * (v2.0.18: 첫 화면 스플래시는 App 의 SplashScreen 영상 오버레이가 세션당 1회 담당한다)
 * 완료 여부는 localStorage(onboarding.ts)에 남겨 재방문 사용자는 기존 시작 화면(StartPage)으로 이어진다.
 */
export function WelcomeFlowPage() {
  const navigate = useNavigate();
  const state = useAppState();
  const [stage, setStage] = useState<Stage>('login');
  const [role, setRole] = useState<Role | null>(null);
  const [cardIndex, setCardIndex] = useState(0);
  const [language, setLanguage] = useState<AppLanguage>('ko');
  const [inviteTarget, setInviteTarget] = useState<{ role: Role; memberId: string | null } | null>(null);
  const touchStartX = useRef<number | null>(null);

  const cards = role ? getOnboardingCards(role) : [];
  const currentCard = cards[cardIndex];

  // 온보딩 단계인데 카드가 없으면(비정상 상태) 역할 선택으로 복귀
  useEffect(() => {
    if (stage === 'onboarding' && cards.length === 0) setStage('role');
  }, [cards.length, stage]);

  const finish = useCallback(() => {
    const chosen: Role = role ?? 'child';
    completeOnboarding(chosen, { language });
    if (chosen === 'child') {
      enterRole('child');
      navigate('/child', { replace: true });
    } else {
      enterRole('parent');
      navigate('/parent/payouts', { replace: true });
    }
  }, [language, navigate, role]);

  // v2.0.21 — 온보딩 카드를 마치면(또는 건너뛰면) 가입 직후 가족 초대 화면으로 이어진다
  const goFamilyInvite = useCallback(() => {
    setStage('family-invite');
  }, []);

  const myName = role
    ? resolveSelfMember(state.members, role, state.activeChildId)?.display_name ?? (role === 'parent' ? '부모님' : '학생')
    : '';

  const goNextCard = useCallback(() => {
    if (cardIndex >= cards.length - 1) {
      goFamilyInvite();
      return;
    }
    setCardIndex(cardIndex + 1);
  }, [cardIndex, cards.length, goFamilyInvite]);

  const goPrevCard = useCallback(() => {
    setCardIndex((i) => Math.max(0, i - 1));
  }, []);

  const handleProvider = async (provider: SocialProvider) => {
    writeOnboardingState({ provider: provider.id, language });
    const action = resolveSocialLoginAction(provider, {
      oauthFlag: import.meta.env.VITE_SUPABASE_OAUTH,
      hasSupabaseClient: Boolean(supabase),
    });
    const oauthProvider = provider.id === 'google' || provider.id === 'kakao' ? provider.id : null;
    if (action === 'oauth' && supabase && oauthProvider) {
      try {
        const redirectTo = `${window.location.origin}${import.meta.env.BASE_URL}`;
        const { error } = await supabase.auth.signInWithOAuth({ provider: oauthProvider, options: { redirectTo } });
        if (!error) return; // OAuth 화면으로 이동
      } catch {
        // OAuth 연결 실패 시 체험 흐름으로 계속
      }
    }
    setStage('role');
  };

  const handleRoleNext = () => {
    if (!role) return;
    writeOnboardingState({ role, language });
    setCardIndex(0);
    setStage('onboarding');
  };

  // ── 1) 간편 로그인 ─────────────────────────────────────────
  if (stage === 'login') {
    return (
      <div className="min-h-[100dvh] bg-canvas">
        <div className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col px-6 pb-8 pt-5">
          <div className="flex justify-end">
            <div className="relative inline-flex items-center">
              <select
                aria-label="언어 선택"
                value={language}
                onChange={(e) => {
                  const next: AppLanguage = e.target.value === 'en' ? 'en' : 'ko';
                  setLanguage(next);
                  writeOnboardingState({ language: next });
                }}
                data-testid="language-select"
                className="appearance-none rounded-full border border-line bg-white py-2 pl-4 pr-8 text-[13px] font-semibold text-subink focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value} disabled={!opt.available}>
                    {opt.available ? opt.label : `${opt.label} (준비 중)`}
                  </option>
                ))}
              </select>
              <span aria-hidden="true" className="pointer-events-none absolute right-3 text-[10px] text-muted">
                ▼
              </span>
            </div>
          </div>

          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <div className="relative flex h-[200px] w-[200px] items-center justify-center">
              <span aria-hidden="true" className="absolute inset-0 rounded-full bg-mint-pale" />
              <span aria-hidden="true" className="absolute inset-5 rounded-full bg-mint-soft blur-2xl" />
              <GongbuyongMascot variant="reading" className="relative h-[172px] w-[172px]" labelled />
            </div>
            <p className="mt-5 inline-flex items-center rounded-full bg-mint-soft px-3.5 py-1.5 text-[13px] font-bold leading-none text-mint-dark">
              공부하면 용돈줌
            </p>
            <h1 className="hero-title mt-3">
              집중한 만큼,
              <br />
              바로 용돈으로
            </h1>
          </div>

          <div className="w-full pt-6">
            <p className="mb-3.5 text-center text-[15px] font-bold text-ink">간편하게 시작하기</p>
            <div className="space-y-3">
              {SOCIAL_PROVIDERS.map((provider) => (
                <button
                  key={provider.id}
                  type="button"
                  onClick={() => void handleProvider(provider)}
                  className={`flex min-h-[60px] w-full items-center justify-center gap-3 rounded-[20px] border px-5 py-3.5 text-[17px] font-bold transition active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50 ${PROVIDER_CLASS[provider.id]}`}
                  data-testid={`social-${provider.id}`}
                >
                  <ProviderMark id={provider.id} />
                  {provider.label}
                </button>
              ))}
            </div>

            <p className="mt-4 text-center">
              <Link
                to="/start/account"
                className="inline-block px-4 py-2 text-[14px] font-semibold text-subink underline decoration-slate-300 underline-offset-4 hover:text-ink"
                data-testid="existing-account-link"
              >
                이미 계정이 있어요? 로그인
              </Link>
            </p>
            {dataBackend === 'mock' && (
              <p className="mt-1 text-center text-[13px] font-medium text-muted">체험 모드에서는 바로 역할 선택으로 이어져요</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ── 3) 역할 선택 ───────────────────────────────────────────
  if (stage === 'role') {
    return (
      <div className="min-h-[100dvh] bg-canvas">
        <div className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col px-6 pb-8 pt-4">
          <div>
            <button
              type="button"
              onClick={() => setStage('login')}
              className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full text-ink hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
              aria-label="뒤로"
              data-testid="role-back"
            >
              <BackIcon />
            </button>
          </div>

          <header className="mt-5">
            <h1 className="hero-title text-[28px]">
              어떤 역할로
              <br />
              시작할까요?
            </h1>
          </header>

          <div className="mt-8 space-y-4" role="radiogroup" aria-label="역할 선택">
            {ROLE_OPTIONS.map((opt) => {
              const selected = role === opt.role;
              return (
                <button
                  key={opt.role}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setRole(opt.role)}
                  data-testid={`role-card-${opt.role}`}
                  className={`relative flex min-h-[168px] w-full flex-col items-center justify-center gap-1 rounded-[24px] border-2 px-6 py-7 text-center transition focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50 ${
                    selected
                      ? 'border-mint bg-mint-pale shadow-mint'
                      : 'border-line bg-white shadow-card hover:border-mint-line'
                  }`}
                >
                  <RoleAvatar role={opt.role} className="h-20 w-20" />
                  <span className="mt-3 text-[19px] font-extrabold tracking-[-0.02em] text-ink">{opt.title}</span>
                  <span className="mt-1 text-[14px] font-medium text-muted">{opt.desc}</span>
                  {selected && (
                    <span className="absolute right-5 top-5 flex h-7 w-7 items-center justify-center rounded-full bg-mint text-on-bright">
                      <CheckIcon className="h-4 w-4" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-auto pt-8">
            <button
              type="button"
              className="btn-primary btn-lg"
              disabled={!role}
              onClick={handleRoleNext}
              data-testid="role-next"
            >
              다음
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── 5) 가입 직후 가족 초대 화면 (v2.0.21) ───────────────────
  if (stage === 'family-invite') {
    return (
      <FamilyInvitePanel
        key="family-invite"
        myRole={role ?? 'child'}
        name={myName}
        onSkip={() => setStage('family-members')}
        onNext={() => setStage('family-members')}
      />
    );
  }

  // ── 5-b) 가족 구성 현황에서 `초대 링크 만들기`로 들어온 초대 화면 ──
  if (stage === 'family-invite-target' && inviteTarget) {
    return (
      <FamilyInvitePanel
        key={`family-invite-target-${inviteTarget.role}-${inviteTarget.memberId ?? 'any'}`}
        myRole={role ?? 'child'}
        name={myName}
        targetRole={inviteTarget.role}
        targetMemberId={inviteTarget.memberId}
        onSkip={() => setStage('family-members')}
        onNext={() => setStage('family-members')}
      />
    );
  }

  // ── 6) 가족 구성 현황 화면 (v2.0.21) ────────────────────────
  if (stage === 'family-members') {
    return (
      <FamilyMembersPanel
        viewerRole={role ?? 'child'}
        name={myName}
        onSkip={finish}
        onInvite={(targetRole, memberId) => {
          setInviteTarget({ role: targetRole, memberId });
          setStage('family-invite-target');
        }}
        footer={
          <button type="button" className="btn-primary btn-lg" onClick={finish} data-testid="family-members-done">
            시작하기
          </button>
        }
      />
    );
  }

  // ── 4) 온보딩 카드 (자녀 3장 / 부모 4장) ───────────────────
  if (!currentCard) return null;

  const isLast = cardIndex === cards.length - 1;

  return (
    <div className="min-h-[100dvh] bg-canvas">
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col px-6 pb-8 pt-5">
        <div className="flex items-center justify-between">
          <span className="chip bg-mint-soft text-mint-dark">
            <GongbuyongMascot variant="avatar" className="h-5 w-5" />
            공부용
          </span>
          <button
            type="button"
            onClick={goFamilyInvite}
            className="rounded-full px-3 py-2 text-[14px] font-semibold text-muted hover:text-subink focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
            data-testid="onboarding-skip"
          >
            건너뛰기
          </button>
        </div>

        <div
          className="flex flex-1 flex-col items-center justify-center py-8 text-center"
          onTouchStart={(e) => {
            touchStartX.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            const start = touchStartX.current;
            touchStartX.current = null;
            if (start == null) return;
            const dx = (e.changedTouches[0]?.clientX ?? start) - start;
            if (dx < -40) goNextCard();
            else if (dx > 40) goPrevCard();
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') goNextCard();
            if (e.key === 'ArrowLeft') goPrevCard();
          }}
          tabIndex={0}
          role="group"
          aria-roledescription="온보딩 카드"
          aria-label={`${cardIndex + 1} / ${cards.length}`}
          data-testid="onboarding-card"
        >
          <div key={currentCard.id} className="flex flex-col items-center" data-testid={`onboarding-${currentCard.id}`}>
            <div className="flex h-60 w-60 items-center justify-center rounded-full bg-mint-pale sm:h-72 sm:w-72">
              <GongbuyongMascot variant={currentCard.mascot} className="h-48 w-48 sm:h-56 sm:w-56" labelled />
            </div>
            <h1 className="mt-9 max-w-[19rem] text-[26px] font-extrabold leading-[1.25] tracking-[-0.03em] text-ink">
              {currentCard.title}
            </h1>
            <p className="mt-3 max-w-[18rem] text-[15px] font-medium leading-relaxed text-muted">{currentCard.body}</p>
          </div>
        </div>

        <div className="flex items-center justify-center gap-2" role="tablist" aria-label="온보딩 카드 위치">
          {cards.map((card, i) => (
            <button
              key={card.id}
              type="button"
              role="tab"
              aria-selected={i === cardIndex}
              aria-label={`${i + 1}번째 카드`}
              onClick={() => setCardIndex(i)}
              className={`h-2 rounded-full transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50 ${
                i === cardIndex ? 'w-6 bg-mint' : 'w-2 bg-slate-300'
              }`}
              data-testid={`onboarding-dot-${i}`}
            />
          ))}
        </div>

        <button type="button" className="btn-primary btn-lg mt-6" onClick={goNextCard} data-testid="onboarding-next">
          {isLast ? '시작하기' : '다음'}
        </button>
      </div>
    </div>
  );
}
