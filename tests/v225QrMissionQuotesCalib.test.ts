import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import jsQR from 'jsqr';
import { APP_VERSION } from '../src/lib/version';
import { EXERCISE_COPY } from '../src/lib/exercise';
import { PARENT_MISSION_COPY } from '../src/lib/parentSquatPoints';
import {
  PC_REMITTANCE_QR_GUIDE,
  QR_ERROR_CORRECTION_LEVEL,
  QR_QUIET_ZONE,
  buildAccountAmountCopyText,
  buildAccountCopyText,
  buildAmountCopyText,
  buildQrMatrix,
  buildQrSvgGeometry,
  buildTransferDeepLink,
  isMobileRemittanceClient,
  resolveRemittanceDeviceKind,
  type QrMatrix,
} from '../src/lib/remittance';

const read = (path: string): string => readFileSync(path, 'utf8');

afterEach(() => {
  vi.unstubAllGlobals();
});

const ACCOUNT = {
  bank: '토스뱅크',
  accountNumber: '1000-1234-5678',
  holder: '지우(보호자 엄마)',
  tossDeepLinkBase: 'supertoss://send',
  amount: 12500,
};

/** QR 행렬을 흑백 RGBA 이미지로 그려 jsQR 로 실제 디코딩한다 (가짜 그림이 아님을 증명) */
function rasterize(matrix: QrMatrix, scale = 6, quiet = QR_QUIET_ZONE) {
  const total = (matrix.size + quiet * 2) * scale;
  const data = new Uint8ClampedArray(total * total * 4).fill(255);
  for (let row = 0; row < matrix.size; row += 1) {
    for (let col = 0; col < matrix.size; col += 1) {
      if (!matrix.modules[row * matrix.size + col]) continue;
      for (let dy = 0; dy < scale; dy += 1) {
        for (let dx = 0; dx < scale; dx += 1) {
          const x = (col + quiet) * scale + dx;
          const y = (row + quiet) * scale + dy;
          const idx = (y * total + x) * 4;
          data[idx] = 0;
          data[idx + 1] = 0;
          data[idx + 2] = 0;
          data[idx + 3] = 255;
        }
      }
    }
  }
  return { data, width: total, height: total };
}

