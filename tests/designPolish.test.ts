import { describe, expect, it } from 'vitest';
// @ts-expect-error -- @types/node 미설치(번들 의존성 없음). 테스트 런타임(vitest/node)에는 Node 내장 모듈이 있다
import { readFileSync } from 'node:fs';
import { EXERCISE_COPY } from '../src/lib/exercise';
import { PRIVACY_COPY } from '../src/lib/privacyCopy';

const read = (path: string): string => readFileSync(path, 'utf8');
const stripComments = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1').replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '');

describe('v2.0.6 디자인 다듬기 — 화면별 계약', () => {
  it('에메랄드 버튼·칩 그림자(shadow-mint)는 번지는 컬러 그림자가 아닌 1px 얇은 중립 그림자다', () => {
    const tw = read('tailwind.config.js');
    expect(tw).not.toContain('0 8px 18px rgba(11, 107, 80, 0.18)');
    expect(tw).toMatch(/mint: '0 1px 2px rgba\(17, 24, 21, 0\.08\)'/);
    expect(tw).toMatch(/boxShadowColor:\s*\{\s*mint: 'rgba\(17, 24, 21, 0\.08\)'/);
  });

  it('미션용(자녀): 상단 카드에는 쌓인 용돈·큰 금액만, 적용 기준은 운동 시작 패널 아래, 진행도는 패널 안에 있다 (v2.0.11)', () => {
    const child = read('src/pages/ChildMissionPage.tsx');
    const cardStart = child.indexOf('data-testid="squat-progress-card"');
    const earned = child.indexOf('data-testid="squat-earned"');
    const panel = child.indexOf('<SquatPosturePanel');
    const applied = child.indexOf('data-testid="squat-applied-rule"');
    expect(cardStart).toBeGreaterThan(-1);
    expect(earned).toBeGreaterThan(cardStart);
    expect(panel).toBeGreaterThan(earned);
    expect(applied).toBeGreaterThan(panel);
    // v2.0.11: 대기 화면에서 진행도 그래프·오늘 진행도 줄이 사라졌다
    expect(child).not.toContain('data-testid="squat-progress"');
    expect(child).not.toContain('오늘 진행도');
    expect(child).not.toContain('capProgress');
    // 분리돼 있던 옛 상단 섹션·중복 설명 줄 제거
    expect(child).not.toContain('squat-unit-note');
    expect(child).not.toContain('EXERCISE_COPY.ruleLead');
  });

  it('미션용(자녀·부모 공통): 가운데 큼직한 단일 메인 CTA `운동 시작` + 카메라 끄기 유지, 수동 기록 UI 없음 (v2.0.15)', () => {
    expect(EXERCISE_COPY.cameraStart).toBe('운동 시작');
    const panel = read('src/components/SquatPosturePanel.tsx');
    expect(panel).toContain('EXERCISE_COPY.cameraStart');
    expect(panel).toContain("t('camera-start')");
    expect(panel).toContain('min-h-[72px]');
    expect(panel).toContain('text-[20px]');
    expect(panel).toContain("t('camera-stop')");
    expect(panel).not.toContain("t('manual-toggle')");
    expect(stripComments(panel)).not.toContain('수동 기록');
    expect(panel).not.toContain("t('plus-1')");
    expect(panel).not.toContain("t('plus-10')");
    // 자녀·부모 모두 같은 패널을 쓰고, 부모도 통합 카드 구조
    expect(read('src/pages/ChildMissionPage.tsx')).toContain('SquatPosturePanel');
    const parent = read('src/pages/ParentMissionPage.tsx');
    expect(parent).toContain('SquatPosturePanel');
    expect(parent).toContain('data-testid="parent-squat-progress-card"');
  });

  it('시작 화면(/start): 공룡 마스코트 후광 + 브랜드 포인트(에메랄드 원형) + 소셜 버튼 브랜드 구분', () => {
    const welcome = read('src/pages/WelcomeFlowPage.tsx');
    expect(welcome).toContain('bg-mint-pale');
    expect(welcome).toContain('bg-mint-soft');
    expect(welcome).toContain('h-[172px] w-[172px]'); // login 마스코트 확대
    expect(welcome).toContain('bg-[#03C75A]'); // 네이버 그린
    expect(welcome).toContain('bg-[#FEE500]'); // 카카오 옐로
    expect(welcome).toContain('#FFC107'); // 구글 G 멀티컬러
    expect(welcome).toContain('min-h-[60px]');
    const start = read('src/pages/StartPage.tsx');
    expect(start).toContain('h-36 w-36');
    expect(start).toContain('bg-mint-pale');
  });

  it('v2.0.7·v2.0.11 공부용 첫 화면: 용돈 누계 → 어두운 타이머 카드(과목 칩+00:00:00+공부 시작) → 주간 막대 → 촬영 안내 순서다', () => {
    const study = read('src/pages/ChildStudyPage.tsx');
    const earned = study.indexOf('data-testid="study-earned-card"');
    const timerCard = study.indexOf('data-testid="study-timer-card"');
    const subject = study.indexOf('data-testid="subject-picker"');
    const startBtn = study.indexOf('data-testid="start-study"');
    const week = study.indexOf('data-testid="study-week-card"');
    const guide = study.indexOf('data-testid="home-study-guide"');
    expect(earned).toBeGreaterThan(-1);
    expect(timerCard).toBeGreaterThan(earned);
    expect(subject).toBeGreaterThan(timerCard);
    expect(startBtn).toBeGreaterThan(subject);
    expect(week).toBeGreaterThan(startBtn);
    expect(guide).toBeGreaterThan(week);
    // 홈 탭 제거 — /child 는 /child/study 로 이어진다
    expect(read('src/App.tsx')).not.toContain('ChildHomePage');
    expect(read('src/App.tsx')).toContain('<Navigate to="/child/study" replace />');
    expect(read('src/components/RoleLayout.tsx')).toContain('getChildHeaderTitle');
    expect(study).not.toContain('목표선');
  });
});

describe('v2.0.6 법무·보관 안내 문구 — 메인 UI에서 제거, 원문 데이터는 유지', () => {
  const MAIN_SCREENS = [
    'src/pages/WelcomeFlowPage.tsx',
    'src/pages/StartPage.tsx',
    'src/pages/ChildMissionPage.tsx',
    'src/pages/ChildStudyPage.tsx',
    'src/pages/ChildRecordsPage.tsx',
    'src/pages/ChildMyPage.tsx',
    'src/components/StudyFocusCamera.tsx',
    'src/components/StudySessionView.tsx',
    'src/components/SquatNudge.tsx',
    'src/pages/ParentReviewPage.tsx',
  ];

  it('메인 화면에 summaryLine(스냅샷 7일 삭제) 링크/부제·보관 안내 문구가 없다', () => {
    for (const file of MAIN_SCREENS) {
      const src = read(file);
      expect(src, file).not.toContain('PRIVACY_COPY.summaryLine');
      expect(src, file).not.toContain('스냅샷 7일');
      expect(src, file).not.toContain('7일 자동 삭제');
      expect(src, file).not.toContain('촬영 후 7일');
      expect(src, file).not.toContain('snapshotRetentionShort');
    }
  });

  it('개인정보 문구 데이터(privacyCopy.ts)는 약관 이관용으로 그대로 남아 있다', () => {
    expect(PRIVACY_COPY.summaryLine).toBe('기기 내 판정 · 마이크 미요청 · 스냅샷 7일 삭제');
    expect(PRIVACY_COPY.snapshotRetentionShort).toBe('촬영 후 7일 자동 삭제');
  });
});
