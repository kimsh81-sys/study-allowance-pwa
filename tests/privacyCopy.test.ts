import { describe, expect, it } from 'vitest';
import {
  AGGREGATE_LOG_FIELDS,
  PRIVACY_COPY,
  PRIVACY_DRAFT_MARKER,
  PRIVACY_DRAFT_PENDING_STATUS,
  PRIVACY_DRAFT_SECTION,
  PRIVACY_FOLLOWUP_DRAFT,
  SHOW_PRIVACY_FOLLOWUP_DRAFT,
  SNAPSHOT_RETENTION_DAYS,
  collectDraftPrivacyCopy,
  collectPrivacyCopy,
  shouldShowPrivacyDraft,
} from '../src/lib/privacyCopy';
import { FORBIDDEN_CLAIMS, containsForbiddenClaim } from '../src/lib/onboarding';
import { getAppState } from '../src/data/mockStore';

describe('아동 웹캠 개인정보·자동판정 문구 정렬 (Muse #rilm16·#q2bbp5)', () => {
  it('스냅샷 보관은 촬영 후 7일 자동 삭제로 통일되어 있다', () => {
    expect(SNAPSHOT_RETENTION_DAYS).toBe(7);
    const all = collectPrivacyCopy().join('\n');
    expect(all).toContain('촬영 후 7일');
    expect(all).toContain('자동 삭제');
    // 7일 외 다른 보관 일수를 안내하지 않는다
    expect(all).not.toMatch(/[1-6]일|[8-9]일|\d{2,}일/);

    const rules = getAppState().rules;
    expect(rules.snapshot_retention_days).toBe(SNAPSHOT_RETENTION_DAYS);
    expect(rules.proof_retention_days).toBe(SNAPSHOT_RETENTION_DAYS);
  });

  it('마이크(음성)를 요청하지 않고 영상만 쓴다는 점을 명시한다', () => {
    const all = collectPrivacyCopy().join('\n');
    expect(all).toMatch(/마이크/);
    expect(all).toMatch(/요청하지|요청 안 함|안 씀|안 켜요|미요청/);
    expect(all).toMatch(/음성/);
    expect(all).toMatch(/영상만/);
  });

  it('영상·랜드마크는 기기 안에서만 처리하고 저장·전송하지 않으며 동일인 대조도 안 한다', () => {
    const all = collectPrivacyCopy().join('\n');
    expect(PRIVACY_COPY.onDeviceProcessing).toMatch(/기기\(브라우저\) 안에서만/);
    expect(PRIVACY_COPY.onDeviceProcessing).toMatch(/바로 버려요/);
    expect(PRIVACY_COPY.onDeviceProcessing).toMatch(/서버에 저장·전송하지 않/);
    expect(PRIVACY_COPY.onDeviceProcessing).toMatch(/같은 사람인지 대조하지도 않/);
    expect(all).toMatch(/랜드마크/);
    expect(all).toMatch(/기기 안에서만/);
  });

  it('집계 로그를 계정과 연결되는 개인정보로 취급·보호한다고 안내한다', () => {
    const notice = PRIVACY_COPY.aggregateLogNotice;
    for (const field of AGGREGATE_LOG_FIELDS) {
      expect(notice).toContain(field);
    }
    expect(notice).toContain('세션 시각');
    expect(notice).toContain('커버리지');
    expect(notice).toContain('얼굴 확인 비율');
    expect(notice).toContain('자리비움');
    expect(notice).toContain('confirmed');
    expect(notice).toContain('pending');
    expect(notice).toContain('개인정보');
    expect(PRIVACY_COPY.aggregateShort).toContain('개인정보');
  });

  it('스냅샷은 웹캠 판정 동의와 분리된 선택 동의이고 7일 뒤 자동 삭제됨을 알린다', () => {
    expect(PRIVACY_COPY.consentSplitNote).toMatch(/웹캠 판정 동의.*스냅샷 선택 동의.*따로/);
    const snapshot = [
      PRIVACY_COPY.childSnapshotLine,
      PRIVACY_COPY.snapshotConsentDesc,
      PRIVACY_COPY.snapshotConsentNote,
      PRIVACY_COPY.cameraOffSnapshotLine,
    ].join('\n');
    expect(snapshot).toContain('7일');
    expect(snapshot).toContain('자동 삭제');
    expect(snapshot).toContain('제3자');
    expect(snapshot).toContain('부모만');
    expect(snapshot).toContain('부모 확인');
    expect(snapshot).toContain('집계');
  });

  it('pending을 차감·벌칙이 아니라 확인이 더 필요한 상태로 표현한다', () => {
    expect(PRIVACY_COPY.parentPendingNote).toMatch(/차감·벌칙이 아니라/);
    expect(PRIVACY_COPY.parentPendingNote).toContain('확인');
    expect(PRIVACY_COPY.childPendingLine).toMatch(/차감이나 벌칙이 아니라/);
    expect(PRIVACY_COPY.childPendingLine).toContain('확인이 더 필요한 상태');
    expect(PRIVACY_COPY.cameraOffPendingLine).toMatch(/벌칙이 아니라 확인이 더 필요한 상태/);
  });

  it('자녀 화면에 무엇을 보는지·저장하지 않는지·누가 보는지·언제 지우는지 쉬운 설명을 둔다', () => {
    expect(PRIVACY_COPY.childSeeLine).toMatch(/^무엇을 봐요/);
    expect(PRIVACY_COPY.childNoSaveLine).toMatch(/^저장 안 해요/);
    expect(PRIVACY_COPY.childWhoSeesLine).toMatch(/^누가 봐요/);
    expect(PRIVACY_COPY.childWhenDeleteLine).toMatch(/^언제 지워요/);
    expect(PRIVACY_COPY.childWhenDeleteLine).toContain('7일 자동 삭제');
    expect(PRIVACY_COPY.childMySummary).toContain('마이크 권한은 요청하지 않아요');
  });

  it('금지 문구(금감원·정부 보증·원천 차단·국내 저장·이의제기 등)가 개인정보 문구에 없다', () => {
    for (const claim of ['금감원', '정부 보증', '원천 차단', '국내 저장', '이의제기']) {
      expect(FORBIDDEN_CLAIMS).toContain(claim);
    }
    for (const text of collectPrivacyCopy()) {
      expect(containsForbiddenClaim(text), text).toBe(false);
      expect(text, text).not.toMatch(/금감원|정부\s*보증|원천\s*차단|국내\s*저장|이의\s*(제기|신청)/);
    }
    expect(PRIVACY_COPY.parentAdNote).toMatch(/타기팅 안 함/);
  });
});

