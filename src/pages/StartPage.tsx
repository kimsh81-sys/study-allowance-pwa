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
import type { FamilyInvite, Role } from '../types/v18';

type InviteTab = 'join' | 'create';

interface StartPageProps {
  /** 온보딩 다시 보기 콜백 — 넘기면 하단에 '온보딩 다시 보기' 버튼을 보여준다 */
  onReplayOnboarding?: () => void;
}

export function StartPage({ onReplayOnboarding }: StartPageProps = {}) {
  const state = useAppState();
  const navigate = useNavigate();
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

  return (
    <div className="min-h-[100dvh] bg-canvas">
      <div className="mx-auto flex max-w-xl flex-col px-4 pb-10 pt-10 sm:pt-14">
        <header className="text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-mint-soft shadow-card">
            <GongbuyongAvatar className="h-12 w-12" />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-ink">공부하면 용돈줌</h1>
          <p className="mt-1.5 text-sm text-subink">공부한 만큼 쌓이는 용돈</p>
          <div className="mt-2 flex justify-center">
            <span
              className={`chip !text-[10px] ${
                dataBackend === 'supabase' ? 'bg-info-soft text-blue-800' : 'bg-slate-100 text-subink'
              }`}
            >
              {dataBackend === 'supabase' ? '연결됨' : '체험 모드'}
            </span>
          </div>
        </header>

        {/* 역할 선택 */}
        <section className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={handleParentClick}
            className="card card-pad text-left transition hover:border-info/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-info/50"
            data-testid="role-parent"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-info-soft text-xl">👩‍👧</span>
              <div>
                <div className="text-lg font-extrabold text-ink">부모</div>
                <div className="text-xs text-muted">{parentName} · 규칙 · 송금 체크</div>
              </div>
            </div>
            <div className="mt-4 text-[11px] font-semibold text-info">🔒 PIN 재인증</div>
          </button>

          <button
            type="button"
            onClick={handleChildClick}
            className="card card-pad text-left transition hover:border-okay/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-okay/50"
            data-testid="role-child"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-okay-soft text-xl">✏️</span>
              <div>
                <div className="text-lg font-extrabold text-ink">학생</div>
                <div className="text-xs text-muted">{childName} · 공부 · 기록 · 용돈</div>
              </div>
            </div>
            <div className="mt-4 text-[11px] font-semibold text-okay-dark">공부 중엔 광고 없음</div>
          </button>
        </section>

        {/* 초대코드 */}
        <section className="card card-pad mt-4">
          <h2 className="section-title">초대코드</h2>
          <div className="mt-3 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              className={`rounded-lg py-2 text-sm font-semibold transition ${
                inviteTab === 'join' ? 'bg-white text-ink shadow-sm ring-1 ring-line' : 'text-muted'
              }`}
              onClick={() => setInviteTab('join')}
            >
              참여
            </button>
            <button
              type="button"
              className={`rounded-lg py-2 text-sm font-semibold transition ${
                inviteTab === 'create' ? 'bg-white text-ink shadow-sm ring-1 ring-line' : 'text-muted'
              }`}
              onClick={() => setInviteTab('create')}
            >
              만들기
            </button>
          </div>

          {inviteTab === 'join' ? (
            <form className="mt-4 space-y-3" onSubmit={handleJoin}>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setJoinRole('child')}
                  className={`rounded-xl border px-3 py-2 text-sm font-semibold ${
                    joinRole === 'child' ? 'border-okay bg-okay-soft text-okay-dark' : 'border-line bg-white text-subink'
                  }`}
                >
                  학생
                </button>
                <button
                  type="button"
                  onClick={() => setJoinRole('parent')}
                  className={`rounded-xl border px-3 py-2 text-sm font-semibold ${
                    joinRole === 'parent'
                      ? 'border-info bg-info-soft text-blue-800'
                      : 'border-line bg-white text-subink'
                  }`}
                >
                  부모
                </button>
              </div>
              <input
                className="input"
                aria-label="이름"
                placeholder="이름"
                value={joinName}
                maxLength={12}
                onChange={(e) => setJoinName(e.target.value)}
              />
              <input
                className="input num uppercase tracking-wider"
                aria-label="초대코드"
                placeholder="초대코드"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              />
              <p className="text-[11px] text-muted">
                체험 코드 <b className="num">C-9B3T-6M4R</b> · <b className="num">P-4M8D-2X7N</b>
              </p>
              {joinMessage && (
                <p
                  className={`rounded-xl px-3 py-2 text-xs font-medium ${
                    joinMessage.tone === 'ok' ? 'bg-okay-soft text-okay-dark' : 'bg-danger-soft text-danger'
                  }`}
                >
                  {joinMessage.text}
                </p>
              )}
              <button type="submit" className="btn-primary w-full">
                참여하기
              </button>
            </form>
          ) : (
            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button type="button" className="btn-ghost !text-xs" onClick={() => handleCreateInvite('child')}>
                  학생 초대
                </button>
                <button type="button" className="btn-ghost !text-xs" onClick={() => handleCreateInvite('parent')}>
                  부모 초대
                </button>
              </div>
              {createdInvite && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-okay/30 bg-okay-soft/50 px-3 py-2.5">
                  <div>
                    <div className="text-[11px] font-semibold text-okay-dark">
                      {createdInvite.target_role === 'child' ? '학생' : '부모'} 코드 · 24시간
                    </div>
                    <div className="num text-lg font-extrabold tracking-wider text-ink">{createdInvite.code}</div>
                  </div>
                  <button
                    type="button"
                    className="btn-ghost !px-2.5 !py-1.5 !text-xs"
                    onClick={() => handleCopyCode(createdInvite.code)}
                  >
                    {copiedCode === createdInvite.code ? '복사됨 ✓' : '복사'}
                  </button>
                </div>
              )}
              <ul className="space-y-1.5">
                {activeInvites.map((inv) => (
                  <li
                    key={inv.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-line bg-white px-3 py-2"
                  >
                    <div className="min-w-0">
                      <span className="num text-sm font-bold text-ink">{inv.code}</span>
                      <span className="ml-2 text-[11px] text-muted">
                        {inv.target_role === 'child' ? '학생' : '부모'} · {formatKoreanDateTime(inv.expires_at)}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn-soft shrink-0 whitespace-nowrap !px-2.5 !py-1.5 !text-[11px]"
                      onClick={() => handleCopyCode(inv.code)}
                    >
                      {copiedCode === inv.code ? '복사됨 ✓' : '복사'}
                    </button>
                  </li>
                ))}
                {activeInvites.length === 0 && (
                  <li className="rounded-xl border border-dashed border-line px-3 py-2 text-xs text-muted">
                    사용 가능한 코드가 없어요
                  </li>
                )}
              </ul>
            </div>
          )}
        </section>

        {/* 짧은 원칙 */}
        <section className="mt-4 space-y-1.5 px-2 text-[11px] leading-relaxed text-muted">
          <p>· 부모와 같은 기록을 봐요</p>
          <p>· 벌점 없음 · 신뢰도 배지</p>
          <p>· 광고는 학습 관련 문맥 광고만 (개인 추적 없음)</p>
          {PRIVACY_COPY.startPrinciples.map((line) => (
            <p key={line}>{line}</p>
          ))}
          <div className="flex items-center justify-between pt-1">
            <span className="num">1시간 {state.rules.rate_per_hour.toLocaleString('ko-KR')}원</span>
            <button type="button" className="font-semibold underline" onClick={handleReset}>
              {resetDone ? '초기화됨 ✓' : '체험 데이터 초기화'}
            </button>
          </div>
          {onReplayOnboarding && (
            <div className="pt-1 text-center">
              <button type="button" className="font-semibold text-okay-dark underline" onClick={onReplayOnboarding}>
                공부용 온보딩 다시 보기
              </button>
            </div>
          )}
        </section>
      </div>

      {showPin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4" role="dialog" aria-modal="true">
          <form className="card card-pad w-full max-w-sm" onSubmit={handlePinSubmit}>
            <h3 className="text-base font-bold text-ink">부모 PIN</h3>
            <label className="label mt-3" htmlFor="parent-pin">
              PIN 4자리
            </label>
            <input
              id="parent-pin"
              className="input num text-center text-lg tracking-[0.5em]"
              inputMode="numeric"
              type="password"
              maxLength={4}
              autoFocus
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="••••"
            />
            {pinError && <p className="mt-2 text-xs font-medium text-danger">{pinError}</p>}
            <p className="mt-2 text-[11px] text-muted">체험 PIN 1234</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="btn-soft !text-xs" onClick={() => setShowPin(false)}>
                취소
              </button>
              <button type="submit" className="btn-blue !text-xs" disabled={pin.length !== 4}>
                확인
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
