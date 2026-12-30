import { describe, expect, it } from 'vitest';
// @ts-expect-error -- @types/node 미설치(번들 의존성 없음). 테스트 런타임(vitest/node)에는 Node 내장 모듈이 있다
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { EXERCISE_COPY } from '../src/lib/exercise';
import {
  DEFAULT_SQUAT_PHOTO_MAX_PER_DAY,
  SQUAT_PHOTO_MAX_PER_DAY_OPTIONS,
  SQUAT_SNAPSHOT_COPY,
} from '../src/lib/squatPhotos';
import { PARENT_SQUAT_POINTS_COPY } from '../src/lib/parentSquatPoints';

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

describe('v2.0.4 자녀 미션용 — 사진 설정/저장 카드 전면 제거 · 조용한 스냅샷만', () => {
  const child = read('src/pages/ChildMissionPage.tsx');

  it('자녀 화면에 사진 카드·선택 동의 토글·1장/2장 선택·찍어 저장 버튼·썸네일/삭제 UI가 없다', () => {
    for (const banned of [
      'squat-photo-card',
      'squat-photo-toggle',
      'squat-photo-max-',
      'squat-photo-capture',
      'squat-photo-list',
      'squat-photo-item',
      'squat-photo-delete',
      'squat-photo-policy',
      'squat-photo-complete',
      'squat-photo-consent-state',
      'squat-photo-off-note',
      '스쿼트 인증 사진 저장',
      '사진 찍어 저장',
      '선택 동의',
      '하루 저장 매수',
      'photoSettings',
      'setPhotoSettings',
      'handleCapturePhoto',
      'handleDeletePhoto',
    ]) {
      expect(child, `자녀 미션용에 남으면 안 되는 것: ${banned}`).not.toContain(banned);
    }
    expect(child).not.toContain('<img');
    expect(child).not.toContain('type="file"');
    expect(child).not.toContain('role="switch"');
  });

  it('부모 설정이 ON일 때만 자녀 스쿼트 세트에서 조용히 스냅샷을 남긴다 (버튼·안내 없음)', () => {
    expect(child).toContain('shouldAutoCaptureSquatSnapshot');
    expect(child).toContain('captureSquatPhotoDataUrl');
    expect(child).toContain('addSquatPhoto');
    expect(child).toContain('saveSquatPhotos');
    expect(child).toContain('loadSquatPhotoSettings');
    // 안내 문구로 스냅샷을 알리지 않는다 — 자녀에게는 보이는 문구 자체가 없다
    expect(stripComments(child)).not.toContain('스냅샷');
  });

  it('기존 자녀 기능은 그대로다: 0원(기록만) 옵션 · 하루 상한 · 직접 입력 · 심부름 준비 중 · 공유 자세 판독기', () => {
    expect(child).toContain('SquatPosturePanel');
    expect(child).toContain('data-testid="squat-progress-card"');
    expect(child).toContain('data-testid="squat-earned"');
    expect(child).toContain('data-testid="squat-reward-subline"');
    expect(child).toContain('data-testid="squat-reward-input"');
    expect(child).toContain('data-testid="squat-cap-input"');
    expect(child).toContain('data-testid="squat-max-daily-card"');
    expect(child).toContain('data-testid="mission-chore-slot"');
    expect(child).toContain('reward-${opt}');
    expect(child).toContain('기록만');
    expect(child).toContain('formatSquatMaxDaily');
    expect(child).toContain('isZeroSquatReward');
  });

  it('EXERCISE_COPY 에서 스쿼트 인증 사진 문구가 사라졌다', () => {
    const copy = EXERCISE_COPY as Record<string, string>;
    expect(copy.photoTitle).toBeUndefined();
    expect(copy.photoConsent).toBeUndefined();
    expect(copy.photoCapture).toBeUndefined();
    expect(copy.photoPrivacyNote).toBeUndefined();
    expect(Object.values(copy).join('\n')).not.toContain('인증 사진');
    expect(Object.values(copy).join('\n')).not.toContain('사진 찍어 저장');
  });
});

