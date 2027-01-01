import { describe, expect, it } from 'vitest';
// @ts-expect-error -- @types/node 미설치(번들 의존성 없음). 테스트 런타임(vitest/node)에는 Node 내장 모듈이 있다
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import {
  DEFAULT_OPTIONAL_SNAPSHOT_ENABLED,
  SNAPSHOT_DEFAULT_ON_MIGRATION_FLAG_KEY,
  createInitialState,
  migrateSnapshotDefaultToOn,
} from '../src/data/mockStore';
import {
  LAST_ENDED_VISIBLE_MS,
  getStudyHomeOrder,
  isInitialStudyUser,
  isRecentlyEndedSession,
  resolveStudyHomeLayout,
  shouldShowLastEnded,
} from '../src/lib/studyHome';
import { APP_VERSION } from '../src/lib/version';

const read = (path: string): string => readFileSync(path, 'utf8');
const stripComments = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

function darkMediaBlock(css: string): string {
  const start = css.indexOf('@media (prefers-color-scheme: dark)');
  expect(start).toBeGreaterThan(-1);
  const open = css.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') {
      depth--;
      if (depth === 0) return css.slice(open + 1, i);
    }
  }
  throw new Error('dark media block not closed');
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}
function luminance([r, g, b]: [number, number, number]): number {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
function contrast(a: [number, number, number], b: [number, number, number]): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const NOW = Date.UTC(2027, 0, 1, 0, 0, 0);
const isoAgo = (ms: number) => new Date(NOW - ms).toISOString();
const HOUR = 60 * 60 * 1000;
const MIN = 60 * 1000;

describe('v2.0.17 방금 끝난 공부 2시간 기준', () => {
  it('기준 시간은 정확히 2시간이다', () => {
    expect(LAST_ENDED_VISIBLE_MS).toBe(2 * 60 * 60 * 1000);
  });

  it('ended_at 이 2시간 이내면 보여 주고, 2시간을 넘으면 숨긴다 (경계 포함)', () => {
    const at = (ms: number) => ({ ended_at: isoAgo(ms) });
    expect(isRecentlyEndedSession(at(0), NOW)).toBe(true);
    expect(isRecentlyEndedSession(at(30 * MIN), NOW)).toBe(true);
    expect(isRecentlyEndedSession(at(119 * MIN), NOW)).toBe(true);
    expect(isRecentlyEndedSession(at(2 * HOUR), NOW)).toBe(true); // 정확히 2시간 = 이내
    expect(isRecentlyEndedSession(at(2 * HOUR + 1), NOW)).toBe(false); // 2시간 1ms 초과 = 아님
    expect(isRecentlyEndedSession(at(3 * HOUR), NOW)).toBe(false);
    expect(isRecentlyEndedSession(null, NOW)).toBe(false);
    expect(isRecentlyEndedSession(undefined, NOW)).toBe(false);
    expect(isRecentlyEndedSession({ ended_at: 'not-a-date' }, NOW)).toBe(false);
  });

  it('shouldShowLastEnded: 최근 완료 세션만 노출, 기록 없음·2시간 초과는 숨김', () => {
    expect(shouldShowLastEnded({ ended_at: isoAgo(10 * MIN) }, NOW)).toBe(true);
    expect(shouldShowLastEnded({ ended_at: isoAgo(121 * MIN) }, NOW)).toBe(false);
    expect(shouldShowLastEnded(null, NOW)).toBe(false);
  });

  it('초기 사용자(공부 기록 0건 또는 최근 2시간 이내 완료 세션 없음) 판정', () => {
    expect(isInitialStudyUser([], NOW)).toBe(true);
    expect(isInitialStudyUser([{ ended_at: isoAgo(3 * HOUR) }], NOW)).toBe(true);
    expect(isInitialStudyUser([{ ended_at: isoAgo(2 * HOUR + 1) }], NOW)).toBe(true);
    expect(isInitialStudyUser([{ ended_at: isoAgo(90 * MIN) }], NOW)).toBe(false);
  });

  it('공부용 첫 화면 순서: 최근 완료 세션이 없으면 타이머 카드가 맨 위, 있으면 방금 끝난 공부가 맨 위', () => {
    expect(getStudyHomeOrder(false)).toEqual(['timer', 'earned']);
    expect(getStudyHomeOrder(true)).toEqual(['lastEnded', 'earned', 'timer']);

    const initial = resolveStudyHomeLayout({ lastEnded: null, sessions: [] }, NOW);
    expect(initial.showLastEnded).toBe(false);
    expect(initial.isInitialUser).toBe(true);
    expect(initial.order[0]).toBe('timer');

    const stale = resolveStudyHomeLayout(
      { lastEnded: { ended_at: isoAgo(3 * HOUR) }, sessions: [{ ended_at: isoAgo(3 * HOUR) }] },
      NOW,
    );
    expect(stale.showLastEnded).toBe(false);
    expect(stale.order[0]).toBe('timer');

    const recent = resolveStudyHomeLayout(
      { lastEnded: { ended_at: isoAgo(20 * MIN) }, sessions: [{ ended_at: isoAgo(20 * MIN) }] },
      NOW,
    );
    expect(recent.showLastEnded).toBe(true);
    expect(recent.isInitialUser).toBe(false);
    expect(recent.order).toEqual(['lastEnded', 'earned', 'timer']);
  });

  it('ChildStudyPage 가 2시간 기준(lastEndedSection)과 순서 맵을 실제로 쓴다', () => {
    const study = read('src/pages/ChildStudyPage.tsx');
    expect(study).toContain('resolveStudyHomeLayout');
    expect(study).toContain('homeLayout.showLastEnded');
    expect(study).toContain('lastEnded && homeLayout.showLastEnded');
    expect(study).toContain('homeLayout.order.map');
    expect(study).toContain('<SessionCard session={lastEnded} highlight allowDeleteProof />');
    expect(study).toContain('data-testid="study-timer-card"');
    expect(study).toContain('data-testid="study-earned-card"');
    // 타이머 카드(과목 칩·00:00:00·공부 시작)가 한 덩어리로 timerSection 에 묶여 순서에 따라 맨 위에 온다
    expect(study).toContain('const timerSection = (');
    expect(study).toContain('const earnedSection = (');
  });
});

describe('v2.0.24 저화질 스냅샷 기본 ON · 부모 토글 OFF 유지', () => {
  it('새 시드의 스냅샷 기본값은 true 이고 보관 기간은 7일이다', () => {
    expect(DEFAULT_OPTIONAL_SNAPSHOT_ENABLED).toBe(true);
    const initial = createInitialState(new Date(NOW));
    expect(initial.rules.optional_snapshot_enabled).toBe(true);
    expect(initial.rules.snapshot_retention_days).toBe(7);
    expect(initial.rules.proof_retention_days).toBe(7);
    expect(SNAPSHOT_DEFAULT_ON_MIGRATION_FLAG_KEY).toContain('snapshot-default-on');
  });

  it('기존 기기의 옛 기본 OFF(false, 변경 기록 없음)는 1회 ON 으로 되돌린다', () => {
    const legacy = {
      rules: { optional_snapshot_enabled: false },
      ruleHistory: [{ field: 'rate_per_hour' }],
    };
    const migrated = migrateSnapshotDefaultToOn(legacy);
    expect(migrated).not.toBe(legacy);
    expect(migrated.rules.optional_snapshot_enabled).toBe(true);
    expect(migrated.rules).not.toBe(legacy.rules);
  });

  it('부모가 규칙 화면에서 직접 끈 기록(ruleHistory)이 있으면 OFF 선택을 보존한다', () => {
    const explicitOff = {
      rules: { optional_snapshot_enabled: false },
      ruleHistory: [{ field: 'optional_snapshot_enabled' }],
    };
    expect(migrateSnapshotDefaultToOn(explicitOff)).toBe(explicitOff);
    expect(migrateSnapshotDefaultToOn(explicitOff).rules.optional_snapshot_enabled).toBe(false);
  });

  it('이미 ON 인 기기는 그대로 둔다 (불필요한 상태 변경 없음)', () => {
    const on = { rules: { optional_snapshot_enabled: true }, ruleHistory: [] };
    expect(migrateSnapshotDefaultToOn(on)).toBe(on);
  });

  it('ParentRulesPage: 부모가 직접 켜는 토글은 유지하고 기본 안내 문구가 정책과 일치한다', () => {
    const rules = read('src/pages/ParentRulesPage.tsx');
    expect(rules).toContain('testId="rule-snapshot-toggle"');
    expect(rules).toContain('data-testid={testId}');
    expect(rules).toContain('checked={snapshotEnabled}');
    expect(rules).toContain('onChange={setSnapshotEnabled}');
    expect(rules).toContain('기본 ON · 부모가 끌 수 있어요 · 최대 3장 · 7일 이내 삭제');
    expect(rules).toContain("rules.optional_snapshot_enabled ? '켜짐' : '꺼짐'");
  });

  it('mockStore 로드 시 스냅샷 기본 OFF 마이그레이션 플래그를 1회만 쓴다', () => {
    const store = read('src/data/mockStore.ts');
    expect(store).toContain('SNAPSHOT_DEFAULT_ON_MIGRATION_FLAG_KEY');
    expect(store).toContain('migrateSnapshotDefaultToOn(parsed)');
    expect(store).toContain("localStorage.setItem(SNAPSHOT_DEFAULT_ON_MIGRATION_FLAG_KEY, '1')");
  });
});

describe('v2.0.17 다크모드 토큰 회귀 방지', () => {
  const css = read('src/index.css');
  const dark = darkMediaBlock(css);
  const root = css.slice(css.indexOf(':root {'), css.indexOf('@layer base'));

  it('라이트/다크 토큰: 입력칸·밝은 배지 위 잉크·사진 프레임이 CSS 변수로 정의된다', () => {
    expect(root).toMatch(/--c-input:\s*255 255 255/);
    expect(root).toMatch(/--c-on-bright:\s*255 255 255/);
    expect(root).toMatch(/--photo-ring:/);
    expect(dark).toMatch(/--c-input:\s*17 23 20/);
    expect(dark).toMatch(/--c-on-bright:\s*13 17 16/);
    expect(dark).toMatch(/--photo-ring:\s*rgba\(255,\s*255,\s*255,\s*0\.1\)/);
    expect(css).toContain('.text-on-bright {');
    expect(css).toContain('.posture-photo {');
    expect(css).toContain('.posture-label {');
  });

  it('삼성 인터넷 강제 다크 대응: 버튼뿐 아니라 카드·흰 박스·틴트 칩·입력칸 표면도 토큰 그라디언트로 칠한다', () => {
    for (const sel of [
      '.card,\n.bg-white:not(.switch-knob):not(.provider-mark)',
      '.bg-slate-50 {',
      '.bg-slate-100 {',
      '.bg-mint-pale {',
      '.bg-mint-soft {',
      '.bg-okay-soft {',
      '.bg-info-soft {',
      '.bg-warn-soft {',
      '.bg-danger-soft {',
      '.input,\ninput.input,\nselect.input,\ntextarea.input {',
    ]) {
      expect(css, sel).toContain(sel);
    }
    expect(css).toContain('background-image: linear-gradient(rgb(var(--c-input)), rgb(var(--c-input)))');
    // 토글 손잡이·소셜 로고 원은 흰색 유지 (그라디언트 제외)
    expect(css).toContain(':not(.switch-knob):not(.provider-mark)');
    expect(dark).toMatch(/\.bg-white\.switch-knob\s*\{\s*background-color:\s*#f2f5f3;/);
  });

  it('컴포넌트에 라이트 전용 하드코딩 dark: 색이 남아 있지 않다 (토큰 사용)', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = `${dir}/${name}`;
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith('.tsx')) files.push(p);
      }
    };
    walk('src');
    expect(files.length).toBeGreaterThan(10);
    for (const f of files) {
      const code = stripComments(read(f));
      expect(code, f).not.toMatch(/dark:(text|bg|border|ring)-\[#/);
    }
  });

  it('v2.0.13~16 에서 추가된 화면 요소가 토큰/고대비 클래스를 쓴다', () => {
    const diagram = read('src/components/StudyPostureDiagram.tsx');
    expect(diagram).toContain('posture-photo');
    expect(diagram).toContain('posture-label');
    expect(diagram).not.toContain('dark:bg-[');
    expect(diagram).not.toContain('ring-black/5');
    const rules = read('src/pages/ParentRulesPage.tsx');
    expect(rules).toContain('accent-mint');
    expect(rules).not.toContain('accent-[#');
    const mascot = read('src/components/GongbuyongMascot.tsx');
    expect(mascot).toContain("className ?? 'h-7 w-7 text-mint'");
    expect(mascot).not.toContain('text-[#0B6B50] dark:text-[#34D399]');
    for (const f of ['src/pages/ChildMyPage.tsx', 'src/pages/ParentMyPage.tsx', 'src/pages/StartPage.tsx']) {
      expect(read(f), f).not.toContain('text-slate-400');
    }
    const review = read('src/pages/ParentReviewPage.tsx');
    expect(review).not.toContain('dark:text-[');
    expect(review).toContain('DinoSilhouette className="h-6 w-6 text-mint"');
  });

  it('다크 대비: 보조 글씨(muted)·밝은 배지 위 잉크·사진 라벨이 WCAG AA 를 지킨다', () => {
    const darkCard = hexToRgb('#161C1A');
    const darkMuted = hexToRgb('#8C9892');
    expect(contrast(darkMuted, darkCard)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(hexToRgb('#0D1110'), hexToRgb('#34D399'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(hexToRgb('#0D1110'), hexToRgb('#D9A441'))).toBeGreaterThanOrEqual(4.5);
    // 사진 라벨: rgba(2,6,23,0.7) 을 밝은 사진(#F7F6F2) 위에 합성해도 흰 글씨가 4.5:1 이상
    const photo = hexToRgb('#F7F6F2');
    const alpha = 0.7;
    const labelBg: [number, number, number] = [
      2 * alpha + photo[0] * (1 - alpha),
      6 * alpha + photo[1] * (1 - alpha),
      23 * alpha + photo[2] * (1 - alpha),
    ];
    expect(contrast(hexToRgb('#FFFFFF'), labelBg)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('v2.0.17 공부하는 모습 공룡 마스코트 (mascot-study.png)', () => {
  it('public/mascot/mascot-study.png 이 존재하고 512×512 RGBA PNG 다', () => {
    expect(existsSync('public/mascot/mascot-study.png')).toBe(true);
    const png = readFileSync('public/mascot/mascot-study.png');
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(png.readUInt32BE(16)).toBe(512);
    expect(png.readUInt32BE(20)).toBe(512);
    expect(png[24]).toBe(8);
    expect(png[25]).toBe(6); // RGBA
    expect(png.length).toBeGreaterThan(50_000);
  });

  it('GongbuyongMascot 이 study → mascot-study.png 로 연결하고 alt 문구를 붙인다', () => {
    const mascot = read('src/components/GongbuyongMascot.tsx');
    expect(mascot).toContain("study: 'mascot-study.png'");
    expect(mascot).toContain("study: '안경을 쓰고 책과 연필을 든 공부하는 아기 공룡 마스코트'");
    expect(read('src/lib/onboarding.ts')).toContain("'study'");
    // 기존 미션용·정산서 마스코트는 그대로
    expect(mascot).toContain("workout: 'mascot-workout.png'");
    expect(mascot).toContain("goal: 'mascot-goal.png'");
  });

  it('공부용 화면(첫 화면·공부 중)은 study 마스코트, 미션용은 workout, 정산서는 goal 을 유지한다', () => {
    const study = read('src/pages/ChildStudyPage.tsx');
    expect(study).toContain('<GongbuyongMascot\n              variant="study"');
    expect(study).toContain('testId="study-dino"');
    const session = read('src/components/StudySessionView.tsx');
    expect(session).toContain('variant="study"');
    expect(session).toContain('testId="focus-dino"');
    expect(read('src/pages/ChildMissionPage.tsx')).toContain('<GongbuyongMascot variant="workout"');
    expect(read('src/pages/ParentMissionPage.tsx')).toContain('<GongbuyongMascot variant="workout"');
    expect(read('src/pages/ParentReviewPage.tsx')).toContain('variant="goal"');
  });

  it('서비스워커 프리캐시에 mascot/mascot-study.png 가 포함된다', () => {
    const sw = read('public/sw.js');
    expect(sw).toContain("new URL('mascot/mascot-study.png', BASE_URL)");
    expect(sw).toContain('study-allowance-shell-v2.0.24');
  });

  it('앱 버전은 v2.0.20 이다', () => {
    expect(APP_VERSION).toBe('v2.0.24');
  });
});
