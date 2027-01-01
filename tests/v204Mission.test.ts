import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { EXERCISE_COPY } from '../src/lib/exercise';
import { PARENT_MISSION_COPY, PARENT_SQUAT_POINTS_COPY } from '../src/lib/parentSquatPoints';

const read = (path: string): string => readFileSync(path, 'utf8');

/** 주석을 뺀 실제 코드만 남긴다 — 화면에 렌더되는 문구를 정확히 검사하기 위함 */
const stripComments = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1').replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '');

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = `${dir}/${name}`;
    if (statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

const SQUAT_SNAPSHOT_TOKENS = [
  'squatPhotos',
  'SquatPhoto',
  'SquatSnapshot',
  'squat_photos',
  'squat_photo',
  'shouldAutoCaptureSquatSnapshot',
  'captureSquatPhotoDataUrl',
  'addSquatPhoto',
  'saveSquatPhotos',
  'loadSquatPhotos',
  '스쿼트 스냅샷',
  'squat-snapshot',
  'squat-photo',
];

// 레거시 정리: 구버전 기기에 남은 레거시 스쿼트 스냅샷 localStorage 키 2개만 선별 삭제하는
// 부팅 마이그레이션 모듈은 토큰 검사에서 예외로 둔다. 이 모듈에는 삭제할 키 리터럴 외에
// 활성 스쿼트 스냅샷 기능 코드가 없어야 하며, 아래 테스트로 따로 고정한다.
const LEGACY_PURGE_FILE = 'src/lib/purgeLegacySquatSnapshots.ts';

describe('v2.0.5 스쿼트 스냅샷 완전 제거', () => {
  it('squatPhotos 모듈 · 스냅샷 설정 카드 · 그 테스트 파일이 삭제됐다', () => {
    expect(existsSync('src/lib/squatPhotos.ts')).toBe(false);
    expect(existsSync('src/components/SquatSnapshotSettingCard.tsx')).toBe(false);
    expect(existsSync('tests/squatPhotos.test.ts')).toBe(false);
  });

  it('소스 전체에 squatPhotos · 스쿼트 스냅샷 · 스쿼트 사진 참조가 0건이다 (레거시 키 삭제 모듈 제외)', () => {
    const files = sourceFiles('src').filter((f) => f !== LEGACY_PURGE_FILE);
    const hits: string[] = [];
    for (const f of files) {
      // main.tsx는 부팅 시 레거시 키 삭제 함수를 import·호출하는 두 줄만 예외로 뺀다
      const text =
        f === 'src/main.tsx'
          ? read(f)
              .split('\n')
              .filter((line) => !line.includes('purgeLegacySquatSnapshots'))
              .join('\n')
          : read(f);
      for (const token of SQUAT_SNAPSHOT_TOKENS) {
        if (text.includes(token)) hits.push(`${f}: ${token}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it('레거시 키 삭제 모듈은 삭제 대상 키 리터럴 2개만 참조하고 활성 스쿼트 스냅샷 기능 코드가 없다', () => {
    const purge = read(LEGACY_PURGE_FILE);
    const purgeCode = stripComments(purge);
    expect(purgeCode).toContain('study_allowance_squat_photos_v1');
    expect(purgeCode).toContain('study_allowance_squat_photo_settings_v1');
    expect(purgeCode).not.toContain('localStorage.clear');
    expect(purgeCode).not.toContain('getUserMedia');
    expect(purgeCode).not.toContain('toDataURL');
    expect(purgeCode).not.toContain('squatPhotos');
  });

  it('부모 규칙: 스쿼트 스냅샷 카드/문구 0건, 공부용 저화질 스냅샷 토글은 유지', () => {
    const rules = read('src/pages/ParentRulesPage.tsx');
    expect(rules).not.toContain('SquatSnapshotSettingCard');
    expect(rules).not.toContain('스쿼트 스냅샷');
    expect(rules).not.toContain('squat-snapshot');
    // 기존 공부 랜덤 스냅샷 설정은 그대로
    expect(rules).toContain('testId="rule-snapshot-toggle"');
    expect(rules).toContain('저화질 스냅샷');
    expect(rules).toContain('저화질 스냅샷 (선택 동의)');
  });

  it('자녀 미션용: 스냅샷 자동 저장 로직 제거 · 사진 설정/저장 UI 0건 · 화면 문구에 사진/스냅샷 없음', () => {
    const child = read('src/pages/ChildMissionPage.tsx');
    for (const banned of [
      ...SQUAT_SNAPSHOT_TOKENS,
      'squat-photo-card',
      'squat-photo-toggle',
      'squat-photo-capture',
      'squat-photo-list',
      'squat-photo-delete',
      '스쿼트 인증 사진 저장',
      '사진 찍어 저장',
      '선택 동의',
      '하루 저장 매수',
      'captureSquatPhotoDataUrl',
      'addSquatPhoto',
      'saveSquatPhotos',
      'shouldAutoCaptureSquatSnapshot',
    ]) {
      expect(child, `자녀 미션용에 남으면 안 되는 것: ${banned}`).not.toContain(banned);
    }
    expect(child).not.toContain('<img');
    expect(child).not.toContain('type="file"');
    expect(child).not.toContain('role="switch"');
    const visible = stripComments(child);
    expect(visible).not.toContain('스냅샷');
    expect(visible).not.toContain('사진');
    expect(visible).not.toContain('로컬 기록');
    expect(visible).not.toContain('카메라 자동 인식은 아직');
  });

  it('자녀 미션용은 v2.0.9에서도 읽기 전용 기준 안내 · 심부름 준비 중 · 공유 자세 판독기를 유지한다 (설정 UI는 부모 규칙으로 이전)', () => {
    const child = read('src/pages/ChildMissionPage.tsx');
    expect(child).toContain('SquatPosturePanel');
    expect(child).toContain('data-testid="squat-progress-card"');
    expect(child).toContain('data-testid="squat-earned"');
    expect(child).toContain('data-testid="squat-applied-rule"');
    expect(child).toContain('data-testid="mission-chore-slot"');
    expect(child).toContain('formatSquatAppliedRule');
    expect(child).toContain('isZeroSquatReward');
    expect(child).toContain('EXERCISE_COPY.localNote');
    // v2.0.9 — 설정 컨트롤은 학생 화면에 남아 있지 않는다
    expect(child).not.toContain('data-testid="squat-reward-input"');
    expect(child).not.toContain('data-testid="squat-cap-input"');
    expect(child).not.toContain('data-testid="squat-max-daily-card"');
    expect(child).not.toContain('reward-${opt}');
  });
});

describe('v2.0.5 부모 미션용 (/parent/mission) — 10개당 10P · 하루 최대 100P · 사진 미저장', () => {
  it('라우트 · 부모 5탭에 연결돼 있다', () => {
    expect(existsSync('src/pages/ParentMissionPage.tsx')).toBe(true);
    const app = read('src/App.tsx');
    expect(app).toContain("import { ParentMissionPage } from './pages/ParentMissionPage'");
    expect(app).toContain('<Route path="mission" element={<ParentMissionPage />} />');
    expect(app).not.toContain('ParentSquatPointsCard');
  });

  const parent = read('src/pages/ParentMissionPage.tsx');

  it('자녀와 같은 스쿼트 자세 판독기 패널(SquatPosturePanel)을 쓴다', () => {
    expect(parent).toContain("import { SquatPosturePanel } from '../components/SquatPosturePanel'");
    expect(parent).toContain('prefix="parent-squat"');
    expect(parent).toContain('GongbuyongMascot');
    expect(parent).toContain('PARENT_MISSION_COPY');
    expect(parent).not.toContain('오늘의 미션');
    expect(PARENT_MISSION_COPY.full).toBe('나의 건강을 위한 스쿼트! 포인트선물');
    expect(parent).toContain('스쿼트');
  });

  it('부모 보상 규칙: 10개당 10P · 하루 최대 100P (100개) · 짧은 응원 포인트 배지 · 카메라 자동 인식(onCount)만 (v2.0.15 수동 기록 제거)', () => {
    expect(PARENT_SQUAT_POINTS_COPY.rule).toBe('10개당 10P · 하루 최대 100P (100개)');
    expect(PARENT_SQUAT_POINTS_COPY.badge).toBe('응원 포인트');
    expect(PARENT_SQUAT_POINTS_COPY.capReached).toBe('오늘 포인트 적립 완료 · 100/100P');
    // v2.0.15 — 수동 기록 라벨은 제거됐다
    expect('addOneLabel' in PARENT_SQUAT_POINTS_COPY).toBe(false);
    expect('addLabel' in PARENT_SQUAT_POINTS_COPY).toBe(false);
    expect('minusLabel' in PARENT_SQUAT_POINTS_COPY).toBe(false);
    expect('resetLabel' in PARENT_SQUAT_POINTS_COPY).toBe(false);
    expect(parent).toContain('copy.rule');
    expect(parent).toContain('data-testid="parent-squat-badge"');
    expect(parent).toContain('오늘 {summary.reps}개');
    expect(parent).toContain('capReps={PARENT_SQUAT_DAILY_MAX_REPS}');
    expect(parent).toContain('activeProgressNote={`${summary.todayPoints} / ${PARENT_SQUAT_DAILY_MAX_POINTS}P`}');
    expect(parent).not.toContain('parentSquatProgressLine');
    expect(parent).toContain('copy.totalLabel');
    expect(parent).toContain('copy.capReached');
    expect(parent).toContain('onCount={addOne}');
    expect(parent).toContain('addParentSquatReps(prev, toDateKey(new Date()), 1)');
    for (const banned of [
      'recordedLabel',
      'addOneLabel',
      'addTenLabel',
      'minusLabel',
      'resetLabel',
      'onAddTen',
      'onMinusTen',
      'onReset',
      'addOneDisabled',
      'addTenDisabled',
      'step(10)',
      'step(-10)',
    ]) {
      expect(parent, `부모 미션용에 남으면 안 되는 수동 기록 요소: ${banned}`).not.toContain(banned);
    }
  });

  it('부모 미션은 사진을 찍거나 저장하지 않고, 사족 문구도 없다', () => {
    for (const banned of [
      ...SQUAT_SNAPSHOT_TOKENS,
      'getUserMedia',
      'type="file"',
      'role="switch"',
      'data:image',
      'createObjectURL',
    ]) {
      expect(parent, `부모 미션용에 있으면 안 되는 것: ${banned}`).not.toContain(banned);
    }
    expect(parent).not.toContain('<img');
    const visible = stripComments(parent);
    for (const banned of ['사진', '현금 아님', '로컬 기록', '별도의 앱 응원', '준비 중']) {
      expect(visible, `부모 미션용 화면 문구에 남으면 안 되는 것: ${banned}`).not.toContain(banned);
    }
  });
});

describe('v2.0.5 공유 자세 판독기 패널 (SquatPosturePanel) — 온디바이스 카메라 자동 인식 (v2.0.15 수동 기록 제거)', () => {
  const panel = read('src/components/SquatPosturePanel.tsx');

  it('카메라 OFF: 운동 시작 메인 버튼 · 한 줄 구도 안내 · 사족 문구 없음', () => {
    expect(panel).toContain('EXERCISE_COPY.setupCue');
    expect(panel).toContain('EXERCISE_COPY.cameraStart');
    expect(panel).toContain('EXERCISE_COPY.cameraStop');
    expect(panel).not.toContain('EXERCISE_COPY.manualToggle');
    expect(panel).toContain("t('camera-start')");
    expect(panel).toContain("t('camera-stop')");
    expect(panel).toContain('aria-label="스쿼트 자세 판독기"');
    expect(panel).toContain("t('posture-panel')");
    const visible = stripComments(panel);
    for (const banned of [
      '기기 안에서만',
      '사진·영상 저장',
      '사진',
      '영상 저장',
      '직접 눌러 세는',
      '카메라 자동 인식은 아직',
      '준비 중',
      '현금 아님',
    ]) {
      expect(visible, `패널 문구에 남으면 안 되는 것: ${banned}`).not.toContain(banned);
    }
  });

  it('카메라 ON: 미러 비디오(playsInline muted autoPlay) + 스켈레톤 캔버스 + 상태/각도/카운트 배지 + 카메라 끄기', () => {
    expect(panel).toContain('useSquatPoseCamera');
    expect(panel).toContain("t('camera-video')");
    expect(panel).toContain('playsInline');
    expect(panel).toContain('muted');
    expect(panel).toContain('autoPlay');
    expect(panel).toContain('scale-x-[-1]');
    expect(panel).toContain('<canvas');
    expect(panel).toContain("t('pose-status')");
    expect(panel).toContain("t('pose-angle')");
    expect(panel).toContain("t('pose-count')");
    expect(panel).toContain("t('camera-error')");
    expect(panel).toContain('SQUAT_POSE_COPY.count');
    expect(panel).toContain('camera.countTick');
  });

  it('v2.0.15 — 수동 기록 토글·+1개/+10개 수동 추가 버튼·되돌리기/초기화 UI가 전면 제거됐다', () => {
    const visible = stripComments(panel);
    for (const banned of [
      '<details',
      '<summary',
      'manual-details',
      'manual-toggle',
      "t('plus-1')",
      "t('plus-10')",
      "t('minus')",
      "t('reset')",
      'recordedLabel',
      'onAddTen',
      'onMinusTen',
      'onReset',
      '수동 기록',
      '+1개',
      '+10개',
    ]) {
      expect(visible, `패널에 남으면 안 되는 수동 기록 요소: ${banned}`).not.toContain(banned);
    }
    expect(panel).toContain('onCount: () => void;');
    expect(panel).toContain('useSquatPoseCamera(onCount)');
    expect(panel).toContain("t('posture-reps')");
  });

  it('패널은 사진·스냅샷·localStorage 저장이 없다', () => {
    expect(panel).not.toContain('squatPhotos');
    expect(panel).not.toContain('<img');
    expect(panel).not.toContain('getUserMedia');
    expect(panel).not.toContain('localStorage');
    expect(panel).not.toContain('toDataURL');
  });
});

describe('v2.0.5 스쿼트 카메라 훅 (useSquatPoseCamera)', () => {
  const hook = read('src/lib/useSquatPoseCamera.ts');

  it(' getUserMedia(audio:false) → PoseLandmarker 판독 → 카운트 시 onCount 호출, 저장·전송 없음', () => {
    expect(hook).toContain('getUserMedia');
    expect(hook).toContain('audio: false');
    expect(hook).toContain('loadSquatPoseLandmarker');
    expect(hook).toContain('evaluateSquatFrame');
    expect(hook).toContain('onCountRef.current()');
    expect(hook).toContain('getTracks().forEach((t) => t.stop())');
    // 판독 결과를 저장하거나 외부로 보내지 않는다
    expect(hook).not.toContain('localStorage');
    expect(hook).not.toContain('toDataURL');
    expect(hook).not.toContain('indexedDB');
    expect(hook).not.toContain('fetch(');
    expect(hook).not.toContain('XMLHttpRequest');
    expect(hook).not.toContain('http://');
    expect(hook).not.toContain('https://');
    // 에러 시 친절한 배너 — v2.0.15 수동 기록 폴백 문구는 없다
    expect(hook).toContain('카메라를 켤 수 없어요');
    expect(hook).toContain('카메라 권한을 확인해 주세요');
    expect(stripComments(hook)).not.toContain('수동 기록');
  });
});

describe('v2.0.5 UI 문구 — 기타·조이스틱·게임기 0건 · 스쿼트 인증 사진 문구 없음', () => {
  it('objectDetect 내부 감지 라벨을 뺀 소스 전체에 기타/조이스틱/게임기 및 "스쿼트 인증 사진" 문구가 없다', () => {
    const files = sourceFiles('src').filter((f) => !f.endsWith('objectDetect.ts'));
    const hits: string[] = [];
    for (const f of files) {
      // v2.0.21 — 가족 초대 공유 버튼 이름 `문자/기타 공유`만 예외(악기 '기타' 아님)
      // v2.0.22 — 자연어 약속 종류 이름 `기타(설거지·학원 출석 등)`·`기타 약속`도 예외(악기 '기타' 아님)
      const text = stripComments(read(f))
        .split('문자/기타 공유').join('')
        .split('기타(설거지·학원 출석 등)').join('')
        .split('기타 약속').join('')
        .split('기타 이름').join('')
        .split("word: '기타'").join('')
        .split("label: '기타'").join('')
        .split("|| '기타'").join('');
      for (const word of ['기타', '조이스틱', '게임기', '스쿼트 인증 사진']) {
        if (text.includes(word)) hits.push(`${f}: ${word}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it('EXERCISE_COPY 에 스쿼트 사진·준비 중 문구가 없다', () => {
    const copy = EXERCISE_COPY as Record<string, string>;
    expect(copy.photoTitle).toBeUndefined();
    expect(copy.photoConsent).toBeUndefined();
    expect(copy.photoCapture).toBeUndefined();
    expect(copy.manualNote).toBeUndefined();
    expect(copy.manualLead).toBeUndefined();
    const all = Object.values(copy).join('\n');
    expect(all).not.toContain('인증 사진');
    expect(all).not.toContain('사진 찍어 저장');
    expect(all).not.toContain('준비 중이에요');
    expect(all).not.toContain('카메라 자동 인식은 아직');
  });
});