describe('v2.0.4 부모 미션용 (/parent/mission) — 10개당 10P · 하루 최대 100P · 사진 미저장', () => {
  it('부모 미션용 화면이 생겼고 라우트 · 부모 5탭에 연결됐다', () => {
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
    expect(parent).toContain('오늘의 미션');
    expect(parent).toContain('스쿼트');
    // 자세 판독기 안내 박스는 공유 패널이 EXERCISE_COPY.setupCue 로 그린다
    const panel = read('src/components/SquatPosturePanel.tsx');
    expect(panel).toContain('EXERCISE_COPY.setupCue');
    expect(panel).toContain('aria-label="스쿼트 자세 판독기"');
    expect(panel).toContain('data-testid={t(\'posture-panel\')}');
    // 패널 스스로는 사진을 찍거나 저장하지 않는다
    expect(panel).not.toContain('squatPhotos');
    expect(panel).not.toContain('getUserMedia');
    expect(panel).not.toContain('<img');
  });

  it('부모 보상 규칙: 10개당 10P · 하루 최대 100P (100개) · 앱 응원 포인트(현금 아님) · +1/+10/-10/초기화', () => {
    expect(PARENT_SQUAT_POINTS_COPY.rule).toBe('10개당 10P · 하루 최대 100P (100개)');
    expect(PARENT_SQUAT_POINTS_COPY.badge).toBe('앱 응원 포인트 · 현금 아님');
    expect(PARENT_SQUAT_POINTS_COPY.honestNote).toBe('자녀 용돈 정산과 별도의 앱 응원 포인트예요.');
    expect(PARENT_SQUAT_POINTS_COPY.addOneLabel).toBe('+1개 기록');
    expect(PARENT_SQUAT_POINTS_COPY.addLabel).toBe('+10개 기록');
    expect(PARENT_SQUAT_POINTS_COPY.minusLabel).toBe('-10개');
    expect(PARENT_SQUAT_POINTS_COPY.resetLabel).toBe('초기화');
    expect(PARENT_SQUAT_POINTS_COPY.capReached).toBe('오늘 포인트 적립 완료 · 100/100P');
    expect(PARENT_SQUAT_POINTS_COPY.photoNote).toContain('사진을 찍거나 저장하지 않');
    expect(parent).toContain('copy.rule');
    expect(parent).toContain('copy.badge');
    expect(parent).toContain('copy.honestNote');
    expect(parent).toContain('parentSquatProgressLine(summary)');
    expect(parent).toContain('copy.totalLabel');
    expect(parent).toContain('copy.capReached');
    expect(parent).toContain('onAddOne={() => step(1)}');
    expect(parent).toContain('onAddTen={() => step(10)}');
    expect(parent).toContain('onMinusTen={() => step(-10)}');
    expect(parent).toContain('onReset={reset}');
    expect(parent).toContain('addOneLabel={copy.addOneLabel}');
    expect(parent).toContain('addTenLabel={copy.addLabel}');
    expect(parent).toContain('minusLabel={copy.minusLabel}');
    expect(parent).toContain('resetLabel={copy.resetLabel}');
    expect(parent).toContain('addOneDisabled={atCap}');
    expect(parent).toContain('addTenDisabled={atCap}');
  });

  it('부모 미션은 사진을 절대 찍거나 저장하지 않는다 (스냅샷 호출·썸네일·토글 없음)', () => {
    for (const banned of [
      'squatPhotos',
      'captureSquatPhotoDataUrl',
      'addSquatPhoto',
      'saveSquatPhotos',
      'loadSquatPhotos',
      'squat-photo',
      'squat-snapshot',
      'getUserMedia',
      'type="file"',
      'role="switch"',
      'data:image',
      'createObjectURL',
    ]) {
      expect(parent, `부모 미션용에 있으면 안 되는 것: ${banned}`).not.toContain(banned);
    }
    expect(parent).not.toContain('<img');
    // 사진을 찍지 않는다는 짧은 한 줄만 남긴다
    expect(parent).toContain('photoNote');
  });
});

