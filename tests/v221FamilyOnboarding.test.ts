import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error -- @types/node 미설치(번들 의존성 없음). 테스트 런타임(vitest/node)에는 Node 내장 모듈이 있다
import { readFileSync } from 'node:fs';
import { APP_VERSION } from '../src/lib/version';
import {
  FAMILY_ROLE_BADGE,
  PROMO_SLIDES,
  buildInviteLink,
  buildSmsHref,
  decideInviteShare,
  familyStatusHeadline,
  hasForbiddenPromoClaim,
  inviteMessage,
  inviteShareToast,
  inviteWelcomeCopy,
  isPendingMember,
  parseInviteQuery,
  promoSlidesCopy,
  resolveActiveChildMember,
  resolveJoinedMembers,
  resolveSelfMember,
  sortFamilyMembersForDisplay,
} from '../src/lib/family';
import { readOnboardingState } from '../src/lib/onboarding';

const read = (path: string): string => readFileSync(path, 'utf8');
const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const STORAGE_KEY = 'study-allowance-v1.8-mock-v2';
const NOW = 1_800_000_000_000;

interface MemStorage {
  data: Record<string, string>;
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
  clear: () => void;
  key: (index: number) => string | null;
  readonly length: number;
}

function makeStorage(initial: Record<string, string> = {}): MemStorage {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem: (key: string) => (key in data ? data[key] : null),
    setItem: (key: string, value: string) => {
      data[key] = String(value);
    },
    removeItem: (key: string) => {
      delete data[key];
    },
    clear: () => {
      for (const k of Object.keys(data)) delete data[k];
    },
    key: (index: number) => Object.keys(data)[index] ?? null,
    get length() {
      return Object.keys(data).length;
    },
  };
}

type StoreModule = typeof import('../src/data/mockStore');

