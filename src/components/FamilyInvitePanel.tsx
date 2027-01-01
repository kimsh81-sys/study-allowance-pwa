import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createInvite } from '../data/mockStore';
import { GongbuyongMascot } from './GongbuyongMascot';
import {
  buildInviteLink,
  buildSmsHref,
  decideInviteShare,
  inviteMessage,
  inviteShareToast,
  inviteWelcomeCopy,
  type InviteShareChannel,
  type InviteShareKind,
} from '../lib/family';
import type { FamilyInvite, Role } from '../types/v18';

interface FamilyInvitePanelProps {
  /** 초대하는 사람의 역할 — 부모면 자녀를, 자녀면 부모님을 초대한다 */
  myRole: Role;
  /** 초대하는 사람의 이름 (인사 문구용) */
  name: string;
  /** 우상단 `건너뛰기` (없으면 버튼을 숨긴다) */
  onSkip?: () => void;
  /** 하단 보조 버튼 `가족 구성 보기` (없으면 숨긴다) */
  onNext?: () => void;
  /** 초대 대상 역할 직접 지정 (가족 관리에서 `초대 링크 만들기`로 들어올 때) */
  targetRole?: Role;
  /** 이름만 먼저 등록(초대 대기)해 둔 가족과 연결 */
  targetMemberId?: string | null;
  /** 이미 만든 초대가 있으면 그것을 사용 (화면 전환 시 중복 생성 방지) */
  existingInvite?: FamilyInvite | null;
  onInviteReady?: (invite: FamilyInvite) => void;
}