// ---------------------------------------------------------------------------
// A. PC·모바일 분기 + QR + 복사 문자열
// ---------------------------------------------------------------------------
describe('v2.0.25 PC·노트북 송금 — PC/모바일 분기 · 실제 QR · 원클릭 복사', () => {
  it('모바일 UA·아이패드는 mobile, PC·노트북은 pc 로 나눈다', () => {
    expect(resolveRemittanceDeviceKind('Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile')).toBe('mobile');
    expect(resolveRemittanceDeviceKind('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148')).toBe('mobile');
    expect(resolveRemittanceDeviceKind('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe('mobile');
    expect(resolveRemittanceDeviceKind('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe('pc');
    expect(resolveRemittanceDeviceKind('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('pc');
    expect(resolveRemittanceDeviceKind('')).toBe('pc');
    // navigator 가 없는 테스트(노드) 환경은 PC 로 본다
    expect(isMobileRemittanceClient()).toBe(false);
  });

  it('송금 딥링크는 등록된 tossDeepLinkBase 에 amount·bank·account(숫자만)를 붙인다', () => {
    expect(buildTransferDeepLink(ACCOUNT)).toBe(
      'supertoss://send?amount=12500&bank=%ED%86%A0%EC%8A%A4%EB%B1%85%ED%81%AC&account=100012345678',
    );
    // 송금 URL 이 비어 있으면 supertoss:// 로 안내한다
    expect(buildTransferDeepLink({ ...ACCOUNT, tossDeepLinkBase: '' })).toBe(
      'supertoss://send?amount=12500&bank=%ED%86%A0%EC%8A%A4%EB%B1%85%ED%81%AC&account=100012345678',
    );
    // 금액은 정수 원 단위로 반올림하고 음수는 0
    expect(buildTransferDeepLink({ ...ACCOUNT, amount: 1200.6 })).toContain('amount=1201&');
    expect(buildTransferDeepLink({ ...ACCOUNT, amount: -50 })).toContain('amount=0&');
  });

  it('복사 문자열: 계좌(기존) · 금액(기존) · 계좌·금액 조합(신규)', () => {
    expect(buildAccountCopyText(ACCOUNT)).toBe('토스뱅크 1000-1234-5678 지우(보호자 엄마)');
    expect(buildAmountCopyText(ACCOUNT)).toBe('12500');
    expect(buildAccountAmountCopyText(ACCOUNT)).toBe('토스뱅크 1000-1234-5678 지우(보호자 엄마) 12,500원');
    expect(buildAccountAmountCopyText({ ...ACCOUNT, bank: '카카오뱅크', accountNumber: '3333-01-1234567', holder: '김지우', amount: 3000 })).toBe(
      '카카오뱅크 3333-01-1234567 김지우 3,000원',
    );
  });

  it('QR: qrcode 라이브러리 행렬을 실제 스캔 가능한 QR 로 만들고 jsQR 로 원문이 그대로 디코딩된다', () => {
    const deepLink = buildTransferDeepLink(ACCOUNT);
    const matrix = buildQrMatrix(deepLink);
    // QR 규격: 한 변 = 17 + 4×버전, 최소 21 모듈
    expect(matrix.size).toBeGreaterThanOrEqual(21);
    expect((matrix.size - 17) % 4).toBe(0);
    expect(matrix.modules).toHaveLength(matrix.size * matrix.size);
    expect(QR_ERROR_CORRECTION_LEVEL).toBe('M');
    // 좌상단 파인더 패턴(7×7 검은 테두리 + 흰 고리 + 3×3 검은 중심)이 실제로 그려져 있다
    expect(matrix.modules[0]).toBe(true);
    expect(matrix.modules[6]).toBe(true);
    expect(matrix.modules[1 * matrix.size + 1]).toBe(false);
    expect(matrix.modules[3 * matrix.size + 3]).toBe(true);
    expect(matrix.modules[6 * matrix.size + 6]).toBe(true);

    const raster = rasterize(matrix);
    const decoded = jsQR(raster.data, raster.width, raster.height);
    expect(decoded).not.toBeNull();
    expect(decoded?.data).toBe(deepLink);
  });

  it('QR SVG path: 여백 4모듈 포함 viewBox, 검은 모듈과 정확히 같은 면적을 그린다', () => {
    const deepLink = buildTransferDeepLink(ACCOUNT);
    const matrix = buildQrMatrix(deepLink);
    const geom = buildQrSvgGeometry(matrix);
    expect(QR_QUIET_ZONE).toBe(4);
    expect(geom.total).toBe(matrix.size + 8);
    expect(geom.viewBox).toBe(`0 0 ${matrix.size + 8} ${matrix.size + 8}`);
    expect(geom.path.startsWith('M')).toBe(true);
    expect(geom.path.endsWith('z')).toBe(true);
    // path 의 h{len}·v1 면적 합 = 검은 모듈 수
    const darkCount = matrix.modules.filter(Boolean).length;
    const drawn = [...geom.path.matchAll(/h(\d+)v1/g)].reduce((sum, m) => sum + Number(m[1]), 0);
    expect(drawn).toBe(darkCount);
    // 검은 모듈이 없는 가짜 그림이 아니다
    expect(darkCount).toBeGreaterThan(matrix.size * matrix.size * 0.3);
  });

  it('TransferHelperCard: 모바일은 기존 딥링크 <a>, PC 는 PcRemittanceModal 을 연다', () => {
    const card = read('src/components/TransferHelperCard.tsx');
    expect(card).toContain('isMobileRemittanceClient');
    expect(card).toContain('data-testid="toss-send-link"');
    expect(card).toContain('href={deepLink}');
    expect(card).toContain('data-testid="toss-send-pc-button"');
    expect(card).toContain('setPcModalOpen(true)');
    expect(card).toContain('<PcRemittanceModal');
    expect(card).toContain('buildTransferDeepLink');
    expect(card).toContain('buildAccountCopyText');
    expect(card).toContain('buildAmountCopyText');
    // `송금 완료 처리` → 기존 송금 완료 확인 단계(confirming)로 이어진다
    expect(card).toContain('setConfirming(true)');
    expect(card).toContain('onMarkSent({ method: \'manual_transfer\'');
    // 모달에서 쓰는 세 버튼의 핸들러가 카드에 연결돼 있다
    expect(card).toContain('onComplete={() => {');
    expect(card).toContain('onClose={() => setPcModalOpen(false)}');
  });

  it('PcRemittanceModal: 안내 1줄 · QR SVG · 계좌·금액 복사 · 송금 링크 복사 · 송금 완료 처리', () => {
    const modal = read('src/components/PcRemittanceModal.tsx');
    expect(PC_REMITTANCE_QR_GUIDE).toBe('휴대폰 카메라로 찍으면 송금 화면이 열려요');
    expect(modal).toContain('PC_REMITTANCE_QR_GUIDE');
    expect(modal).toContain('buildQrMatrix(deepLink)');
    expect(modal).toContain('buildQrSvgGeometry');
    expect(modal).toContain('<svg');
    expect(modal).toContain('data-testid="remit-qr"');
    expect(modal).toContain('data-qr-payload={deepLink}');
    expect(modal).toContain('계좌·금액 복사');
    expect(modal).toContain('buildAccountAmountCopyText');
    expect(modal).toContain('송금 링크 복사');
    expect(modal).toContain('copyTextToClipboard(deepLink)');
    expect(modal).toContain('송금 완료 처리');
    expect(modal).toContain('onClick={onComplete}');
    expect(modal).toContain('data-testid="remit-toast"');
    // 가짜 그림·하드코딩 QR 금지: QR 은 항상 라이브러리 행렬에서 만든다
    expect(modal).not.toContain('data:image/png;base64');
    const pkg = JSON.parse(read('package.json')) as { dependencies: Record<string, string> };
    expect(pkg.dependencies.qrcode).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// B. 부모 미션용 문구 교체
// ---------------------------------------------------------------------------
describe('v2.0.25 부모 미션용 문구 — 나의 건강을 위한 스쿼트! 포인트선물', () => {
  it('문구 상수와 화면이 승인 문구 그대로이고, 부모 화면의 옛 문구는 사라졌다', () => {
    expect(PARENT_MISSION_COPY).toEqual({
      lead: '나의 건강을 위한 스쿼트!',
      title: '포인트선물',
      full: '나의 건강을 위한 스쿼트! 포인트선물',
    });
    const parent = read('src/pages/ParentMissionPage.tsx');
    expect(parent).toContain('PARENT_MISSION_COPY.lead');
    expect(parent).toContain('PARENT_MISSION_COPY.title');
    expect(parent).toContain('data-testid="parent-mission-title"');
    expect(parent).not.toContain('오늘의 미션');
    expect(parent).not.toMatch(/>\s*스쿼트\s*</);
  });

  it('자녀 미션용 문구는 기존 그대로다', () => {
    const child = read('src/pages/ChildMissionPage.tsx');
    expect(child).toContain('오늘의 미션');
    expect(child).toContain('EXERCISE_COPY.title');
    expect(EXERCISE_COPY.title).toBe('스쿼트');
    expect(child).not.toContain('PARENT_MISSION_COPY');
    expect(child).not.toContain('포인트선물');
  });
});

// ---------------------------------------------------------------------------
// C. 명언 배너(QuoteBanner) 주요 탭 통일 — 마이/설정은 미노출
// ---------------------------------------------------------------------------
describe('v2.0.25 명언 배너 — 주요 6탭 노출 · 마이/설정 제외', () => {
  const EXPOSED: Array<{ file: string; audience: 'child' | 'parent' }> = [
    { file: 'src/pages/ChildStudyPage.tsx', audience: 'child' },
    { file: 'src/pages/ChildMissionPage.tsx', audience: 'child' },
    { file: 'src/pages/ParentMissionPage.tsx', audience: 'parent' },
    { file: 'src/pages/ParentReviewPage.tsx', audience: 'parent' },
    { file: 'src/pages/ParentRulesPage.tsx', audience: 'parent' },
    { file: 'src/pages/ParentLedgerPage.tsx', audience: 'parent' },
  ];

  it('주요 탭 6곳 모두 QuoteBanner 를 import 하고 알맞은 audience 풀로 그린다', () => {
    for (const { file, audience } of EXPOSED) {
      const src = read(file);
      expect(src, file).toContain("import { QuoteBanner } from '../components/QuoteBanner'");
      expect(src, file).toContain('<QuoteBanner');
      expect(src, file).toContain(`audience="${audience}"`);
      expect(src, file).toMatch(/ownerId=\{/);
    }
    expect(EXPOSED).toHaveLength(6);
  });

  it('마이(자녀)와 설정(부모)에는 QuoteBanner 가 없고 좋아요한 글귀 메뉴만 남는다', () => {
    const childMy = read('src/pages/ChildMyPage.tsx');
    const parentMy = read('src/pages/ParentMyPage.tsx');
    for (const [file, src] of [
      ['ChildMyPage', childMy],
      ['ParentMyPage', parentMy],
    ] as const) {
      expect(src, file).not.toContain('QuoteBanner');
      expect(src, file).toContain('좋아요한 글귀');
    }
    expect(childMy).toContain("to: '/child/quotes'");
    expect(parentMy).toContain("to: '/parent/quotes'");
  });

  it('배너 공통 요소: ❤️ 좋아요 · — 저자, 〈책 제목〉 출처 · 로테이션(› 다음 글귀) 유지', () => {
    const banner = read('src/components/QuoteBanner.tsx');
    expect(banner).toContain('aria-label="좋아요"');
    expect(banner).toContain('formatQuoteAttribution');
    expect(banner).toContain('advanceQuote');
    expect(banner).toContain('data-testid="quote-author"');
    expect(banner).toContain('data-testid="quote-next"');
  });
});

// ---------------------------------------------------------------------------
// D. 음성 캘리브레이션은 `자세 조정` 을 눌렀을 때만
// ---------------------------------------------------------------------------
describe('v2.0.25 자세 캘리브레이션 — 공부 시작 시 자동 실행 없음 · 자세 조정 클릭 시에만', () => {
  const cam = read('src/components/StudyFocusCamera.tsx');
  const study = read('src/pages/ChildStudyPage.tsx');

  it('세션 시작 시 자동 캘리브레이션·자동 기기 선택 모달 효과가 없다', () => {
    expect(cam).not.toContain('if (getCalibrationProfile(kind)) return;');
    expect(cam).not.toContain('if (!selectedCameraDevice) setDevicePickerOpen(true)');
    expect(cam).not.toContain('calibrationAutoAttemptedRef');
    // 기준점이 없어도 세션 마운트만으로 beginCalibration 이 불리지 않는다
    // `beginCalibration(` 호출은 ① handleSelectDevice(자세 조정 → 기기 선택) ② no_face `다시 맞추기` 두 곳뿐이다
    const calls = cam.split('beginCalibration(').length - 1;
    expect(calls).toBe(2);
    expect(cam).toContain('beginCalibration(kind);');
    expect(cam).toContain('onClick={() => beginCalibration(calibration.kind)}');
    expect(cam).toContain('setCalibrationProfile(run.kind, profile)');
    // 스쿼트/공부 시작 화면에는 캘리브레이션 모달·오디오가 없다
    expect(study).not.toContain('calib-start.mp3');
    expect(study).not.toContain('calibration-overlay');
  });

  it('`자세 조정` 버튼은 기기 선택 모달을 열고, 기기를 고르면 그때만 2초 캘리브레이션을 시작한다', () => {
    const adjustIdx = cam.indexOf('data-testid="posture-adjust-button"');
    expect(adjustIdx).toBeGreaterThan(-1);
    const before = cam.slice(Math.max(0, adjustIdx - 400), adjustIdx);
    const after = cam.slice(adjustIdx, adjustIdx + 600);
    expect(before).toContain('onClick={() => setDevicePickerOpen(true)}');
    expect(after).toContain('자세 조정');
    expect(cam).toContain('const handleSelectDevice = useCallback((kind: CameraDeviceKind) => {');
    expect(cam).toContain('setSelectedCameraDevice(kind);');
    expect(cam).toContain('beginCalibration(kind);');
    expect(cam).toContain('onSelect={handleSelectDevice}');
    // 기기 선택 모달 + calib-start.mp3 오디오는 그대로 연결돼 있다
    expect(cam).toContain("new Audio(calibrationAudioUrl('calib-start.mp3'))");
    expect(cam).toContain('<CameraDevicePicker');
  });

  it('홈의 `뭘로 판정하나요?` 1회 선택은 유지되고, 선택 후 캘리브레이션 자동 실행 없이 바로 시작한다', () => {
    expect(study).toContain('if (!selectedCameraDevice)');
    expect(study).toContain('CAMERA_DEVICE_QUESTION');
    expect(study).toContain('setSelectedCameraDevice(kind)');
    expect(study).toContain('startTimer(');
    expect(study).not.toContain('beginCalibration');
    // 세션은 기기 선택값이 없어도 기본 phone_tablet 기준으로 판정한다
    expect(cam).toContain("selectedDeviceRef.current = selectedCameraDevice ?? 'phone_tablet';");
  });
});

// ---------------------------------------------------------------------------
// E. 버전 · 서비스워커
// ---------------------------------------------------------------------------
describe('v2.0.25 버전 · sw.js 캐시', () => {
  it('APP_VERSION v2.0.25 · package 2.0.25 · sw.js study-allowance-shell-v2.0.25 (오디오·quotes 프리캐시 유지)', () => {
    expect(APP_VERSION).toBe('v2.0.25');
    expect(JSON.parse(read('package.json')).version).toBe('2.0.25');
    expect(JSON.parse(read('package-lock.json')).version).toBe('2.0.25');
    const sw = read('public/sw.js');
    expect(sw).toContain('study-allowance-shell-v2.0.25');
    expect(sw).not.toContain('study-allowance-shell-v2.0.24');
    expect(sw).toContain("new URL('audio/calib-start.mp3', BASE_URL)");
    expect(sw).toContain("new URL('audio/calib-done.mp3', BASE_URL)");
    expect(sw).toContain("new URL('quotes.json', BASE_URL)");
  });
});
