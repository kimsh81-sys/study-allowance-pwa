// 아동 웹캠 화면 인증 · 자동판정 개인정보 문구 (Muse #rilm16 · #q2bbp5 법률 검토 반영)
// · 영상·얼굴 랜드마크는 기기(브라우저) 안에서만 처리하고 즉시 폐기 — 서버 저장·전송 없음
// · 마이크(음성) 권한은 요청하지 않음 (영상만 사용)
// · 계정과 연결된 최소 집계값은 개인정보로 보고 보호
// · 스냅샷은 웹캠 판정 동의와 분리된 선택 동의 · 촬영 후 7일 자동 삭제
// · 금지 문구(금감원·정부 보증·원천 차단·국내 저장·이의제기 …)는 쓰지 않는다
// 이 파일의 상수는 단위 테스트(tests/privacyCopy.test.ts)로 검증한다.

/** 스냅샷·결과 인증 보관 기간 — 촬영 후 7일 자동 삭제로 통일 (법률 검토 상한) */
export const SNAPSHOT_RETENTION_DAYS = 7;

/** 최소 집계 로그 항목 — 계정과 연결되면 개인정보에 해당한다 */
export const AGGREGATE_LOG_FIELDS = [
  '세션 시각',
  '카메라 활성 커버리지',
  '얼굴 확인 비율',
  '미검출·자리비움 집계',
  '확정(confirmed)·확인 대기(pending) 결과',
] as const;

