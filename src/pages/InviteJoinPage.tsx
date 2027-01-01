import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { enterRole, redeemInviteLink, useAppState } from '../data/mockStore';
import { completeOnboarding } from '../lib/onboarding';
import { PromoSlides } from '../components/PromoSlides';
import { FAMILY_ROLE_BADGE, isPendingMember } from '../lib/family';
import type { Role } from '../types/v18';

interface InviteJoinPageProps {
  /** 초대 토큰 (`?invite=...`) */
  code: string;
  /** 초대 링크가 정한 역할 (`?role=child|parent`) — 역할 선택 화면은 건너뛴다 */
  role: Role;
}

/**
 * 공부하면 용돈줌 v2.0.21 — 초대 링크(`?invite=<token>&role=<child|parent>`)로 들어왔을 때의 합류 화면.
 * 1) 이 앱의 홍보·소개 슬라이드 4장을 먼저 보여 준다 (스와이프 · 다음 · 우상단 건너뛰기).
 * 2) 슬라이드를 다 보거나 건너뛰면 역할 선택 없이 지정된 역할(자녀 또는 부모)로 바로 합류한다.
 */
export function InviteJoinPage({ code, role }: InviteJoinPageProps) {
  const state = useAppState();
  const navigate = useNavigate();
  const [stage, setStage] = useState<'promo' | 'join'>('promo');
  const invite = state.invites.find((i) => i.code.toUpperCase() === code.toUpperCase());
  const pendingTarget = invite?.target_member_id
    ? state.members.find((m) => m.id === invite.target_member_id && isPendingMember(m))
    : undefined;
  const [name, setName] = useState(pendingTarget?.display_name ?? '');
  const [error, setError] = useState<string | null>(null);
  const badge = FAMILY_ROLE_BADGE[role];

  if (stage === 'promo') {
    return <PromoSlides onDone={() => setStage('join')} />;
  }

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      redeemInviteLink(code, role, name);
      completeOnboarding(role);
      enterRole(role);
      navigate(role === 'child' ? '/child/study' : '/parent/payouts', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : '합류하지 못했어요. 링크를 다시 확인해 주세요.');
    }
  };

  return (
    <div className="min-h-[100dvh] bg-canvas" data-testid="invite-join-screen" data-join-role={role}>
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col px-6 pb-10 pt-10">
        <div className="flex items-center justify-center">
          <span
            className="inline-flex h-11 min-w-[64px] items-center justify-center rounded-2xl px-4 text-[17px] font-extrabold leading-none"
            style={{ backgroundColor: badge.bg, color: badge.text }}
            data-testid="invite-join-role-badge"
          >
            {badge.label}
          </span>
        </div>
        <h1 className="hero-title mt-5 text-center text-[30px]">초대받았어요!</h1>
        <p className="mt-2 text-center text-[17px] font-bold text-subink" data-testid="invite-join-subtitle">
          {badge.label}로 바로 합류해요.
        </p>

        <form className="mt-8 space-y-4" onSubmit={handleJoin}>
          <div>
            <label className="label" htmlFor="invite-join-name">
              이름
            </label>
            <input
              id="invite-join-name"
              className="input min-h-[56px] text-[18px] font-bold"
              placeholder="이름"
              maxLength={12}
              value={name}
              onChange={(e) => setName(e.target.value)}
              data-testid="invite-join-name"
            />
          </div>

          {error && (
            <p className="rounded-2xl bg-danger-soft px-4 py-3 text-[15px] font-semibold text-danger" data-testid="invite-join-error">
              {error}
            </p>
          )}

          <button type="submit" className="btn-primary btn-lg !mt-6" data-testid="invite-join-submit">
            {badge.label}로 합류하기
          </button>
        </form>

        <p className="mt-6 text-center">
          <Link
            to="/start"
            className="inline-block px-4 py-2 text-[14px] font-semibold text-muted underline decoration-slate-300 underline-offset-4 hover:text-subink"
          >
            처음부터 시작하기
          </Link>
        </p>
      </div>
    </div>
  );
}
