import { useEffect, useMemo, useRef, useState } from 'react';
import {
  addPendingFamilyMember,
  removeFamilyMember,
  useAppState,
} from '../data/mockStore';
import {
  FAMILY_ROLE_BADGE,
  familyStatusHeadline,
  isPendingMember,
  resolveSelfMember,
  sortFamilyMembersForDisplay,
} from '../lib/family';
import type { FamilyMember, Role } from '../types/v18';

interface FamilyMembersPanelProps {
  /** 지금 화면을 보고 있는 사람의 역할 (본인 표시 기준) */
  viewerRole: Role;
  /** 현황 문구에 넣을 이름 — 없으면 본인 구성원 이름 */
  name?: string;
  /** 우상단 `건너뛰기` (없으면 숨김) */
  onSkip?: () => void;
  /** `초대 링크 만들기` — 역할과 (이름을 적었다면) 초대 대기 구성원 id 를 넘긴다 */
  onInvite?: (targetRole: Role, targetMemberId: string | null) => void;
  /** 하단 안내 버튼 (예: 가족 관리에서 돌아가기) */
  footer?: React.ReactNode;
}

/**
 * 공부하면 용돈줌 v2.0.21 — 가족 구성 현황 화면.
 * · `OOO님의 가족 구성 현황입니다.` + 우상단 `건너뛰기`
 * · 역할 배지: 부모(파랑) · 자녀(빨강), 본인 표시, 합류 전에는 `초대 대기` 배지
 * · 하단 `추가하기` → 이름 + 역할만 먼저 등록(초대 대기)하거나 초대 링크를 만들 수 있는 인라인 시트
 * · 합류한 여분의 가족·초대 대기 가족은 삭제할 수 있다 (역할별 마지막 합류 구성원은 보호)
 */