async function loadFresh(storage: MemStorage, now: number): Promise<StoreModule> {
  vi.resetModules();
  vi.stubGlobal('localStorage', storage);
  const spy = vi.spyOn(Date, 'now').mockReturnValue(now);
  try {
    return await import('../src/data/mockStore');
  } finally {
    spy.mockRestore();
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// A. 순수 로직 — 초대 링크 · 문구 · 배지 · 공유 채널 · 홍보 슬라이드
// ---------------------------------------------------------------------------
describe('v2.0.21 초대 링크 — ?invite=<token>&role=<child|parent>', () => {
  it('BASE_URL 뒤에 start?invite=...&role=... 링크를 만든다 (슬래시 중복 없음)', () => {
    expect(buildInviteLink('https://kimsh81-sys.github.io/study-allowance-pwa/', 'c-ab12-cd34', 'child')).toBe(
      'https://kimsh81-sys.github.io/study-allowance-pwa/start?invite=C-AB12-CD34&role=child',
    );
    expect(buildInviteLink('https://study-allowance-pwa.pages.dev/', 'p-4m8d-2x7n', 'parent')).toBe(
      'https://study-allowance-pwa.pages.dev/start?invite=P-4M8D-2X7N&role=parent',
    );
    expect(buildInviteLink('https://study-allowance-pwa.pages.dev', 'P-4M8D-2X7N', 'parent')).toBe(
      'https://study-allowance-pwa.pages.dev/start?invite=P-4M8D-2X7N&role=parent',
    );
  });

  it('초대 링크 쿼리를 해석한다 — invite·role 이 둘 다 있어야 초대 링크다', () => {
    expect(parseInviteQuery('?invite=C-AB12-CD34&role=child')).toEqual({ code: 'C-AB12-CD34', role: 'child' });
    expect(parseInviteQuery('?invite=p-4m8d-2x7n&role=PARENT&splash=0')).toEqual({
      code: 'P-4M8D-2X7N',
      role: 'parent',
    });
    expect(parseInviteQuery('')).toBeNull();
    expect(parseInviteQuery('?invite=C-AB12-CD34')).toBeNull();
    expect(parseInviteQuery('?invite=C-AB12-CD34&role=teacher')).toBeNull();
    expect(parseInviteQuery('?role=child')).toBeNull();
  });

  it('초대 문구와 문자 링크(sms:) — 링크를 그대로 담는다', () => {
    const link = buildInviteLink('https://study-allowance-pwa.pages.dev/', 'C-AB12-CD34', 'child');
    expect(inviteMessage('child', link)).toContain('자녀');
    expect(inviteMessage('child', link)).toContain(link);
    expect(inviteMessage('parent', link)).toContain('부모');
    const sms = buildSmsHref(inviteMessage('child', link));
    expect(sms.startsWith('sms:?body=')).toBe(true);
    expect(decodeURIComponent(sms.slice('sms:?body='.length))).toContain(link);
  });
});

describe('v2.0.21 가입 직후 가족 초대 화면 문구 (원조 기획안 그대로)', () => {
  it('부모: "OOO님, 가입을 환영합니다. 용돈을 줄 자녀를 초대해주세요." + 자녀를 초대', () => {
    const copy = inviteWelcomeCopy('parent', '홍길동');
    expect(copy.greeting).toBe('홍길동님, 가입을 환영합니다.');
    expect(copy.headline).toBe('용돈을 줄 자녀를 초대해주세요.');
    expect(copy.targetRole).toBe('child');
  });

  it('자녀: "OOO님, 가입을 환영합니다. 용돈을 주실 부모님을 초대해주세요." + 부모님을 초대', () => {
    const copy = inviteWelcomeCopy('child', '홍아들');
    expect(copy.greeting).toBe('홍아들님, 가입을 환영합니다.');
    expect(copy.headline).toBe('용돈을 주실 부모님을 초대해주세요.');
    expect(copy.targetRole).toBe('parent');
  });

  it('초대 버튼 3종 이름은 카카오톡 공유 · 초대 링크 복사 · 문자/기타 공유 (구글·네이버 로그인 이름을 쓰지 않는다)', () => {
    const copy = inviteWelcomeCopy('parent', '엄마');
    expect([copy.shareKakao, copy.shareCopy, copy.shareSms]).toEqual(['카카오톡 공유', '초대 링크 복사', '문자/기타 공유']);
    for (const text of Object.values(copy)) {
      expect(text).not.toContain('Google');
      expect(text).not.toContain('네이버');
      expect(text).not.toContain('계속하기');
    }
  });

  it('가족 구성 현황 문구는 "OOO님의 가족 구성 현황입니다."다', () => {
    expect(familyStatusHeadline('홍길동')).toBe('홍길동님의 가족 구성 현황입니다.');
  });
});

describe('v2.0.21 역할 배지 — 부모(파랑) · 자녀(빨강)', () => {
  it('부모는 파랑(#2563EB), 자녀는 빨강(#DC2626) 계열이다', () => {
    expect(FAMILY_ROLE_BADGE.parent.label).toBe('부모');
    expect(FAMILY_ROLE_BADGE.child.label).toBe('자녀');
    const [pr, pg, pb] = [1, 3, 5].map((i) => parseInt(FAMILY_ROLE_BADGE.parent.bg.slice(i, i + 2), 16));
    const [cr, cg, cb] = [1, 3, 5].map((i) => parseInt(FAMILY_ROLE_BADGE.child.bg.slice(i, i + 2), 16));
    expect(pb).toBeGreaterThan(pr); // 파랑
    expect(pb).toBeGreaterThan(pg);
    expect(cr).toBeGreaterThan(cg); // 빨강
    expect(cr).toBeGreaterThan(cb);
  });
});

describe('v2.0.21 초대 공유 채널 결정', () => {
  it('카카오톡 공유는 모바일 공유시트(navigator.share) 우선, 없으면 링크 복사 폴백', () => {
    expect(decideInviteShare('kakao', { hasShare: true, hasClipboard: true })).toBe('share');
    expect(decideInviteShare('kakao', { hasShare: false, hasClipboard: true })).toBe('clipboard');
    expect(decideInviteShare('kakao', { hasShare: false, hasClipboard: false })).toBe('none');
  });

  it('초대 링크 복사는 클립보드, 문자/기타 공유는 sms: (공유시트 있으면 공유시트)', () => {
    expect(decideInviteShare('copy', { hasShare: true, hasClipboard: true })).toBe('clipboard');
    expect(decideInviteShare('copy', { hasShare: true, hasClipboard: false })).toBe('none');
    expect(decideInviteShare('sms', { hasShare: false, hasClipboard: true })).toBe('sms');
    expect(decideInviteShare('sms', { hasShare: true, hasClipboard: true })).toBe('share');
  });

  it('토스트 문구 — 복사/공유/문자/실패', () => {
    expect(inviteShareToast('copy', 'clipboard')).toBe('초대 링크를 복사했어요');
    expect(inviteShareToast('kakao', 'share')).toBe('공유 창을 열었어요');
    expect(inviteShareToast('sms', 'sms')).toBe('문자 앱을 열었어요');
    expect(inviteShareToast('copy', 'none')).toContain('복사');
  });
});

describe('v2.0.21 홍보·소개 슬라이드 4장', () => {
  it('4장이고 핵심 가치(스스로 공부→용돈 · 카메라 자동 확인 · 쉬는 시간 스쿼트 · 부모 승인 정산)를 담는다', () => {
    expect(PROMO_SLIDES).toHaveLength(4);
    const all = promoSlidesCopy().join('\n');
    expect(all).toContain('공부');
    expect(all).toContain('용돈');
    expect(all).toContain('카메라');
    expect(all).toContain('스쿼트');
    expect(all).toContain('승인');
    expect(all).toContain('정산');
    expect(PROMO_SLIDES.map((s) => s.id)).toEqual(['promo-1', 'promo-2', 'promo-3', 'promo-4']);
    expect(PROMO_SLIDES.map((s) => s.step)).toEqual(['스스로 공부하면', '카메라로 자동 확인', '쉬는 시간 미션', '부모 승인 한 번']);
  });

  it('과장·허위 표시 위험 문구가 없다', () => {
    for (const text of promoSlidesCopy()) {
      expect(hasForbiddenPromoClaim(text), text).toBe(false);
    }
  });
});

describe('v2.0.21 가족 구성원 상태 — 초대 대기 · 합류 · 활성 자녀', () => {
  const members = [
    { id: 'p1', role: 'parent' as const, display_name: '엄마' },
    { id: 'p2', role: 'parent' as const, display_name: '아빠', membership_status: 'pending' as const },
    { id: 'c1', role: 'child' as const, display_name: '지우' },
    { id: 'c2', role: 'child' as const, display_name: '민수', membership_status: 'pending' as const },
  ];

  it('초대 대기는 roles·합류 목록에서 빠지고, 합류한 가족만 활성 자녀로 고른다', () => {
    expect(isPendingMember(members[1])).toBe(true);
    expect(isPendingMember(members[0])).toBe(false);
    expect(resolveJoinedMembers(members, 'parent').map((m) => m.id)).toEqual(['p1']);
    expect(resolveJoinedMembers(members, 'child').map((m) => m.id)).toEqual(['c1']);
    expect(resolveActiveChildMember(members, null)?.id).toBe('c1');
    expect(resolveActiveChildMember(members, 'c2')?.id).toBe('c1'); // 아직 합류 안 한 자녀는 선택되지 않는다
  });

  it('본인 표시 — 부모 모드면 첫 합류 부모, 자녀 모드면 활성 자녀', () => {
    expect(resolveSelfMember(members, 'parent', null)?.id).toBe('p1');
    expect(resolveSelfMember(members, 'child', null)?.id).toBe('c1');
  });

  it('목록 순서는 부모(합류→대기) 먼저, 그 다음 자녀(합류→대기)', () => {
    expect(sortFamilyMembersForDisplay(members).map((m) => m.id)).toEqual(['p1', 'p2', 'c1', 'c2']);
  });
});

// ---------------------------------------------------------------------------
// B. 스토어 — 가족 추가(초대 대기) · 초대 링크 합류 · 부모 공동 권한 · 자녀 분리
// ---------------------------------------------------------------------------
describe('v2.0.21 스토어 — 가족 구성 · 초대 링크 합류 · 자녀 분리', () => {
  it('초기 상태는 activeChildId null, 기본 자녀는 기존 mem_child(단일 자녀 데이터 호환)', async () => {
    const mod = await loadFresh(makeStorage(), NOW);
    const s = mod.getAppState();
    expect(s.activeChildId).toBeNull();
    expect(mod.getActiveChildMember(s).id).toBe('mem_child');
    // 기존 시드 세션·원장은 모두 기본 자녀 것이다
    expect(s.sessions.every((x) => x.child_id === 'mem_child')).toBe(true);
  });

  it('예전 저장값(activeChildId·membership_status 없음)을 불러와도 기본 자녀가 유지된다', async () => {
    const storage = makeStorage();
    const seedMod = await loadFresh(makeStorage(), NOW);
    const legacy = { ...seedMod.createInitialState(new Date(NOW)) } as Record<string, unknown>;
    delete legacy.activeChildId;
    storage.data[STORAGE_KEY] = JSON.stringify(legacy);
    const mod = await loadFresh(storage, NOW);
    expect(mod.getAppState().activeChildId).toBeNull();
    expect(mod.getActiveChildMember(mod.getAppState()).id).toBe('mem_child');
    expect(mod.getAppState().sessions.every((x) => x.child_id === 'mem_child')).toBe(true);
  });

  it('이름 + 역할만 먼저 등록하면 초대 대기(pending)로 추가되고, 합류 목록에는 들어가지 않는다', async () => {
    const mod = await loadFresh(makeStorage(), NOW);
    const before = mod.getAppState().members.length;
    const pending = mod.addPendingFamilyMember({ name: ' 민수 ', role: 'child', now: new Date(NOW) });
    expect(pending.membership_status).toBe('pending');
    expect(pending.display_name).toBe('민수');
    expect(mod.getAppState().members).toHaveLength(before + 1);
    expect(resolveJoinedMembers(mod.getAppState().members, 'child').map((m) => m.display_name)).toEqual(['지우']);
    // 빈 이름·중복 이름은 거절
    expect(() => mod.addPendingFamilyMember({ name: '  ', role: 'child' })).toThrow();
    expect(() => mod.addPendingFamilyMember({ name: '지우', role: 'child' })).toThrow();
  });

  it('초대 대기 가족과 연결된 초대 링크로 합류하면 그 구성원이 joined 로 바뀐다', async () => {
    const mod = await loadFresh(makeStorage(), NOW);
    const pending = mod.addPendingFamilyMember({ name: '민수', role: 'child', now: new Date(NOW) });
    const invite = mod.createInvite('child', new Date(NOW), { targetMemberId: pending.id });
    expect(invite.target_member_id).toBe(pending.id);
    const res = mod.redeemInviteLink(invite.code, 'child', '민수', new Date(NOW + 60_000));
    expect(res.memberId).toBe(pending.id);
    const s = mod.getAppState();
    expect(s.members.find((m) => m.id === pending.id)?.membership_status).toBe('joined');
    expect(s.invites.find((i) => i.id === invite.id)?.used_at).not.toBeNull();
    expect(s.currentRole).toBe('child');
    expect(s.activeChildId).toBe(pending.id);
    expect(mod.getActiveChildMember(s).display_name).toBe('민수');
    // 1회용 — 같은 링크로 다시 합류할 수 없다
    expect(() => mod.redeemInviteLink(invite.code, 'child', '민수')).toThrow();
  });

  it('초대 링크 합류는 역할 선택 없이 링크의 역할로 — 자녀 2명이면 childId 로 기록·용돈이 분리된다', async () => {
    const mod = await loadFresh(makeStorage(), NOW);
    const invite = mod.createInvite('child', new Date(NOW));
    const res = mod.redeemInviteLink(invite.code, 'child', '민수', new Date(NOW + 60_000));
    const s = mod.getAppState();
    const newChildId = res.memberId;
    expect(newChildId).not.toBe('mem_child');
    expect(s.activeChildId).toBe(newChildId);
    // 새 자녀에게는 기존 기록·잔액이 따라오지 않는다
    expect(mod.getAppState().sessions.filter((x) => x.child_id === newChildId)).toHaveLength(0);
    expect(mod.getAppState().ledger.filter((e) => e.child_id === newChildId)).toHaveLength(0);
    expect(mod.getPayoutBuckets(mod.getAppState(), newChildId)).toHaveLength(0);
    // 기존 자녀의 기록·송금 묶음은 그대로 남는다
    expect(mod.getAppState().sessions.filter((x) => x.child_id === 'mem_child').length).toBeGreaterThan(0);
    expect(mod.getPayoutBuckets(mod.getAppState(), 'mem_child').length).toBeGreaterThan(0);
    // 자녀 전환
    mod.setActiveChild('mem_child');
    expect(mod.getActiveChildMember(mod.getAppState()).id).toBe('mem_child');
  });

  it('초대 링크의 역할이 다르면 합류를 거절한다', async () => {
    const mod = await loadFresh(makeStorage(), NOW);
    const invite = mod.createInvite('child', new Date(NOW));
    expect(() => mod.redeemInviteLink(invite.code, 'parent', '아빠')).toThrow();
    expect(() => mod.redeemInviteLink('C-NOPE-NOPE', 'child', '민수')).toThrow();
  });

  it('부모 2명 공동 권한 — 부모 초대 링크로 합류한 두 번째 부모도 같은 규칙을 수정·승인한다', async () => {
    const mod = await loadFresh(makeStorage(), NOW);
    const invite = mod.createInvite('parent', new Date(NOW));
    const res = mod.redeemInviteLink(invite.code, 'parent', '아빠', new Date(NOW + 60_000));
    const s = mod.getAppState();
    const parents = resolveJoinedMembers(s.members, 'parent');
    expect(parents.map((m) => m.display_name).sort()).toEqual(['아빠', '엄마'].sort());
    expect(s.currentRole).toBe('parent');
    expect(s.parentUnlockedAt).toBe(NOW + 60_000); // 합류 직후 부모 화면으로 바로 들어간다
    expect(res.memberId).toBeTruthy();
    // 두 번째 부모 이름으로 규칙을 바꿔도 공동 규칙에 그대로 반영된다
    mod.updateRules({ rate_per_hour: 3500 }, '아빠', new Date(NOW + 120_000));
    expect(mod.getAppState().rules.rate_per_hour).toBe(3500);
    expect(mod.getAppState().ruleHistory.some((rc) => rc.changed_by_name === '아빠' && rc.new_value === '3500')).toBe(true);
  });

  it('가족 삭제 — 초대 대기·여분 구성원은 지울 수 있고, 역할별 마지막 합류 구성원은 보호한다', async () => {
    const mod = await loadFresh(makeStorage(), NOW);
    const pending = mod.addPendingFamilyMember({ name: '민수', role: 'child', now: new Date(NOW) });
    mod.removeFamilyMember(pending.id);
    expect(mod.getAppState().members.some((m) => m.id === pending.id)).toBe(false);
    // 기본 자녀(지우)는 유일한 합류 자녀라 지울 수 없다
    expect(() => mod.removeFamilyMember('mem_child')).toThrow();
    // 두 번째 자녀가 합류하면 새 자녀는 지울 수 있고, 그때 activeChildId 는 기본 자녀로 돌아간다
    const invite = mod.createInvite('child', new Date(NOW));
    const res = mod.redeemInviteLink(invite.code, 'child', '민수', new Date(NOW + 60_000));
    expect(mod.getAppState().activeChildId).toBe(res.memberId);
    mod.removeFamilyMember(res.memberId);
    expect(mod.getAppState().activeChildId).toBe('mem_child');
    expect(mod.getActiveChildMember(mod.getAppState()).id).toBe('mem_child');
  });

  it('초대 링크로 합류하면 온보딩 완료가 저장된다 (합류 후 첫 화면이 온보딩으로 되돌아가지 않는다)', async () => {
    const storage = makeStorage();
    const mod = await loadFresh(storage, NOW);
    expect(storage.getItem('study-allowance-v1.8-gongbuyong-onboarding')).toBeNull();
    expect(readOnboardingState(storage as unknown as Parameters<typeof readOnboardingState>[0]).completed).toBe(false);
    // InviteJoinPage 가 하는 순서 그대로: redeemInviteLink → completeOnboarding(role)
    const onboarding = await import('../src/lib/onboarding');
    const invite = mod.createInvite('child', new Date(NOW));
    mod.redeemInviteLink(invite.code, 'child', '민수', new Date(NOW + 1_000));
    onboarding.completeOnboarding('child', {}, storage as unknown as Parameters<typeof onboarding.completeOnboarding>[2]);
    const saved = readOnboardingState(storage as unknown as Parameters<typeof readOnboardingState>[0]);
    expect(saved.completed).toBe(true);
    expect(saved.role).toBe('child');
  });
});

// ---------------------------------------------------------------------------
// C. 화면·라우팅 소스 검증
// ---------------------------------------------------------------------------
describe('v2.0.21 가입 직후 가족 초대 → 가족 구성 → 홈 흐름', () => {
  it('WelcomeFlowPage: 온보딩 카드 다음/건너뛰기 → 가족 초대 화면 → 가족 구성 현황 → 시작하기', () => {
    const welcome = stripComments(read('src/pages/WelcomeFlowPage.tsx'));
    expect(welcome).toContain("type Stage = 'login' | 'role' | 'onboarding' | 'family-invite' | 'family-members'");
    expect(welcome).toContain('<FamilyInvitePanel');
    expect(welcome).toContain('<FamilyMembersPanel');
    expect(welcome).toContain('onSkip={finish}');
    expect(welcome).toContain('data-testid="family-members-done"');
    // 온보딩 카드 건너뛰기도 가족 초대 화면으로 이어진다
    expect(welcome).toContain('onClick={goFamilyInvite}');
    expect(welcome).toContain("setStage('family-invite')");
    // 기존 대원칙 유지 — 온보딩 화면에 스플래시·카메라가 겹치지 않는다
    expect(welcome).not.toContain('SPLASH_MS');
    expect(welcome).not.toContain("'splash'");
    expect(welcome).not.toContain('StudyFocusCamera');
    expect(welcome).toContain("useState<Stage>('login')");
  });

  it('FamilyInvitePanel: 초대 버튼 3종 · 건너뛰기 · 초대 링크 공개 · 구글/네이버 로그인 문구 없음', () => {
    const panel = stripComments(read('src/components/FamilyInvitePanel.tsx'));
    expect(panel).toContain('data-testid="family-invite-skip"');
    expect(panel).toContain('data-testid="invite-share-kakao"');
    expect(panel).toContain('data-testid="invite-copy-link"');
    expect(panel).toContain('data-testid="invite-share-sms"');
    expect(panel).toContain('data-testid="invite-link"');
    expect(panel).toContain('data-testid="invite-toast"');
    expect(panel).toContain('navigator.share');
    expect(panel).toContain('navigator.clipboard');
    expect(panel).toContain('inviteWelcomeCopy');
    expect(panel).toContain('decideInviteShare');
    expect(panel).not.toContain('Google');
    expect(panel).not.toContain('네이버로');
    expect(panel).not.toContain('계속하기');
  });

  it('FamilyMembersPanel: 역할 배지(부모/자녀) · 초대 대기 · 추가하기 인라인 시트 · 삭제', () => {
    const panel = stripComments(read('src/components/FamilyMembersPanel.tsx'));
    expect(panel).toContain('familyStatusHeadline');
    expect(panel).toContain('FAMILY_ROLE_BADGE');
    expect(panel).toContain('data-testid="family-members-skip"');
    expect(panel).toContain('data-testid="family-add-open"');
    expect(panel).toContain('data-testid="family-add-sheet"');
    expect(panel).toContain('data-testid="family-add-name"');
    expect(panel).toContain('data-testid={`family-add-role-${r}`}');
    expect(panel).toContain('data-testid="family-add-save"');
    expect(panel).toContain('data-testid="family-add-invite"');
    expect(panel).toContain('초대 대기');
    expect(panel).toContain('＋ 추가하기');
    expect(panel).toContain('removeFamilyMember');
    expect(panel).toContain('addPendingFamilyMember');
  });

  it('App.tsx: 초대 링크면 온보딩 여부와 무관하게 슬라이드 → 합류 화면 · /family(가족 관리) 라우트 · 스플래시 오버레이 유지', () => {
    const app = stripComments(read('src/App.tsx'));
    expect(app).toContain("import { parseInviteQuery } from './lib/family';");
    expect(app).toContain('<InviteJoinPage key=');
    expect(app).toContain('const invite = parseInviteQuery(location.search);');
    expect(app.indexOf('if (invite)')).toBeLessThan(app.indexOf('if (onboardingDone)'));
    expect(app).toContain('<Route path="/family" element={<FamilyManagePage />} />');
    expect(app).toContain('<Route path="/start" element={<StartRoute />} />');
    expect(app).toContain("import { SplashScreen } from './components/SplashScreen';");
    expect(app.indexOf('<SplashScreen />')).toBeLessThan(app.indexOf('<BrowserRouter'));
  });

  it('InviteJoinPage: 홍보 슬라이드 먼저 → 역할 선택 없이 링크 역할로 바로 합류', () => {
    const page = stripComments(read('src/pages/InviteJoinPage.tsx'));
    expect(page).toContain("useState<'promo' | 'join'>('promo')");
    expect(page).toContain('<PromoSlides onDone={() => setStage(\'join\')} />');
    expect(page).toContain('redeemInviteLink(code, role, name)');
    expect(page).toContain('completeOnboarding(role)');
    expect(page).toContain('enterRole(role)');
    // 역할 선택 화면(ROLE_OPTIONS)은 없다
    expect(page).not.toContain('ROLE_OPTIONS');
    expect(page).not.toContain('role-card');
    expect(page).toContain("navigate(role === 'child' ? '/child/study' : '/parent/payouts'");
  });

  it('PromoSlides: 4장 스와이프·다음 버튼·우상단 건너뛰기 · 큼직한 글씨', () => {
    const slides = stripComments(read('src/components/PromoSlides.tsx'));
    expect(slides).toContain('data-testid="promo-slides"');
    expect(slides).toContain('data-testid="promo-skip"');
    expect(slides).toContain('data-testid="promo-next"');
    expect(slides).toContain('onTouchStart');
    expect(slides).toContain('onTouchEnd');
    expect(slides).toContain("if (e.key === 'ArrowRight') goNext()");
    expect(slides).toContain('PROMO_SLIDES');
    expect(slides).toContain('{isLast ? \'시작하기\' : \'다음\'}');
    expect(slides).toContain('text-[32px] font-extrabold');
  });

  it('설정·마이 메뉴에서 가족 관리(/family)로 언제든 다시 들어간다', () => {
    const parentMy = read('src/pages/ParentMyPage.tsx');
    const childMy = read('src/pages/ChildMyPage.tsx');
    for (const src of [parentMy, childMy]) {
      expect(src).toContain("to: '/family'");
      expect(src).toContain('가족 관리');
    }
    const manage = stripComments(read('src/pages/FamilyManagePage.tsx'));
    expect(manage).toContain('<FamilyMembersPanel');
    expect(manage).toContain('<FamilyInvitePanel');
    expect(manage).toContain('onInvite={(targetRole, memberId) =>');
  });

  it('자녀 화면은 활성 자녀(childId) 기준 — 기록·용돈·연속일·헤더 이름', () => {
    for (const file of ['src/pages/ChildRecordsPage.tsx', 'src/pages/ChildWalletPage.tsx', 'src/components/RoleLayout.tsx']) {
      const src = read(file);
      expect(src, file).toContain('getActiveChildMember');
    }
    expect(read('src/pages/ChildRecordsPage.tsx')).toContain('s.child_id === activeChild.id');
    expect(read('src/pages/ChildWalletPage.tsx')).toContain('e.child_id === activeChild.id');
    expect(read('src/pages/ChildWalletPage.tsx')).toContain('getPayoutBuckets(state, activeChild.id)');
  });

  it('부모 정산서: 자녀가 2명 이상이면 자녀 선택 칩으로 자녀별 정산을 본다', () => {
    const src = stripComments(read('src/pages/ParentReviewPage.tsx'));
    expect(src).toContain('const joinedChildren = state.members.filter((m) => m.role === \'child\' && !isPendingMember(m));');
    expect(src).toContain('state.sessions.filter((s) => s.child_id === child.id)');
    expect(src).toContain('state.ledger.filter((e) => e.child_id === child.id)');
    expect(src).toContain('getPayoutBuckets(state, child.id)');
    expect(src).toContain('data-testid="parent-child-filter"');
    expect(src).toContain('parent-child-chip-');
    expect(src).toContain('p.child_id === child.id');
  });

  it('mockStore: 공부 종료 적립은 활성 자녀, 송금 처리는 묶음 세션의 자녀로 기록한다', () => {
    const store = read('src/data/mockStore.ts');
    expect(store).toContain('const child = getActiveChildMember(state);');
    expect(store).toContain("childId: bucket.sessions[0]?.child_id ?? child.id");
    expect(store).toContain('export function getPayoutBuckets(current?: AppState, childId?: string)');
    expect(store).toContain('export function addPendingFamilyMember');
    expect(store).toContain('export function removeFamilyMember');
    expect(store).toContain('export function setActiveChild');
  });
});

describe('v2.0.21 버전 · 서비스워커', () => {
  it('APP_VERSION v2.0.21 · package 2.0.21 · sw.js 캐시 study-allowance-shell-v2.0.21', () => {
    expect(APP_VERSION).toBe('v2.0.21');
    expect(JSON.parse(read('package.json')).version).toBe('2.0.21');
    expect(JSON.parse(read('package-lock.json')).version).toBe('2.0.21');
    const sw = read('public/sw.js');
    expect(sw).toContain("study-allowance-shell-v2.0.21");
    expect(sw).not.toContain('study-allowance-shell-v2.0.20');
  });
});
