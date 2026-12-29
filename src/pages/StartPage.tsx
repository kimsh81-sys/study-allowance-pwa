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
import { formatKoreanDateTime, formatWon } from '../lib/format';
import type { FamilyInvite, Role } from '../types/v18';

type InviteTab = 'join' | 'create';

export function StartPage() {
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

  // 공용 기기: /start 로 나오면 부모 화면 잠금을 해제한다 (부모 재인증 슬롯)
  useEffect(() => {
    lockParent();
  }, []);

  const activeInvites = useMemo(
    () => state.invites.filter((i) => !i.used_at && new Date(i.expires_at).getTime() > Date.now()),
    [state.invites],
  );
  const usedInvites = useMemo(() => state.invites.filter((i) => i.used_at).slice(0, 3), [state.invites]);

  const handleParentClick = () => {
    if (state.parentUnlockedAt) {
      enterRole('parent');
      navigate('/parent/payouts');
      return;
    }
    setPin('');
    setPinError(null);
    setShowPin(true);
  };

  const handleChildClick = () => {
    enterRole('child');
    navigate('/child/study');
  };

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyParentPin(pin)) {
      setShowPin(false);
      navigate('/parent/payouts');
    } else {
      setPinError('PIN이 맞지 않아요. (체험용 PIN: 1234)');
      setPin('');
    }
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = redeemInvite(joinCode, joinRole, joinName);
      setJoinMessage({ tone: 'ok', text: `초대코드 확인 완료 — ${res.memberName}님, 가족에 연결됐어요.` });
      setJoinCode('');
      setJoinName('');
      if (res.role === 'parent') {
        setPin('');
        setPinError(null);
        setShowPin(true);
      } else {
        enterRole('child');
        navigate('/child/study');
      }
    } catch (err) {
      setJoinMessage({ tone: 'err', text: err instanceof Error ? err.message : '초대코드를 사용할 수 없어요.' });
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
    if (!window.confirm('체험 데이터를 처음 상태로 되돌릴까요?')) return;
    resetDemoData();
    setCreatedInvite(null);
    setJoinMessage(null);
    setResetDone(true);
    window.setTimeout(() => setResetDone(false), 2000);
  };

  const childName = state.members.find((m) => m.role === 'child')?.display_name ?? '학생';
  const parentName = state.members.find((m) => m.role === 'parent')?.display_name ?? '부모님';

  return (
    <div className="min-h-[100dvh] bg-canvas">
      <div className="mx-auto flex max-w-xl flex-col px-4 pb-10 pt-8 sm:pt-12">
        {/* 브랜드 */}
        <header className="text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-okay text-3xl font-extrabold text-white shadow-card">
            ₩
          </div>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-ink">공부하면 용돈줌</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-subink">
            공부한 만큼 포인트가 <b className="text-okay-dark">자동으로 적립</b>되고,
            <br />
            부모님이 직접 송금하고 완료만 체크해요.
          </p>
          <div className="mt-2 flex justify-center">
            <span
              className={`chip ${dataBackend === 'supabase' ? 'bg-info-soft text-blue-800' : 'bg-slate-100 text-subink'}`}
              title="VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY 설정 여부"
            >
              {dataBackend === 'supabase' ? 'Supabase 연결됨' : '로컬 체험 모드 (mock 데이터)'}
            </span>
          </div>
        </header>

        {/* 역할 선택 — 양방향 초대 */}
        <section className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={handleParentClick}
            className="card card-pad text-left transition hover:border-info/40 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-info/50"
            data-testid="role-parent"
          >
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-info-soft text-lg">👩‍👧</span>
              <div>
                <div className="text-base font-bold text-ink">부모님이에요</div>
                <div className="text-xs text-muted">{parentName} · 규칙 설정 · 송금 완료 체크</div>
              </div>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-subink">
              상한·단가·송금 주기를 정하고, ‘확인 필요’ 세션을 살펴본 뒤 직접 송금하고 완료를 체크해요.
            </p>
            <div className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-info">
              🔒 공용 기기에서는 PIN 재인증 후 열려요
            </div>
          </button>

          <button
            type="button"
            onClick={handleChildClick}
            className="card card-pad text-left transition hover:border-okay/50 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-okay/50"
            data-testid="role-child"
          >
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-okay-soft text-lg">✏️</span>
              <div>
                <div className="text-base font-bold text-ink">학생이에요</div>
                <div className="text-xs text-muted">{childName} · 공부 타이머 · 내 기록 · 내 용돈</div>
              </div>
            </div>
            <p className="mt-2.5 text-xs leading-relaxed text-subink">
              타이머로 공부하고, 끝나면 10초 결과 인증을 남겨요. 포인트는 세션 종료 시 자동 적립돼요.
            </p>
            <div className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-okay-dark">
              광고 0개 · 부모님과 같은 기록을 봐요
            </div>
          </button>
        </section>

        {/* 1회용 양방향 초대코드 */}
        <section className="card card-pad mt-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="section-title">초대코드 (1회용 · 양방향)</h2>
            <span className="chip bg-slate-100 text-subink">24시간 유효</span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            부모님이 학생을 초대할 수도 있고, 학생이 부모님을 초대할 수도 있어요. 코드는 한 번 쓰면 끝나요.
          </p>

          <div className="mt-3 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              className={`rounded-lg py-2 text-sm font-semibold transition ${
                inviteTab === 'join' ? 'bg-white text-ink shadow-sm' : 'text-muted'
              }`}
              onClick={() => setInviteTab('join')}
            >
              초대코드로 참여
            </button>
            <button
              type="button"
              className={`rounded-lg py-2 text-sm font-semibold transition ${
                inviteTab === 'create' ? 'bg-white text-ink shadow-sm' : 'text-muted'
              }`}
              onClick={() => setInviteTab('create')}
            >
              초대코드 만들기
            </button>
          </div>

          {inviteTab === 'join' ? (
            <form className="mt-3 space-y-3" onSubmit={handleJoin}>
              <div>
                <span className="label">어떤 역할로 참여하나요?</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setJoinRole('child')}
                    className={`rounded-xl border px-3 py-2 text-sm font-semibold ${
                      joinRole === 'child'
                        ? 'border-okay bg-okay-soft text-okay-dark'
                        : 'border-line bg-white text-subink'
                    }`}
                  >
                    학생이에요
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
                    부모님이에요
                  </button>
                </div>
              </div>
              <div>
                <label className="label" htmlFor="join-name">
                  이름 (가족에게 보이는 이름)
                </label>
                <input
                  id="join-name"
                  className="input"
                  placeholder={joinRole === 'child' ? '예: 지우' : '예: 엄마'}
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
                  placeholder="예: C-7Q2F-9H3K / P-4M8D-2X7N"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                />
                <p className="mt-1 text-[11px] text-muted">
                  체험용으로 지금 쓸 수 있는 코드: <b className="num">C-7Q2F-9H3K</b>(이미 사용됨),{' '}
                  <b className="num">C-9B3T-6M4R</b>, <b className="num">P-4M8D-2X7N</b>
                </p>
              </div>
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
                초대코드로 참여하기
              </button>
            </form>
          ) : (
            <div className="mt-3 space-y-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button type="button" className="btn-ghost !text-xs" onClick={() => handleCreateInvite('child')}>
                  학생 초대코드 만들기
                </button>
                <button type="button" className="btn-ghost !text-xs" onClick={() => handleCreateInvite('parent')}>
                  부모님 초대코드 만들기
                </button>
              </div>
              {createdInvite && (
                <div className="rounded-xl border border-okay/30 bg-okay-soft/50 p-3">
                  <div className="text-[11px] font-semibold text-okay-dark">
                    {createdInvite.target_role === 'child' ? '학생' : '부모님'} 초대코드 · 1회용
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="num text-lg font-extrabold tracking-wider text-ink">{createdInvite.code}</span>
                    <button
                      type="button"
                      className="btn-ghost !px-2.5 !py-1.5 !text-xs"
                      onClick={() => handleCopyCode(createdInvite.code)}
                    >
                      {copiedCode === createdInvite.code ? '복사됨 ✓' : '코드 복사'}
                    </button>
                  </div>
                  <div className="mt-1 text-[11px] text-muted">
                    만료 {formatKoreanDateTime(createdInvite.expires_at)} · 한 번 사용하면 다시 쓸 수 없어요
                  </div>
                </div>
              )}
              <div>
                <div className="label">지금 쓸 수 있는 초대코드</div>
                <ul className="space-y-1.5">
                  {activeInvites.map((inv) => (
                    <li
                      key={inv.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-line bg-white px-3 py-2"
                    >
                      <div>
                        <span className="num text-sm font-bold text-ink">{inv.code}</span>
                        <span className="ml-2 text-[11px] text-muted">
                          {inv.target_role === 'child' ? '학생 초대' : '부모님 초대'} · 만료{' '}
                          {formatKoreanDateTime(inv.expires_at)}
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
                      사용 가능한 초대코드가 없어요. 위에서 새로 만들어 주세요.
                    </li>
                  )}
                </ul>
                {usedInvites.length > 0 && (
                  <p className="mt-2 text-[11px] text-muted">
                    최근 사용: {usedInvites.map((i) => `${i.code} → ${i.used_by_name}`).join(' · ')}
                  </p>
                )}
              </div>
            </div>
          )}
        </section>

        {/* v1.8 원칙 요약 */}
        <section className="mt-4 rounded-2xl border border-line bg-white/70 p-4 text-[11px] leading-relaxed text-subink">
          <div className="text-xs font-bold text-ink">함께 지키는 약속</div>
          <ul className="mt-1.5 list-disc space-y-1 pl-4">
            <li>부모와 자녀는 <b>같은 기록</b>을 봐요 — 몰래 보는 구조는 없어요.</li>
            <li>AI·카메라는 심판관이 아니라 <b>신뢰도 배지</b>만 보여줘요. 억울하면 1줄 이의신청.</li>
            <li>만 14세 미만 자녀는 <b>법정대리인 동의</b>가 있어야 해요. 자녀 본인 고지·동의와 중단 수단은 따로 있어요.</li>
            <li>기본 무료예요. 구독 9,900원 모델은 폐기됐고, 향후 ‘정산·기록 서비스 이용료’가 생겨도 <b>용돈 송금액에서 차감하지 않아요.</b></li>
            <li>광고는 <b>부모 화면에만</b>, 비개인맞춤으로만 붙어요. 자녀 공부 화면 광고는 0개예요.</li>
          </ul>
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-line pt-2">
            <span className="num text-[11px] text-muted">
              기본 단가 {formatWon(state.rules.rate_per_hour)}/시간 · 주 상한 {formatWon(state.rules.weekly_cap)}
            </span>
            <button type="button" className="text-[11px] font-semibold text-muted underline" onClick={handleReset}>
              {resetDone ? '초기화됨 ✓' : '체험 데이터 초기화'}
            </button>
          </div>
        </section>
      </div>

      {/* 부모 재인증 슬롯 (공용 기기 전환) */}
      {showPin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4" role="dialog" aria-modal="true">
          <form className="card card-pad w-full max-w-sm" onSubmit={handlePinSubmit}>
            <h3 className="text-base font-bold text-ink">부모님 재인증</h3>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              공용 기기에서 부모 화면을 열 때는 PIN을 한 번 더 확인해요. (체험용 PIN: <b>1234</b>)
            </p>
            <label className="label mt-3" htmlFor="parent-pin">
              부모 PIN (숫자 4자리)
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