export function FamilyMembersPanel({ viewerRole, name, onSkip, onInvite, footer }: FamilyMembersPanelProps) {
  const state = useAppState();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [addName, setAddName] = useState('');
  const [addRole, setAddRole] = useState<Role>(viewerRole === 'parent' ? 'child' : 'parent');
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimer.current != null) window.clearTimeout(toastTimer.current);
    };
  }, []);

  const showToast = (text: string) => {
    setToast(text);
    if (toastTimer.current != null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2400);
  };

  const self = resolveSelfMember(state.members, viewerRole, state.activeChildId);
  const displayName = useMemo(() => name?.trim() || self?.display_name || '우리 가족', [name, self]);
  const members = useMemo(() => sortFamilyMembersForDisplay(state.members), [state.members]);
  const joinedCount = state.members.filter((m) => !isPendingMember(m)).length;

  const openSheet = () => {
    setError(null);
    setAddRole(viewerRole === 'parent' ? 'child' : 'parent');
    setSheetOpen(true);
  };

  const handleSavePending = () => {
    try {
      const member = addPendingFamilyMember({ name: addName, role: addRole });
      setError(null);
      setAddName('');
      showToast(`${member.display_name}님을 초대 대기로 등록했어요`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '등록하지 못했어요.');
    }
  };

  const handleCreateInvite = () => {
    const trimmed = addName.replace(/\s+/g, ' ').trim();
    let memberId: string | null = null;
    if (trimmed) {
      const existing = state.members.find((m) => m.role === addRole && m.display_name === trimmed);
      if (existing) {
        if (!isPendingMember(existing)) {
          setError('이미 합류한 가족이에요. 바로 초대 링크를 보내려면 이름을 비우고 눌러 주세요.');
          return;
        }
        memberId = existing.id;
      } else {
        try {
          memberId = addPendingFamilyMember({ name: trimmed, role: addRole }).id;
        } catch (err) {
          setError(err instanceof Error ? err.message : '등록하지 못했어요.');
          return;
        }
      }
    }
    setError(null);
    setAddName('');
    setSheetOpen(false);
    if (onInvite) {
      onInvite(addRole, memberId);
    } else {
      showToast('가족 관리에서 초대 링크를 만들 수 있어요');
    }
  };

  const handleRemove = (member: FamilyMember) => {
    try {
      removeFamilyMember(member.id);
      setError(null);
      showToast(`${member.display_name}님을 가족 목록에서 지웠어요`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '삭제하지 못했어요.');
    }
  };

  return (
    <div className="relative min-h-[100dvh] bg-canvas" data-testid="family-members-screen">
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col px-6 pb-10 pt-4">
        <div className="flex min-h-[44px] items-center justify-end">
          {onSkip && (
            <button
              type="button"
              onClick={onSkip}
              className="rounded-full px-4 py-2.5 text-[15px] font-bold text-muted hover:bg-slate-50 hover:text-subink focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
              data-testid="family-members-skip"
            >
              건너뛰기
            </button>
          )}
        </div>

        <header className="mt-1">
          <h1 className="hero-title text-[28px]" data-testid="family-members-headline">
            {familyStatusHeadline(displayName)}
          </h1>
        </header>

        <section className="card card-pad mt-6" aria-label="가족 구성원">
          <ul className="space-y-3" data-testid="family-member-list">
            {members.map((m) => {
              const badge = FAMILY_ROLE_BADGE[m.role];
              const pending = isPendingMember(m);
              const me = self?.id === m.id;
              return (
                <li
                  key={m.id}
                  className="flex items-center gap-2.5"
                  data-testid={`family-member-${m.id}`}
                  data-member-role={m.role}
                  data-member-status={pending ? 'pending' : 'joined'}
                >
                  <span
                    className="inline-flex h-10 w-[52px] shrink-0 items-center justify-center rounded-xl text-[15px] font-extrabold leading-none"
                    style={{ backgroundColor: badge.bg, color: badge.text }}
                    data-testid={`role-badge-${m.role}`}
                  >
                    {badge.label}
                  </span>
                  <span className="min-w-0 flex-1 truncate rounded-xl border border-line bg-white px-4 py-2.5 text-[17px] font-bold text-ink">
                    {m.display_name}
                  </span>
                  {me && (
                    <span className="chip bg-mint-soft px-2.5 py-1 text-[12px] text-mint-dark" data-testid="member-self-badge">
                      본인
                    </span>
                  )}
                  {pending && (
                    <span
                      className="chip bg-warn-soft px-2.5 py-1 text-[12px] text-warn-dark"
                      data-testid={`member-pending-${m.id}`}
                    >
                      초대 대기
                    </span>
                  )}
                  {!me && (
                    <button
                      type="button"
                      onClick={() => handleRemove(m)}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[18px] text-muted hover:bg-slate-50 hover:text-danger focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
                      aria-label={`${m.display_name} 삭제`}
                      data-testid={`member-remove-${m.id}`}
                    >
                      ✕
                    </button>
                  )}
                </li>
              );
            })}
          </ul>

          <button
            type="button"
            onClick={() => (sheetOpen ? setSheetOpen(false) : openSheet())}
            className="btn-ghost mt-5 min-h-[56px] w-full rounded-[18px] text-[17px] font-extrabold"
            aria-expanded={sheetOpen}
            data-testid="family-add-open"
          >
            ＋ 추가하기
          </button>

          {sheetOpen && (
            <div className="mt-4 rounded-[22px] bg-slate-50 p-4" data-testid="family-add-sheet">
              <label className="label" htmlFor="family-add-name">
                이름
              </label>
              <input
                id="family-add-name"
                className="input"
                placeholder="이름"
                maxLength={12}
                value={addName}
                onChange={(e) => setAddName(e.target.value)}
                data-testid="family-add-name"
              />

              <span className="label mt-4">역할</span>
              <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="역할 선택">
                {(['parent', 'child'] as Role[]).map((r) => {
                  const badge = FAMILY_ROLE_BADGE[r];
                  const selected = addRole === r;
                  return (
                    <button
                      key={r}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setAddRole(r)}
                      className={`flex min-h-[52px] items-center justify-center gap-2 rounded-2xl border-2 text-[16px] font-extrabold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50 ${
                        selected ? 'border-mint bg-white text-ink' : 'border-line bg-white/60 text-muted'
                      }`}
                      data-testid={`family-add-role-${r}`}
                    >
                      <span
                        aria-hidden="true"
                        className="inline-block h-3 w-3 rounded-full"
                        style={{ backgroundColor: badge.bg }}
                      />
                      {badge.label}
                    </button>
                  );
                })}
              </div>

              {error && (
                <p className="mt-3 rounded-2xl bg-danger-soft px-4 py-3 text-[14px] font-semibold text-danger" data-testid="family-add-error">
                  {error}
                </p>
              )}

              <div className="mt-4 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={handleSavePending}
                  className="btn-ghost min-h-[52px] rounded-2xl px-3 text-[14px] font-extrabold"
                  data-testid="family-add-save"
                >
                  등록하기
                </button>
                <button
                  type="button"
                  onClick={handleCreateInvite}
                  className="btn-primary min-h-[52px] rounded-2xl px-3 text-[14px] font-extrabold"
                  data-testid="family-add-invite"
                >
                  초대 링크 만들기
                </button>
              </div>
            </div>
          )}

          {error && !sheetOpen && (
            <p className="mt-3 rounded-2xl bg-danger-soft px-4 py-3 text-[14px] font-semibold text-danger" data-testid="family-add-error">
              {error}
            </p>
          )}
        </section>

        <p className="mt-4 text-center text-[13px] font-medium text-muted" data-testid="family-joined-count">
          함께하는 가족 {joinedCount}명
        </p>

        {footer && <div className="mt-auto pt-8">{footer}</div>}
      </div>

      {toast && (
        <div
          className="pointer-events-none fixed inset-x-0 bottom-8 z-50 flex justify-center px-6"
          role="status"
          aria-live="polite"
        >
          <span
            className="rounded-full bg-ink px-5 py-3 text-[15px] font-bold text-canvas shadow-card"
            data-testid="family-toast"
          >
            {toast}
          </span>
        </div>
      )}
    </div>
  );
}
