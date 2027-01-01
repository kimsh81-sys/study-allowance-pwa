import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppState } from '../data/mockStore';
import { FamilyInvitePanel } from '../components/FamilyInvitePanel';
import { FamilyMembersPanel } from '../components/FamilyMembersPanel';
import { resolveSelfMember } from '../lib/family';
import type { Role } from '../types/v18';

function BackIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 5 8 12l7 7" />
    </svg>
  );
}

/**
 * /family — 설정 · 마이 → `가족 관리`.
 * `건너뛰기`해도 언제든 다시 들어와 가족 추가(초대 대기) · 초대 링크 만들기 · 삭제를 할 수 있다.
 */
export function FamilyManagePage() {
  const navigate = useNavigate();
  const state = useAppState();
  const viewerRole: Role = state.currentRole ?? 'parent';
  const self = resolveSelfMember(state.members, viewerRole, state.activeChildId);
  const backTo = viewerRole === 'child' ? '/child/my' : '/parent/my';
  const [view, setView] = useState<'members' | 'invite'>('members');
  const [inviteTarget, setInviteTarget] = useState<{ role: Role | null; memberId: string | null }>({
    role: null,
    memberId: null,
  });

  const backButton = (
    <div
      className="fixed left-3 z-30"
      style={{ top: 'max(0.5rem, env(safe-area-inset-top))' }}
    >
      <button
        type="button"
        onClick={() => (view === 'invite' ? setView('members') : navigate(backTo))}
        className="flex h-11 w-11 items-center justify-center rounded-full text-ink hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
        aria-label="뒤로"
        data-testid="family-manage-back"
      >
        <BackIcon />
      </button>
    </div>
  );

  if (view === 'invite') {
    return (
      <>
        {backButton}
        <FamilyInvitePanel
          key={`family-manage-invite-${inviteTarget.role ?? 'default'}-${inviteTarget.memberId ?? 'any'}`}
          myRole={viewerRole}
          name={self?.display_name ?? ''}
          targetRole={inviteTarget.role ?? undefined}
          targetMemberId={inviteTarget.memberId}
          onSkip={() => setView('members')}
          onNext={() => setView('members')}
        />
      </>
    );
  }

  return (
    <>
      {backButton}
      <FamilyMembersPanel
        viewerRole={viewerRole}
        onSkip={() => navigate(backTo)}
        onInvite={(targetRole, memberId) => {
          setInviteTarget({ role: targetRole, memberId });
          setView('invite');
        }}
      />
    </>
  );
}
