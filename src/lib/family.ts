// 공부하면 용돈줌 v2.0.21 — 가족 초대·구성·홍보 슬라이드 순수 로직
// · 초대 링크(`${BASE_URL}start?invite=<token>&role=<child|parent>)` 생성·해석
// · 가족 역할 배지(부모=파랑 · 자녀=빨강), 초대 대기(pending) 판별
// · 초대 공유 채널 결정(카카오톡 공유 · 초대 링크 복사 · 문자/기타 공유)
// · 가입 직후 가족 초대 화면 문구, 가족 구성 현황 문구, 홍보 슬라이드 4장
// 문구는 짧고 담백하게 — 과장·허위 표시 위험 문구(onboarding.FORBIDDEN_CLAIMS)는 쓰지 않는다.

import { containsForbiddenClaim } from './onboarding';
import type { Role } from '../types/v18';
import type { GongbuyongMascotVariant } from './onboarding';

// ---------------------------------------------------------------------------
// 역할 배지 — 부모(파랑) · 자녀(빨강)
// ---------------------------------------------------------------------------
export const FAMILY_ROLE_BADGE: Record<Role, { label: string; bg: string; text: string; softBg: string; softText: string }> = {
  parent: { label: '부모', bg: '#2563EB', text: '#FFFFFF', softBg: '#E3EDFF', softText: '#1D4ED8' },
  child: { label: '자녀', bg: '#DC2626', text: '#FFFFFF', softBg: '#FDE7E7', softText: '#B91C1C' },
};

export const FAMILY_ROLE_FILTER_TEXT: Record<Role, string> = {
  parent: '부모',
  child: '자녀',
};

// ---------------------------------------------------------------------------
// 가족 구성원 상태 (joined = 합류 완료 · pending = 초대 대기)
// ---------------------------------------------------------------------------
export type MembershipStatus = 'joined' | 'pending';

export interface FamilyMemberLike {
  id: string;
  role: Role;
  display_name: string;
  membership_status?: MembershipStatus;
}

export function isPendingMember(member: Pick<FamilyMemberLike, 'membership_status'>): boolean {
  return member.membership_status === 'pending';
}

export function isJoinedMember(member: Pick<FamilyMemberLike, 'membership_status'>): boolean {
  return member.membership_status !== 'pending';
}

export function resolveJoinedMembers<T extends Pick<FamilyMemberLike, 'role' | 'membership_status'>>(
  members: T[],
  role: Role,
): T[] {
  return members.filter((m) => m.role === role && isJoinedMember(m));
}

/** 현재 공부 중인 자녀 — activeChildId 가 합류한 자녀면 그 자녀, 아니면 첫 번째 합류 자녀 */
export function resolveActiveChildMember<T extends Pick<FamilyMemberLike, 'id' | 'role' | 'membership_status'>>(
  members: T[],
  activeChildId?: string | null,
): T | undefined {
  const joinedChildren = resolveJoinedMembers(members, 'child');
  if (activeChildId) {
    const picked = joinedChildren.find((m) => m.id === activeChildId);
    if (picked) return picked;
  }
  return joinedChildren[0] ?? members.find((m) => m.role === 'child');
}

/** 지금 화면을 보고 있는 본인 — 부모 모드면 첫 합류 부모, 자녀 모드면 현재 자녀 */
export function resolveSelfMember<T extends Pick<FamilyMemberLike, 'id' | 'role' | 'membership_status'>>(
  members: T[],
  viewerRole: Role,
  activeChildId?: string | null,
): T | undefined {
  if (viewerRole === 'child') return resolveActiveChildMember(members, activeChildId);
  const joinedParents = resolveJoinedMembers(members, 'parent');
  return joinedParents[0] ?? members.find((m) => m.role === 'parent');
}

/** 가족 목록 표시 순서 — 부모 먼저(합류 → 초대 대기), 그 다음 자녀(합류 → 초대 대기) */
export function sortFamilyMembersForDisplay<T extends Pick<FamilyMemberLike, 'role' | 'membership_status'>>(members: T[]): T[] {
  const rank = (m: T) => (m.role === 'parent' ? 0 : 2) + (isPendingMember(m) ? 1 : 0);
  return [...members].sort((a, b) => rank(a) - rank(b));
}

// ---------------------------------------------------------------------------
// 초대 링크 — `${BASE_URL}start?invite=<token>&role=<child|parent>`
// ---------------------------------------------------------------------------
function stripTrailingSlash(base: string): string {
  return base.replace(/\/+$/, '');
}

export function buildInviteLink(baseUrl: string, code: string, role: Role): string {
  const token = encodeURIComponent(code.trim().toUpperCase());
  return `${stripTrailingSlash(baseUrl)}/start?invite=${token}&role=${role}`;
}

export interface InviteQuery {
  code: string;
  role: Role;
}

/** `?invite=<token>&role=<child|parent>` — 둘 다 있어야 초대 링크로 본다 */
export function parseInviteQuery(search: string): InviteQuery | null {
  if (!search) return null;
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  } catch {
    return null;
  }
  const code = (params.get('invite') ?? '').trim();
  const role = (params.get('role') ?? '').trim().toLowerCase();
  if (!code) return null;
  if (role !== 'child' && role !== 'parent') return null;
  return { code: code.toUpperCase(), role };
}