function currentBaseUrl(): string {
  if (typeof window === 'undefined') return '/';
  return `${window.location.origin}${import.meta.env.BASE_URL}`;
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 아래 textarea 폴백
  }
  try {
    if (typeof document === 'undefined') return false;
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand?.('copy') ?? false;
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function ChatIcon() {
  return (
    <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-full bg-[#191600] text-[17px] leading-none text-[#FEE500]">
      💬
    </span>
  );
}

function LinkIcon() {
  return (
    <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-full bg-mint-soft text-[17px] leading-none text-mint-dark">
      🔗
    </span>
  );
}

function SmsIcon() {
  return (
    <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-full bg-warn-soft text-[17px] leading-none text-warn-dark">
      ✉️
    </span>
  );
}

/**
 * 공부하면 용돈줌 v2.0.21 — 가입 직후 가족 초대 화면 (부모 · 자녀 각각).
 * · 부모: `OOO님, 가입을 환영합니다. 용돈을 줄 자녀를 초대해주세요.`
 * · 자녀: `OOO님, 가입을 환영합니다. 용돈을 주실 부모님을 초대해주세요.`
 * · 초대 버튼 3종: 카카오톡 공유(공유시트 → 링크 복사 폴백) · 초대 링크 복사 · 문자/기타 공유
 * · 로그인 화면과 헷갈리지 않게 구글·네이버 같은 계정 이름은 쓰지 않는다.
 */
export function FamilyInvitePanel({
  myRole,
  name,
  onSkip,
  onNext,
  targetRole,
  targetMemberId,
  existingInvite,
  onInviteReady,
}: FamilyInvitePanelProps) {
  const copy = inviteWelcomeCopy(myRole, name);
  const inviteRole: Role = targetRole ?? copy.targetRole;
  const [invite, setInvite] = useState<FamilyInvite | null>(existingInvite ?? null);
  const [toast, setToast] = useState<string | null>(null);
  const createdRef = useRef(false);
  const toastTimer = useRef<number | null>(null);

  // 화면이 열릴 때 1회용 초대를 하나 만든다 (StrictMode 이중 실행에도 한 번만)
  useEffect(() => {
    if (createdRef.current || invite) return;
    createdRef.current = true;
    const created = createInvite(inviteRole, new Date(), { targetMemberId: targetMemberId ?? null });
    setInvite(created);
    onInviteReady?.(created);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current != null) window.clearTimeout(toastTimer.current);
    };
  }, []);

  const link = useMemo(
    () => (invite ? buildInviteLink(currentBaseUrl(), invite.code, invite.target_role) : ''),
    [invite],
  );
  const role = invite ? invite.target_role : inviteRole;
  const message = useMemo(() => (link ? inviteMessage(role, link) : ''), [link, role]);

  const showToast = useCallback((text: string) => {
    setToast(text);
    if (toastTimer.current != null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const handleShare = async (kind: InviteShareKind) => {
    if (!link) return;
    const hasShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
    const hasClipboard =
      typeof navigator !== 'undefined' && Boolean(navigator.clipboard?.writeText);
    const channel: InviteShareChannel = decideInviteShare(kind, { hasShare, hasClipboard });
    if (channel === 'share') {
      try {
        await navigator.share({ title: '공부하면 용돈줌', text: message, url: link });
        showToast(inviteShareToast(kind, 'share'));
      } catch (err) {
        // 사용자가 공유 창을 닫은 경우는 조용히 넘어간다
        if (!(err instanceof Error && err.name === 'AbortError')) {
          const ok = await copyText(link);
          showToast(ok ? '초대 링크를 복사했어요' : inviteShareToast(kind, 'none'));
        }
      }
      return;
    }
    if (channel === 'clipboard') {
      const ok = await copyText(link);
      showToast(ok ? inviteShareToast(kind, 'clipboard') : inviteShareToast(kind, 'none'));
      return;
    }
    if (channel === 'sms') {
      if (typeof window !== 'undefined') window.location.href = buildSmsHref(message);
      showToast(inviteShareToast(kind, 'sms'));
      return;
    }
    showToast(inviteShareToast(kind, 'none'));
  };

  return (
    <div className="relative min-h-[100dvh] bg-canvas" data-testid="family-invite-screen" data-invite-role={role}>
      <div className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col px-6 pb-10 pt-4">
        <div className="flex min-h-[44px] items-center justify-end">
          {onSkip && (
            <button
              type="button"
              onClick={onSkip}
              className="rounded-full px-4 py-2.5 text-[15px] font-bold text-muted hover:bg-slate-50 hover:text-subink focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
              data-testid="family-invite-skip"
            >
              건너뛰기
            </button>
          )}
        </div>

        <header className="mt-2">
          <div className="flex items-center justify-center">
            <div className="relative flex h-40 w-40 items-center justify-center">
              <span aria-hidden="true" className="absolute inset-0 rounded-full bg-mint-pale" />
              <GongbuyongMascot variant="reading" className="relative h-36 w-36" labelled />
            </div>
          </div>
          <p className="mt-4 text-center text-[17px] font-bold text-subink" data-testid="family-invite-greeting">
            {copy.greeting}
          </p>
          <h1 className="hero-title mt-2 text-center text-[30px]" data-testid="family-invite-headline">
            {copy.headline}
          </h1>
        </header>

        <section className="mt-7 space-y-3">
          <button
            type="button"
            onClick={() => void handleShare('kakao')}
            className="flex min-h-[62px] w-full items-center gap-3.5 rounded-[20px] bg-[#FEE500] px-5 py-3.5 text-left text-[17px] font-extrabold text-[#191600] shadow-[0_1px_2px_rgba(17,24,21,0.08)] transition active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
            data-testid="invite-share-kakao"
          >
            <ChatIcon />
            {copy.shareKakao}
          </button>

          <button
            type="button"
            onClick={() => void handleShare('copy')}
            className="btn-ghost min-h-[62px] w-full justify-start gap-3.5 rounded-[20px] px-5 text-[17px] font-extrabold"
            data-testid="invite-copy-link"
          >
            <LinkIcon />
            {copy.shareCopy}
          </button>

          <button
            type="button"
            onClick={() => void handleShare('sms')}
            className="btn-ghost min-h-[62px] w-full justify-start gap-3.5 rounded-[20px] px-5 text-[17px] font-extrabold"
            data-testid="invite-share-sms"
          >
            <SmsIcon />
            {copy.shareSms}
          </button>
        </section>

        <div className="mt-5 rounded-2xl bg-slate-50 px-4 py-3.5" data-testid="invite-link-card">
          <div className="text-[12px] font-bold text-muted">초대 링크</div>
          <div className="mt-1 break-all text-[13px] font-semibold leading-snug text-subink" data-testid="invite-link">
            {link || '초대 링크를 만드는 중…'}
          </div>
        </div>

        {onNext && (
          <div className="mt-auto pt-8">
            <button type="button" className="btn-soft btn-lg" onClick={onNext} data-testid="family-invite-next">
              {copy.nextLabel}
            </button>
          </div>
        )}
      </div>

      {toast && (
        <div
          className="pointer-events-none fixed inset-x-0 bottom-8 z-50 flex justify-center px-6"
          role="status"
          aria-live="polite"
        >
          <span
            className="rounded-full bg-ink px-5 py-3 text-[15px] font-bold text-canvas shadow-card"
            data-testid="invite-toast"
          >
            {toast}
          </span>
        </div>
      )}
    </div>
  );
}
