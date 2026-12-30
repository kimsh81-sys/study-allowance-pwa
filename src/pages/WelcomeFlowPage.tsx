import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { enterRole } from '../data/mockStore';
import { dataBackend, supabase } from '../lib/supabaseClient';
import { GongbuyongAvatar, GongbuyongMascot } from '../components/GongbuyongMascot';
import { RoleAvatar } from '../components/RoleAvatar';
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
import { PRIVACY_COPY } from '../lib/privacyCopy';
import type { Role } from '../types/v18';

type Stage = 'splash' | 'login' | 'role' | 'onboarding';

const SPLASH_MS = 1700;

function BackIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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

function ProviderMark({ id }: { id: SocialProvider['id'] }) {
  if (id === 'google') {
    return (
      <span className="provider-mark flex h-6 w-6 items-center justify-center rounded-full bg-white text-[14px] font-black leading-none text-[#4285F4]">
        G
      </span>
    );
  }
  if (id === 'naver') {
    return (
      <span className="provider-mark flex h-6 w-6 items-center justify-center rounded-md bg-white text-[14px] font-black leading-none text-[#03C75A]">
        N
      </span>
    );
  }
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 4.2C7 4.2 3 7.3 3 11.2c0 2.5 1.6 4.7 4.1 6L6 20l3.7-2.1c.75.18 1.52.27 2.3.27 5 0 9-3.1 9-7.17S17 4.2 12 4.2z"
        fill="#3C1E1E"
      />
    </svg>
  );
}

const PROVIDER_CLASS: Record<SocialProvider['id'], string> = {
  google: 'bg-[#4285F4] text-white hover:bg-[#3B79DE]',
  naver: 'bg-[#03C75A] text-white hover:bg-[#02B351]',
  kakao: 'bg-[#FEE500] text-[#3C1E1E] hover:bg-[#F5DC00]',
};

/**
 * 공부용 시작 흐름 — 스플래시 → 간편 로그인 → 역할 선택 → 온보딩 카드(자녀 3장 / 부모 4장) → 홈 진입.
 * 완료 여부는 localStorage(onboarding.ts)에 남겨 재방문 사용자는 기존 시작 화면(StartPage)으로 이어진다.
 * Supabase Auth 가 설정된 배포에서는 Google·카카오 버튼이 OAuth 로 연결되고,
 * 체험 모드(또는 네이버)에서는 기존 mock/초대 흐름으로 이어진다.
 */