export const PRIVACY_COPY = {
  // ── 자녀 공부 화면(웹캠 패널) — 짧은 한 줄 안내 ──
  cameraSubtitle: '고개 방향만 · 영상 저장 안 함 · 마이크 안 씀',
  cameraOnDeviceLine: '기기 안에서만 처리 후 폐기 · 영상 전송 없음 · 마이크 안 씀',
  cameraOffDeviceLine: '영상·얼굴 랜드마크는 기기 안에서만 처리 후 폐기 · 서버 저장·전송 없음',
  cameraOffMicLine: '음성은 수집하지 않고 마이크 권한도 요청하지 않아요(영상만)',
  cameraOffSnapshotLine: '스냅샷은 촬영 후 7일 자동 삭제 · 끄면 부모 확인·집계로 인증해요',
  cameraOffPendingLine: '확인 대기는 차감·벌칙이 아니라 확인이 더 필요한 상태예요',

  // ── 자녀용 쉬운 설명 (기록·마이) ──
  childSeeLine: '무엇을 봐요: 고개 방향만, 기기 안에서',
  childNoSaveLine: '저장 안 해요: 영상·얼굴 랜드마크·음성 (마이크 권한도 요청 안 함)',
  childWhoSeesLine: '누가 봐요: 부모님만 (집계 결과·스냅샷)',
  childWhenDeleteLine: '언제 지워요: 스냅샷은 촬영 후 7일 자동 삭제',
  childSnapshotLine:
    '스냅샷은 웹캠 판정 동의와 따로 선택하는 동의예요. 가족 등 제3자가 찍힐 수 있고, 끄면 부모 확인·집계로 인증해요.',
  childPendingLine: '확인 대기(pending)는 차감이나 벌칙이 아니라, 확인이 더 필요한 상태예요.',
  childMySummary:
    '카메라는 고개 방향만 기기 안에서 보고 영상·랜드마크는 저장·전송하지 않아요. 마이크 권한은 요청하지 않아요.',
  childMySummary2:
    '결과는 부모님만 보고, 스냅샷은 촬영 후 7일이면 자동으로 삭제돼요. 확인 대기는 벌칙이 아니라 더 확인이 필요한 상태예요.',

  // ── 기기 내 판정·마이크 미요청 상세 ──
  onDeviceProcessing:
    '얼굴 랜드마크와 원본 영상은 기기(브라우저) 안에서만 처리하고 바로 버려요. 서버에 저장·전송하지 않고, 같은 사람인지 대조하지도 않아요.',
  micNotRequested: '음성·오디오는 수집하지 않아요. 마이크 권한도 요청하지 않고 영상만 사용해요.',

  // ── 집계 로그 개인정보 안내 ──
  aggregateLogNotice:
    '세션 시각, 카메라 활성 커버리지, 얼굴 확인 비율, 미검출·자리비움 집계, 확정(confirmed)·확인 대기(pending) 결과 같은 최소 집계값만 계정과 연결해 보관하며 개인정보로 보호해요.',
  aggregateShort:
    '기록에는 세션 시각·커버리지·얼굴 확인 비율·자리비움 집계 같은 최소 집계값만 계정과 연결해 보관하고, 개인정보로 보호해요.',

  // ── 스냅샷(선택 동의 · 촬영 후 7일 자동 삭제) ──
  snapshotRetentionShort: '촬영 후 7일 자동 삭제',
  snapshotRetentionLine: '스냅샷은 촬영 후 7일이면 자동으로 삭제돼요.',
  snapshotConsentTitle: '스냅샷 선택 동의',
  snapshotConsentDesc:
    '웹캠 판정 동의와 별도로 위 토글로 켜고 꺼요 · 저화질 1장씩 · 촬영 후 7일 자동 삭제 · 부모만 열람 · 가족 등 제3자가 찍힐 수 있음 · 끄면 부모 확인·집계 기반으로 인증',
  snapshotConsentNote:
    '스냅샷은 웹캠 판정 동의와 따로 선택하는 동의예요. 가족 등 제3자가 찍힐 수 있고, 부모만 열람할 수 있어요. 끄면 부모 확인·집계 기반으로 인증해요.',

  // ── 부모 화면(규칙·동의 / 송금 대기) ──
  webcamConsentTitle: '웹캠 판정 동의 (화면 인증)',
  webcamConsentDesc:
    '고개 방향만 기기 안에서 판정 · 영상·얼굴 랜드마크 저장·전송 안 함 · 마이크 권한 요청 안 함 · 동일인 얼굴 대조 안 함',
  consentSplitNote:
    '웹캠 판정 동의와 스냅샷 선택 동의는 따로 받아요. 스냅샷을 거부해도 타이머·부모 확인은 그대로 쓸 수 있어요.',
  parentPendingNote:
    '확인 대기(pending) = 차감·벌칙이 아니라 확인이 더 필요한 상태예요. 승인하면 그대로 확정되고, 필요하면 차감할 수 있어요.',
  parentAdNote: '자녀 화면은 학습 문맥 광고만 · 공부 기록·자리비움 데이터로 광고 타기팅 안 함',

  // ── 시작 화면·온보딩 한 줄 안내 ──
  startPrinciples: [
    '· 웹캠 판정은 기기 안에서만 · 마이크 미요청 · 영상 저장 안 함',
    '· 스냅샷은 선택, 촬영 후 7일 자동 삭제',
  ],
  onboardingChildNote:
    '카메라는 고개 방향만 기기 안에서 보고, 영상·음성은 저장하지 않아요. 마이크도 켜지 않아요.',
  onboardingParentNote:
    '웹캠 영상·랜드마크는 기기 안에서만 판정 후 폐기 · 마이크 미요청 · 스냅샷은 선택(촬영 후 7일 자동 삭제)',
} as const;

/**
 * Muse 법률 검토 후속 3건(#lfz4ds) — 아직 확정되지 않은 값의 자리표시자 초안
 * · 집계 로그 보유 기간 · Supabase 저장 리전/국외 이전 · 열람·삭제·동의 철회 접수 채널
 * · 확정 전까지는 화면에 확정 고지로 노출하지 않는다(collectPrivacyCopy에 포함하지 않음).
 * · 값을 단정하지 않도록 [확정 전 초안] / "출시 전 확정 예정" 표시만 둔다.
 */
export const PRIVACY_DRAFT_MARKER = '[확정 전 초안]';
export const PRIVACY_DRAFT_PENDING_STATUS = '출시 전 확정 예정';