describe('Muse 후속 3건 초안(#lfz4ds) — 미확정 값을 사실처럼 단정하지 않는다', () => {
  it('보유 기간·저장 리전/국외 이전·열람/삭제/철회 요청 경로 3건 초안이 있다', () => {
    expect(PRIVACY_FOLLOWUP_DRAFT).toHaveLength(3);
    expect(PRIVACY_FOLLOWUP_DRAFT.map((d) => d.key)).toEqual([
      'aggregate-log-retention',
      'supabase-region-transfer',
      'rights-request-channel',
    ]);
    for (const draft of PRIVACY_FOLLOWUP_DRAFT) {
      expect(draft.confirmed).toBe(false);
      expect(draft.text.startsWith(PRIVACY_DRAFT_MARKER)).toBe(true);
      expect(draft.text).toContain(PRIVACY_DRAFT_PENDING_STATUS);
    }
  });

  it('초안 어디에도 확정되지 않은 숫자·기간을 단정하지 않는다', () => {
    for (const text of collectDraftPrivacyCopy()) {
      // 구체적인 일수·개월·기간 숫자를 쓰지 않는다
      expect(text, text).not.toMatch(/\d/);
      expect(text, text).not.toMatch(/영구|무기한|평생/);
      // "N일 보관합니다"처럼 기간을 확정해 안내하지 않는다
      expect(text, text).not.toMatch(/기간[은는]?\s*\d/);
    }
  });

  it('초안이 국외 이전 국가·저장 리전을 사실처럼 적지 않는다', () => {
    for (const text of collectDraftPrivacyCopy()) {
      expect(text, text).not.toMatch(/국내\s*저장/);
      expect(text, text).not.toMatch(
        /한국|서울|일본|도쿄|미국|버지니아|싱가포르|아일랜드|ap-northeast|us-east|ap-southeast/i,
      );
      // 국외 이전 여부 자체를 단정하지 않고 "여부·국가는 확정 예정"으로만 적는다
      expect(text, text).not.toMatch(/국외로\s*(이전|전송)(합니다|해요|돼요|된다)/);
    }
    const transfer = PRIVACY_FOLLOWUP_DRAFT.find((d) => d.key === 'supabase-region-transfer')!;
    expect(transfer.text).toMatch(/국외 이전 여부/);
    expect(transfer.text).toContain(PRIVACY_DRAFT_PENDING_STATUS);
  });

  it('초안이 허위 이메일·주소·링크·버튼 같은 접수 채널을 만들지 않는다', () => {
    for (const text of collectDraftPrivacyCopy()) {
      expect(text, text).not.toMatch(/@|https?:\/\/|www\./);
      expect(text, text).not.toMatch(/이메일|메일|전화|카카오|폼|버튼|링크|QR/i);
    }
    const channel = PRIVACY_FOLLOWUP_DRAFT.find((d) => d.key === 'rights-request-channel')!;
    expect(channel.text).toContain('접수 채널');
    expect(channel.text).toContain(PRIVACY_DRAFT_PENDING_STATUS);
    expect(channel.topic).toMatch(/열람.*삭제.*동의 철회/);
  });

  it('초안은 금지 문구와 충돌하지 않는다', () => {
    for (const text of collectDraftPrivacyCopy()) {
      expect(containsForbiddenClaim(text), text).toBe(false);
      expect(text, text).not.toMatch(/금감원|정부\s*보증|원천\s*차단|국내\s*저장|이의\s*(제기|신청)/);
    }
  });

  it('확정 전에는 초안을 실제 개인정보 고지(collectPrivacyCopy)에 섞지 않고 화면에도 기본 숨김이다', () => {
    const live = collectPrivacyCopy();
    const drafts = collectDraftPrivacyCopy();
    const liveJoined = live.join('\n');
    for (const draft of PRIVACY_FOLLOWUP_DRAFT) {
      expect(live).not.toContain(draft.text);
      expect(liveJoined).not.toContain(draft.topic);
    }
    expect(liveJoined).not.toContain(PRIVACY_DRAFT_MARKER);
    expect(liveJoined).not.toContain(PRIVACY_DRAFT_SECTION.title);
    expect(liveJoined).not.toContain(PRIVACY_DRAFT_PENDING_STATUS);
    expect(drafts.length).toBeGreaterThan(0);

    // 노출 플래그는 명시적으로 켤 때만 true (기본 숨김)
    expect(shouldShowPrivacyDraft(undefined)).toBe(false);
    expect(shouldShowPrivacyDraft('')).toBe(false);
    expect(shouldShowPrivacyDraft('false')).toBe(false);
    expect(shouldShowPrivacyDraft('true')).toBe(true);
    expect(SHOW_PRIVACY_FOLLOWUP_DRAFT).toBe(false);
  });
});