export function WelcomeFlowPage() {
  const navigate = useNavigate();
  const [stage, setStage] = useState<Stage>('splash');
  const [role, setRole] = useState<Role | null>(null);
  const [cardIndex, setCardIndex] = useState(0);
  const [language, setLanguage] = useState<AppLanguage>('ko');
  const touchStartX = useRef<number | null>(null);

  // 스플래시 자동 전환 (탭하면 바로 넘어감)
  useEffect(() => {
    if (stage !== 'splash') return;
    const id = window.setTimeout(() => setStage('login'), SPLASH_MS);
    return () => window.clearTimeout(id);
  }, [stage]);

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

  const goNextCard = useCallback(() => {
    if (cardIndex >= cards.length - 1) {
      finish();
      return;
    }
    setCardIndex(cardIndex + 1);
  }, [cardIndex, cards.length, finish]);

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

  // ── 1) 스플래시 ────────────────────────────────────────────
  if (stage === 'splash') {
    return (
      <div className="min-h-[100dvh] bg-canvas" data-testid="splash">
        <div className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col items-center px-6 pb-10 pt-16 text-center">
          <h1 className="text-[40px] font-extrabold leading-[1.15] tracking-tight text-ink">
            공부하면
            <br />
            용돈줌
          </h1>
          <div className="mt-2 flex flex-1 items-center justify-center">
            <GongbuyongMascot variant="reading" className="h-64 w-64 sm:h-72 sm:w-72" labelled />
          </div>
          <div className="relative text-3xl font-extrabold tracking-tight text-ink">
            공부용
            <span aria-hidden="true" className="absolute -right-5 -top-2 text-mint">
              ✦
            </span>
          </div>
          <button
            type="button"
            onClick={() => setStage('login')}
            className="mt-5 rounded-full px-3 py-1.5 text-[11px] font-semibold text-muted hover:text-subink focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/60"
            aria-label="공부하면 용돈줌 시작 화면 넘기기"
          >
            탭해서 시작
          </button>
        </div>
      </div>
    );
  }

  // ── 2) 간편 로그인 ─────────────────────────────────────────
  if (stage === 'login') {
    return (
      <div className="min-h-[100dvh] bg-canvas">
        <div className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col px-6 pb-10 pt-5">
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
                className="appearance-none rounded-full border border-line bg-white py-1.5 pl-3 pr-7 text-xs font-semibold text-subink shadow-card focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/60"
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value} disabled={!opt.available}>
                    {opt.available ? opt.label : `${opt.label} (준비 중)`}
                  </option>
                ))}
              </select>
              <span aria-hidden="true" className="pointer-events-none absolute right-2.5 text-[9px] text-muted">
                ▼
              </span>
            </div>
          </div>

          <div className="mt-10 flex flex-col items-center text-center">
            <div className="flex h-24 w-24 items-center justify-center rounded-full bg-mint-soft">
              <GongbuyongAvatar className="h-20 w-20" />
            </div>
            <h1 className="mt-5 text-2xl font-extrabold leading-snug tracking-tight text-ink">
              공부하면 용돈 받는,
              <br />
              <span className="text-okay">공부용!</span>
            </h1>
            <p className="mt-2 text-sm text-subink">간편하게 시작해요</p>
          </div>

          <div className="mt-auto w-full space-y-2.5 pt-10">
            {SOCIAL_PROVIDERS.map((provider) => (
              <button
                key={provider.id}
                type="button"
                onClick={() => void handleProvider(provider)}
                className={`flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-2xl px-4 py-3.5 text-sm font-bold shadow-card transition active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/60 ${PROVIDER_CLASS[provider.id]}`}
                data-testid={`social-${provider.id}`}
              >
                <ProviderMark id={provider.id} />
                {provider.label}
              </button>
            ))}
            <p className="pt-2 text-center">
              <Link
                to="/start/account"
                className="text-xs font-medium text-subink underline decoration-line underline-offset-4 hover:text-ink"
                data-testid="existing-account-link"
              >
                이미 계정이 있어요? 로그인
              </Link>
            </p>
            {dataBackend === 'mock' && (
              <p className="text-center text-[11px] text-muted">체험 모드에서는 바로 역할 선택으로 이어져요</p>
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
        <div className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col px-5 pb-8 pt-5">
          <div>
            <button
              type="button"
              onClick={() => setStage('login')}
              className="-ml-1 flex h-11 w-11 items-center justify-center rounded-full text-ink hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/60"
              aria-label="뒤로"
              data-testid="role-back"
            >
              <BackIcon />
            </button>
          </div>

          <header className="mt-3 text-center">
            <h1 className="text-[22px] font-extrabold tracking-tight text-ink">어떤 역할로 시작할까요?</h1>
            <p className="mt-1.5 text-sm text-subink">나에게 맞는 역할을 선택해 주세요</p>
          </header>

          <div className="mt-7 space-y-3" role="radiogroup" aria-label="역할 선택">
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
                  className={`relative flex min-h-[148px] w-full flex-col items-center justify-center gap-1 rounded-3xl border-2 px-5 py-6 text-center transition focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/60 ${
                    selected
                      ? 'border-okay bg-mint-pale shadow-mint ring-4 ring-mint/15'
                      : 'border-line bg-white shadow-card hover:border-mint-line'
                  }`}
                >
                  <RoleAvatar role={opt.role} className="h-16 w-16" />
                  <span className="mt-2 text-base font-extrabold text-ink">{opt.title}</span>
                  <span className="text-xs text-muted">{opt.desc}</span>
                  {selected && (
                    <span className="absolute right-4 top-4 flex h-6 w-6 items-center justify-center rounded-full bg-okay text-white">
                      <CheckIcon className="h-3.5 w-3.5" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-auto pt-8">
            <button
              type="button"
              className="btn-primary min-h-[52px] w-full !py-3.5 !text-base"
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

  // ── 4) 온보딩 카드 (자녀 3장 / 부모 4장) ───────────────────
  if (!currentCard) return null;

  const isLast = cardIndex === cards.length - 1;

  return (
    <div className="min-h-[100dvh] bg-canvas">
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col px-5 pb-8 pt-5">
        <div className="flex items-center justify-between">
          <span className="chip bg-mint-soft text-mint-dark">
            <GongbuyongAvatar className="h-4 w-4" />
            공부용
          </span>
          <button
            type="button"
            onClick={finish}
            className="rounded-full px-3 py-1.5 text-xs font-semibold text-muted hover:text-subink focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/60"
            data-testid="onboarding-skip"
          >
            건너뛰기
          </button>
        </div>

        <div
          className="flex flex-1 flex-col items-center justify-center py-6 text-center"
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
          <div
            key={currentCard.id}
            className="flex flex-col items-center"
            data-testid={`onboarding-${currentCard.id}`}
          >
            <div className="flex h-56 w-56 items-center justify-center rounded-full bg-mint-pale sm:h-64 sm:w-64">
              <GongbuyongMascot variant={currentCard.mascot} className="h-48 w-48 sm:h-56 sm:w-56" labelled />
            </div>
            <h1 className="mt-6 text-[22px] font-extrabold leading-snug tracking-tight text-ink">{currentCard.title}</h1>
            <p className="mt-2 max-w-[17rem] text-sm leading-relaxed text-subink">{currentCard.body}</p>
            {currentCard.id === 'child-3' && (
              <p className="mt-2 max-w-[17rem] text-[11px] leading-relaxed text-muted" data-testid="onboarding-privacy-note">
                {PRIVACY_COPY.onboardingChildNote}
              </p>
            )}
            {currentCard.id === 'parent-4' && (
              <p className="mt-2 max-w-[17rem] text-[11px] leading-relaxed text-muted" data-testid="onboarding-privacy-note">
                {PRIVACY_COPY.onboardingParentNote}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center justify-center gap-1.5" role="tablist" aria-label="온보딩 카드 위치">
          {cards.map((card, i) => (
            <button
              key={card.id}
              type="button"
              role="tab"
              aria-selected={i === cardIndex}
              aria-label={`${i + 1}번째 카드`}
              onClick={() => setCardIndex(i)}
              className={`h-1.5 rounded-full transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/60 ${
                i === cardIndex ? 'w-5 bg-okay' : 'w-1.5 bg-line'
              }`}
              data-testid={`onboarding-dot-${i}`}
            />
          ))}
        </div>

        <button
          type="button"
          className="btn-primary mt-5 min-h-[52px] w-full !py-3.5 !text-base"
          onClick={goNextCard}
          data-testid="onboarding-next"
        >
          {isLast ? '시작하기' : '다음'}
        </button>
      </div>
    </div>
  );
}
