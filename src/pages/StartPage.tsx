import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  createInvite,
  enterRole,
  lockParent,
  redeemInvite,
  resetDemoData,
  useAppState,
  verifyParentPin,
} from '../data/mockStore';
import { dataBackend } from '../lib/supabaseClient';
import { formatKoreanDateTime } from '../lib/format';
import { completeOnboarding } from '../lib/onboarding';
import { PRIVACY_COPY } from '../lib/privacyCopy';
import { GongbuyongAvatar } from '../components/GongbuyongMascot';
import { PrivacySheet } from '../components/PrivacySheet';
import { RoleAvatar } from '../components/RoleAvatar';
import type { FamilyInvite, Role } from '../types/v18';

type InviteTab = 'join' | 'create';

interface StartPageProps {
  /** 온보딩 다시 보기 콜백 — 넘기면 하단에 '온보딩 다시 보기' 버튼을 보여준다 */
  onReplayOnboarding?: () => void;
}

function BackIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 5 8 12l7 7" />
    </svg>
  );
}

export function StartPage({ onReplayOnboarding }: StartPageProps = {}) {
  const state = useAppState();
  const navigate = useNavigate();
  const [view, setView] = useState<'home' | 'invite'>('home');
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [showPin, setShowPin] = useState(false);
  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  const [inviteTab, setInviteTab] = useState<InviteTab>('join');
  const [joinRole, setJoinRole] = useState<Role>('child');
  const [joinName, setJoinName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [joinMessage, setJoinMessage] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [createdInvite, setCreatedInvite] = useState<FamilyInvite | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [resetDone, setResetDone] = useState(false);

  useEffect(() => {
    lockParent();
  }, []);

  const activeInvites = useMemo(
    () => state.invites.filter((i) => !i.used_at && new Date(i.expires_at).getTime() > Date.now()),
    [state.invites],
  );

  const handleParentClick = () => {
    if (state.parentUnlockedAt) {
      completeOnboarding('parent');
      enterRole('parent');
      navigate('/parent/payouts');
      return;
    }
    setPin('');
    setPinError(null);
    setShowPin(true);
  };

  const handleChildClick = () => {
    completeOnboarding('child');
    enterRole('child');
    navigate('/child');
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyParentPin(pin)) {
      completeOnboarding('parent');
      setShowPin(false);
      navigate('/parent/payouts');
    } else {
      setPinError('PIN이 맞지 않아요.');
      setPin('');
    }
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = redeemInvite(joinCode, joinRole, joinName);
      setJoinMessage({ tone: 'ok', text: `${res.memberName} 연결 완료` });
      setJoinCode('');
      setJoinName('');
      if (res.role === 'parent') {
        setPin('');
        setPinError(null);
        setShowPin(true);
      } else {
        completeOnboarding('child');
        enterRole('child');
        navigate('/child');
      }
    } catch (err) {
      setJoinMessage({ tone: 'err', text: err instanceof Error ? err.message : '코드를 확인해 주세요.' });
    }
  };

  const handleCreateInvite = (target: Role) => {
    const inv = createInvite(target, new Date());
    setCreatedInvite(inv);
    setCopiedCode(null);
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard?.writeText(code);
    } catch {
      // clipboard 미지원 환경은 선택 텍스트로 안내
    }
    setCopiedCode(code);
    window.setTimeout(() => setCopiedCode(null), 1600);
  };

  const handleReset = () => {
    if (!window.confirm('체험 데이터를 초기화할까요?')) return;
    resetDemoData();
    setCreatedInvite(null);
    setJoinMessage(null);
    setResetDone(true);
    window.setTimeout(() => setResetDone(false), 2000);
  };

  const childName = state.members.find((m) => m.role === 'child')?.display_name ?? '학생';
  const parentName = state.members.find((m) => m.role === 'parent')?.display_name ?? '부모';

  const pinModal = showPin && (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true">
      <button type="button" aria-label="닫기" className="absolute inset-0 bg-ink/50" onClick={() => setShowPin(false)} />
      <form
        className="relative w-full max-w-sm rounded-t-[28px] border border-line bg-white px-6 pb-8 pt-7 shadow-card sm:rounded-[28px]"
        onSubmit={handlePinSubmit}
      >
        <h3 className="text-[22px] font-extrabold tracking-[-0.02em] text-ink">부모님 확인</h3>
        <p className="mt-1.5 text-[14px] font-medium text-muted">PIN 4자리를 입력해 주세요.</p>
        <label className="sr-only" htmlFor="parent-pin">
          PIN 4자리
        </label>
        <input
          id="parent-pin"
          className="input num mt-5 text-center text-[24px] font-bold tracking-[0.5em]"
          inputMode="numeric"
          type="password"
          maxLength={4}
          autoFocus
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
          placeholder="••••"
        />
        {pinError && <p className="mt-3 text-[14px] font-semibold text-danger">{pinError}</p>}
        <p className="mt-3 text-[13px] font-medium text-muted">체험 PIN 1234</p>
        <button type="submit" className="btn-primary btn-lg mt-5" disabled={pin.length !== 4}>
          확인
        </button>
        <button
          type="button"
          className="mt-2 w-full py-2.5 text-[14px] font-semibold text-muted hover:text-ink"
          onClick={() => setShowPin(false)}
        >
          취소
        </button>
      </form>
    </div>
  );

  // ── 초대코드 화면 ──────────────────────────────────────────
  if (view === 'invite') {
    return (
      <div className="min-h-[100dvh] bg-canvas">
        <div className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col px-6 pb-10 pt-4">
          <div>
            <button
              type="button"
              onClick={() => setView('home')}
              className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full text-ink hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
              aria-label="뒤로"
              data-testid="invite-back"
            >
              <BackIcon />
            </button>
          </div>

          <header className="mt-5">
            <h1 className="hero-title text-[28px]">초대코드</h1>
            <p className="mt-2 text-[15px] font-medium text-muted">부모님과 학생을 연결해요.</p>
          </header>

          <div className="mt-7 grid grid-cols-2 rounded-2xl bg-slate-50 p-1.5">
            <button
              type="button"
              className={`min-h-[48px] rounded-xl text-[15px] font-bold transition ${
                inviteTab === 'join' ? 'bg-white text-ink shadow-card' : 'text-muted'
              }`}
              onClick={() => setInviteTab('join')}
            >
              참여
            </button>
            <button
              type="button"
              className={`min-h-[48px] rounded-xl text-[15px] font-bold transition ${
                inviteTab === 'create' ? 'bg-white text-ink shadow-card' : 'text-muted'
              }`}
              onClick={() => setInviteTab('create')}
            >
              만들기
            </button>
          </div>

          {inviteTab === 'join' ? (
            <form className="mt-6 space-y-4" onSubmit={handleJoin}>
              <div>
                <span className="label">내 역할</span>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setJoinRole('child')}
                    className={`min-h-[52px] rounded-2xl border-2 text-[15px] font-bold transition ${
                      joinRole === 'child' ? 'border-mint bg-mint-pale text-mint-dark' : 'border-line bg-white text-subink'
                    }`}
                  >
                    학생
                  </button>
                  <button
                    type="button"
                    onClick={() => setJoinRole('parent')}
                    className={`min-h-[52px] rounded-2xl border-2 text-[15px] font-bold transition ${
                      joinRole === 'parent' ? 'border-mint bg-mint-pale text-mint-dark' : 'border-line bg-white text-subink'
                    }`}
                  >
                    부모
                  </button>
                </div>
              </div>
              <div>
                <label className="label" htmlFor="join-name">
                  이름
                </label>
                <input
                  id="join-name"
                  className="input"
                  placeholder="이름"
                  value={joinName}
                  maxLength={12}
                  onChange={(e) => setJoinName(e.target.value)}
                />
              </div>
              <div>
                <label className="label" htmlFor="join-code">
                  초대코드
                </label>
                <input
                  id="join-code"
                  className="input num uppercase tracking-wider"
                  placeholder="초대코드"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                />
              </div>
              {joinMessage && (
                <p
                  className={`rounded-2xl px-4 py-3 text-[14px] font-semibold ${
                    joinMessage.tone === 'ok' ? 'bg-okay-soft text-okay-dark' : 'bg-danger-soft text-danger'
                  }`}
                >
                  {joinMessage.text}
                </p>
              )}
              <button type="submit" className="btn-primary btn-lg !mt-6">
                참여하기
              </button>
              <p className="text-center text-[13px] font-medium text-muted">
                체험 코드 <b className="num text-subink">C-9B3T-6M4R</b> · <b className="num text-subink">P-4M8D-2X7N</b>
              </p>
            </form>
          ) : (
            <div className="mt-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <button type="button" className="btn-ghost" onClick={() => handleCreateInvite('child')}>
                  학생 초대
                </button>
                <button type="button" className="btn-ghost" onClick={() => handleCreateInvite('parent')}>
                  부모 초대
                </button>
              </div>

              {createdInvite && (
                <div className="flex items-center justify-between gap-3 rounded-[24px] bg-mint-pale px-5 py-4">
                  <div>
                    <div className="text-[13px] font-semibold text-mint-dark">
                      {createdInvite.target_role === 'child' ? '학생' : '부모'} 코드 · 24시간
                    </div>
                    <div className="num mt-1 text-[24px] font-extrabold tracking-wider text-ink">{createdInvite.code}</div>
                  </div>
                  <button
                    type="button"
                    className="btn-ghost !min-h-[44px] !px-4 !py-2 !text-[14px]"
                    onClick={() => handleCopyCode(createdInvite.code)}
                  >
                    {copiedCode === createdInvite.code ? '복사됨 ✓' : '복사'}
                  </button>
                </div>
              )}

              <ul className="space-y-2.5">
                {activeInvites.map((inv) => (
                  <li key={inv.id} className="flex items-center justify-between gap-3 rounded-2xl border border-line px-4 py-3.5">
                    <div className="min-w-0">
                      <div className="num text-[16px] font-bold text-ink">{inv.code}</div>
                      <div className="mt-0.5 text-[13px] font-medium text-muted">
                        {inv.target_role === 'child' ? '학생' : '부모'} · {formatKoreanDateTime(inv.expires_at)}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-soft !min-h-[44px] shrink-0 !px-4 !py-2 !text-[14px]"
                      onClick={() => handleCopyCode(inv.code)}
                    >
                      {copiedCode === inv.code ? '복사됨 ✓' : '복사'}
                    </button>
                  </li>
                ))}
                {activeInvites.length === 0 && (
                  <li className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-[14px] font-medium text-muted">
                    사용 가능한 코드가 없어요
                  </li>
                )}
              </ul>
            </div>
          )}
        </div>
        {pinModal}
      </div>
    );
  }

  // ── 시작 홈 (역할 선택) ────────────────────────────────────
  return (
    <div className="min-h-[100dvh] bg-canvas">
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col px-6 pb-10 pt-12">
        <header className="text-center">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-mint-soft">
            <GongbuyongAvatar className="h-16 w-16" />
          </div>
          <p className="mt-5 text-[14px] font-bold text-mint-dark">공부하면 용돈줌</p>
          <h1 className="hero-title mt-2 text-[28px]">
            집중한 만큼,
            <br />
            바로 용돈으로
          </h1>
          <p className="mt-3 text-[15px] font-medium text-muted">어떤 역할로 시작할까요?</p>
        </header>

        <section className="mt-9 space-y-4">
          <button
            type="button"
            onClick={handleParentClick}
            className="card card-pad flex w-full items-center gap-4 text-left transition hover:border-mint-line focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
            data-testid="role-parent"
          >
            <RoleAvatar role="parent" className="h-14 w-14" />
            <span className="min-w-0 flex-1">
              <span className="block text-[19px] font-extrabold tracking-[-0.02em] text-ink">용돈을 줄 부모님</span>
              <span className="mt-1 block text-[14px] font-medium text-muted">{parentName} · 기준 · 확인 · 송금</span>
            </span>
            <span aria-hidden="true" className="text-[22px] leading-none text-slate-400">
              ›
            </span>
          </button>

          <button
            type="button"
            onClick={handleChildClick}
            className="card card-pad flex w-full items-center gap-4 text-left transition hover:border-mint-line focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
            data-testid="role-child"
          >
            <RoleAvatar role="child" className="h-14 w-14" />
            <span className="min-w-0 flex-1">
              <span className="block text-[19px] font-extrabold tracking-[-0.02em] text-ink">용돈을 받을 학생</span>
              <span className="mt-1 block text-[14px] font-medium text-muted">{childName} · 공부 · 기록 · 용돈</span>
            </span>
            <span aria-hidden="true" className="text-[22px] leading-none text-slate-400">
              ›
            </span>
          </button>
        </section>

        <p className="mt-4 px-1 text-center text-[13px] font-medium text-muted">
          부모 화면은 PIN 재인증 · 공부 중엔 광고 없음
        </p>

        <div className="mt-8 space-y-3">
          <button type="button" className="btn-ghost btn-lg" onClick={() => setView('invite')} data-testid="open-invite">
            초대코드로 참여하기
          </button>
          <div className="text-center">
            <button type="button" className="privacy-link" onClick={() => setPrivacyOpen(true)} data-testid="privacy-summary-button">
              {PRIVACY_COPY.summaryLine}
            </button>
          </div>
        </div>

        <footer className="mt-auto pt-10">
          <div className="flex items-center justify-center gap-2 text-[13px] font-medium text-muted">
            <span
              className={`rounded-full px-2.5 py-1 text-[12px] font-semibold ${
                dataBackend === 'supabase' ? 'bg-mint-soft text-mint-dark' : 'bg-slate-50 text-subink'
              }`}
            >
              {dataBackend === 'supabase' ? '연결됨' : '체험 모드'}
            </span>
            <span className="num">1시간 {state.rules.rate_per_hour.toLocaleString('ko-KR')}원</span>
          </div>
          <div className="mt-3 flex items-center justify-center gap-5 text-[13px] font-semibold text-muted">
            <button type="button" className="py-1 underline decoration-slate-300 underline-offset-4" onClick={handleReset}>
              {resetDone ? '초기화됨 ✓' : '체험 데이터 초기화'}
            </button>
            {onReplayOnboarding && (
              <button type="button" className="py-1 underline decoration-slate-300 underline-offset-4" onClick={onReplayOnboarding}>
                온보딩 다시 보기
              </button>
            )}
          </div>
        </footer>
      </div>

      {pinModal}
      <PrivacySheet open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
    </div>
  );
}