export const PRIVACY_FOLLOWUP_DRAFT = [
  {
    key: 'aggregate-log-retention',
    topic: '집계 로그 보유 기간',
    confirmed: false,
    text: `${PRIVACY_DRAFT_MARKER} 집계 로그 보유 기간은 ${PRIVACY_DRAFT_PENDING_STATUS}이에요. 확정되면 이 안내에 반영하고, 보유 기간이 지난 집계 로그는 자동으로 삭제해요.`,
  },
  {
    key: 'supabase-region-transfer',
    topic: '데이터 저장 리전 · 국외 이전 안내',
    confirmed: false,
    text: `${PRIVACY_DRAFT_MARKER} 서비스 데이터 저장 리전과 국외 이전 여부·이전 국가는 ${PRIVACY_DRAFT_PENDING_STATUS}이에요.`,
  },
  {
    key: 'rights-request-channel',
    topic: '열람·삭제·동의 철회 요청 경로',
    confirmed: false,
    text: `${PRIVACY_DRAFT_MARKER} 열람·삭제·동의 철회 요청 접수 채널은 ${PRIVACY_DRAFT_PENDING_STATUS}이에요.`,
  },
] as const;

export const PRIVACY_DRAFT_SECTION = {
  title: '개인정보 안내 준비 중 (초안)',
  intro: `${PRIVACY_DRAFT_MARKER} 아래 항목은 법률 검토 후속 사항으로, 세부 값은 ${PRIVACY_DRAFT_PENDING_STATUS}이에요.`,
} as const;

/** 초안 안내를 실제 화면에 노출할지 — 확정 전 기본 숨김 (VITE_SHOW_PRIVACY_DRAFT=true 일 때만) */
export function shouldShowPrivacyDraft(envValue?: string): boolean {
  return envValue === 'true';
}

export const SHOW_PRIVACY_FOLLOWUP_DRAFT = shouldShowPrivacyDraft(import.meta.env.VITE_SHOW_PRIVACY_DRAFT);

/** 초안 문구 전부 (금지 문구·미확정 값 단정 검사용) */
export function collectDraftPrivacyCopy(): string[] {
  return [
    PRIVACY_DRAFT_MARKER,
    PRIVACY_DRAFT_PENDING_STATUS,
    PRIVACY_DRAFT_SECTION.title,
    PRIVACY_DRAFT_SECTION.intro,
    ...PRIVACY_FOLLOWUP_DRAFT.flatMap((d) => [d.topic, d.text]),
  ];
}

/** 화면에 실제로 쓰는 개인정보 안내 문구 전부 (테스트·금지 문구 검사용) */
export function collectPrivacyCopy(): string[] {
  return [
    PRIVACY_COPY.cameraSubtitle,
    PRIVACY_COPY.cameraOnDeviceLine,
    PRIVACY_COPY.cameraOffDeviceLine,
    PRIVACY_COPY.cameraOffMicLine,
    PRIVACY_COPY.cameraOffSnapshotLine,
    PRIVACY_COPY.cameraOffPendingLine,
    PRIVACY_COPY.childSeeLine,
    PRIVACY_COPY.childNoSaveLine,
    PRIVACY_COPY.childWhoSeesLine,
    PRIVACY_COPY.childWhenDeleteLine,
    PRIVACY_COPY.childSnapshotLine,
    PRIVACY_COPY.childPendingLine,
    PRIVACY_COPY.childMySummary,
    PRIVACY_COPY.childMySummary2,
    PRIVACY_COPY.onDeviceProcessing,
    PRIVACY_COPY.micNotRequested,
    PRIVACY_COPY.aggregateLogNotice,
    PRIVACY_COPY.aggregateShort,
    PRIVACY_COPY.snapshotRetentionShort,
    PRIVACY_COPY.snapshotRetentionLine,
    PRIVACY_COPY.snapshotConsentTitle,
    PRIVACY_COPY.snapshotConsentDesc,
    PRIVACY_COPY.snapshotConsentNote,
    PRIVACY_COPY.webcamConsentTitle,
    PRIVACY_COPY.webcamConsentDesc,
    PRIVACY_COPY.consentSplitNote,
    PRIVACY_COPY.parentPendingNote,
    PRIVACY_COPY.parentAdNote,
    ...PRIVACY_COPY.startPrinciples,
    PRIVACY_COPY.onboardingChildNote,
    PRIVACY_COPY.onboardingParentNote,
  ];
}