describe('v2.0.4 부모 규칙 — 스쿼트 스냅샷 남기기 설정(ON/OFF · 1장/2장 · 7일 자동 삭제)', () => {
  const card = read('src/components/SquatSnapshotSettingCard.tsx');

  it('ON/OFF 토글 · 하루 1장/2장(기본 2장) · 7일 자동 삭제 안내 · 자녀 스쿼트 전용 표시', () => {
    expect(SQUAT_SNAPSHOT_COPY.title).toBe('스쿼트 스냅샷 남기기');
    expect(SQUAT_SNAPSHOT_COPY.note).toBe('기기 내 저장 · 촬영 후 7일 자동 삭제 · 마이크·영상 저장 없음');
    expect(SQUAT_SNAPSHOT_COPY.scopeNote).toBe('자녀 스쿼트에만 적용 · 부모 미션은 사진 안 찍음');
    expect(SQUAT_PHOTO_MAX_PER_DAY_OPTIONS).toEqual([1, 2]);
    expect(DEFAULT_SQUAT_PHOTO_MAX_PER_DAY).toBe(2);

    expect(card).toContain('role="switch"');
    expect(card).toContain('aria-checked={settings.enabled}');
    expect(card).toContain('data-testid="squat-snapshot-toggle"');
    expect(card).toContain('SQUAT_PHOTO_MAX_PER_DAY_OPTIONS.map');
    expect(card).toContain('data-testid={`squat-snapshot-max-${opt}`}');
    expect(card).toContain('{opt}장');
    expect(card).toContain('copy.note');
    expect(card).toContain('copy.scopeNote');
    expect(card).toContain('copy.on');
    expect(card).toContain('copy.off');
    expect(card).toContain('saveSquatPhotoSettings');
    expect(card).not.toContain('captureSquatPhotoDataUrl');
    expect(card).not.toContain('getUserMedia');
  });

  it('저장된 자녀 스쿼트 스냅샷 오늘 1~2장 미리보기와 개별 삭제는 부모 규칙 카드에서만 한다', () => {
    expect(card).toContain('todaySquatPhotos');
    expect(card).toContain('data-testid="child-squat-snapshot-list"');
    expect(card).toContain('data-testid="child-squat-snapshot-item"');
    expect(card).toContain('data-testid="child-squat-snapshot-delete"');
    expect(card).toContain('removeSquatPhoto');
    const rules = read('src/pages/ParentRulesPage.tsx');
    expect(rules).toContain("import { SquatSnapshotSettingCard } from '../components/SquatSnapshotSettingCard'");
    expect(rules).toContain('<SquatSnapshotSettingCard />');
    // 기존 공부 랜덤 스냅샷 설정은 그대로다
    expect(rules).toContain('testId="rule-snapshot-toggle"');
    expect(rules).toContain('저화질 스냅샷');
  });
});

describe('v2.0.4 부모 정산서 — 부모 스쿼트 응원 포인트 카드 이전', () => {
  it('정산서에서 ParentSquatPointsCard 를 제거했고 컴포넌트 파일도 없다', () => {
    const review = read('src/pages/ParentReviewPage.tsx');
    expect(review).not.toContain('ParentSquatPointsCard');
    expect(review).not.toContain('parent-squat');
    expect(review).not.toContain('부모 스쿼트 응원 포인트');
    expect(existsSync('src/components/ParentSquatPointsCard.tsx')).toBe(false);
  });
});

describe('v2.0.4 UI 문구 — 기타·조이스틱·게임기 0건 유지 · 인증 사진 문구 없음', () => {
  it('objectDetect 내부 감지 라벨을 뺀 소스 전체에 기타/조이스틱/게임기 및 "스쿼트 인증 사진" 문구가 없다', () => {
    const files = sourceFiles('src').filter((f) => !f.endsWith('objectDetect.ts'));
    const hits: string[] = [];
    for (const f of files) {
      const text = stripComments(read(f));
      for (const word of ['기타', '조이스틱', '게임기', '스쿼트 인증 사진']) {
        if (text.includes(word)) hits.push(`${f}: ${word}`);
      }
    }
    expect(hits).toEqual([]);
  });
});