/** 링크를 받은 사람에게 보여 줄 짧은 초대 문구 */
export function inviteMessage(targetRole: Role, link: string): string {
  const who = targetRole === 'child' ? '자녀' : '부모';
  return `공부하면 용돈줌에서 ${who}로 초대했어요. 아래 링크로 들어와 주세요.\n${link}`;
}

/** 문자 앱으로 초대 문구를 여는 sms: 링크 */
export function buildSmsHref(message: string): string {
  return `sms:?body=${encodeURIComponent(message)}`;
}

// ---------------------------------------------------------------------------
// 회원가입 직후 가족 초대 화면 · 가족 구성 현황 문구
// ---------------------------------------------------------------------------
export interface InviteWelcomeCopy {
  greeting: string;
  headline: string;
  targetRole: Role;
  shareKakao: string;
  shareCopy: string;
  shareSms: string;
  nextLabel: string;
}

export function inviteWelcomeCopy(myRole: Role, name: string): InviteWelcomeCopy {
  const who = name.trim() || (myRole === 'parent' ? '부모님' : '학생');
  if (myRole === 'parent') {
    return {
      greeting: `${who}님, 가입을 환영합니다.`,
      headline: '용돈을 줄 자녀를 초대해주세요.',
      targetRole: 'child',
      shareKakao: '카카오톡 공유',
      shareCopy: '초대 링크 복사',
      shareSms: '문자/기타 공유',
      nextLabel: '가족 구성 보기',
    };
  }
  return {
    greeting: `${who}님, 가입을 환영합니다.`,
    headline: '용돈을 주실 부모님을 초대해주세요.',
    targetRole: 'parent',
    shareKakao: '카카오톡 공유',
    shareCopy: '초대 링크 복사',
    shareSms: '문자/기타 공유',
    nextLabel: '가족 구성 보기',
  };
}

export function familyStatusHeadline(name: string): string {
  const who = name.trim() || '우리 가족';
  return `${who}님의 가족 구성 현황입니다.`;
}

// ---------------------------------------------------------------------------
// 초대 공유 채널 결정 — 카카오톡 공유(공유시트 → 폴백 링크 복사) · 링크 복사 · 문자/기타(sms: / 공유 폴백)
// ---------------------------------------------------------------------------
export type InviteShareKind = 'kakao' | 'copy' | 'sms';
export type InviteShareChannel = 'share' | 'clipboard' | 'sms' | 'none';

export function decideInviteShare(
  kind: InviteShareKind,
  caps: { hasShare: boolean; hasClipboard: boolean },
): InviteShareChannel {
  if (kind === 'copy') return caps.hasClipboard ? 'clipboard' : 'none';
  if (kind === 'sms') return caps.hasShare ? 'share' : 'sms';
  // kakao — 모바일 공유시트(navigator.share) 우선, 없으면 초대 링크 복사로 폴백
  if (caps.hasShare) return 'share';
  return caps.hasClipboard ? 'clipboard' : 'none';
}

export function inviteShareToast(kind: InviteShareKind, channel: InviteShareChannel): string {
  if (channel === 'clipboard') return '초대 링크를 복사했어요';
  if (channel === 'share') return kind === 'kakao' ? '공유 창을 열었어요' : '공유 창을 열었어요';
  if (channel === 'sms') return '문자 앱을 열었어요';
  return '공유할 수 없어요. 링크를 길게 눌러 복사해 주세요';
}

// ---------------------------------------------------------------------------
// 초대 합류 전 홍보·소개 슬라이드 4장 (스와이프·다음 버튼·건너뛰기)
// ---------------------------------------------------------------------------
export interface PromoSlide {
  id: string;
  step: string;
  title: string;
  body: string;
  mascot: GongbuyongMascotVariant;
  /** 슬라이드 원형 배경 강조색 (라이트·다크 공통에서 읽히는 토큰 클래스) */
  ring: string;
}

export const PROMO_SLIDES: PromoSlide[] = [
  {
    id: 'promo-1',
    step: '스스로 공부하면',
    title: '공부한 만큼\n용돈이 차곡차곡',
    body: '집중한 시간만 쌓여서 용돈으로 돌아와요.',
    mascot: 'trophy',
    ring: 'bg-mint-pale',
  },
  {
    id: 'promo-2',
    step: '카메라로 자동 확인',
    title: '휴대폰 카메라가\n공부를 지켜봐요',
    body: '딴짓하거나 자리를 비우면 바로 알려 줘요.',
    mascot: 'study',
    ring: 'bg-mint-pale',
  },
  {
    id: 'promo-3',
    step: '쉬는 시간 미션',
    title: '쉬는 시간엔\n스쿼트 한 번',
    body: '카메라 앞에서 가볍게 몸도 풀고 용돈도 받아요.',
    mascot: 'workout',
    ring: 'bg-warn-soft',
  },
  {
    id: 'promo-4',
    step: '부모 승인 한 번',
    title: '승인 한 번으로\n깔끔하게 정산',
    body: '부모님이 확인하고 누르면 송금까지 한 번에 끝나요.',
    mascot: 'shield',
    ring: 'bg-mint-pale',
  },
];

export function promoSlidesCopy(): string[] {
  return PROMO_SLIDES.flatMap((s) => [s.step, s.title, s.body]);
}

/** 홍보 슬라이드 문구에 과장·허위 표시 위험 문구가 없는지 (테스트·검수용) */
export function hasForbiddenPromoClaim(text: string): boolean {
  return containsForbiddenClaim(text);
}
