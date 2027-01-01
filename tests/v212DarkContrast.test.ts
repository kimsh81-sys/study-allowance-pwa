import { describe, expect, it } from 'vitest';
// @ts-expect-error -- @types/node 미설치(번들 의존성 없음). 테스트 런타임(vitest/node)에는 Node 내장 모듈이 있다
import { readFileSync } from 'node:fs';

const read = (path: string): string => readFileSync(path, 'utf8');

/** `@media (prefers-color-scheme: dark)` 블록 본문 (중괄호 짝 맞춰 추출) */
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
function contrastOn(fg: [number, number, number], bg: [number, number, number]): number {
  const a = luminance(fg);
  const b = luminance(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
const DARK_CARD = hexToRgb('#161C1A');

describe('v2.0.12 다크모드 그래프·차트·도표 고대비', () => {
  const css = read('src/index.css');
  const dark = darkMediaBlock(css);

  it('다크 차트 토큰: 활성 막대 #34D399 · 지난 막대 슬레이트 · 0분 기준선 rgba(255,255,255,0.18) · 비활성 요일 #C5CEC9', () => {
    expect(dark).toMatch(/--chart-today:\s*#34d399/);
    expect(dark).toMatch(/--chart-past:\s*#64748b/);
    expect(dark).toMatch(/--chart-empty:\s*rgba\(255,\s*255,\s*255,\s*0\.(1[4-9]|[2-9]\d*)\)/);
    expect(dark).toMatch(/--chart-label:\s*#c5cec9/);
    expect(dark).toMatch(/--chart-label-active:\s*#34d399/);
    expect(dark).toMatch(/--chart-title:\s*#c5cec9/);
    expect(dark).toMatch(/--chart-value:\s*#f2f5f3/);
  });

  it('라이트 토큰은 기존 Warm Alabaster + Deep Forest Emerald 톤을 그대로 지킨다', () => {
    const root = css.slice(css.indexOf(':root {'), css.indexOf('@layer base'));
    expect(root).toMatch(/--chart-today:\s*#0b6b50/);
    expect(root).toMatch(/--chart-past:\s*#e0dbd2/);
    expect(root).toMatch(/--chart-empty:\s*#e9e5de/);
    expect(root).toMatch(/--chart-label:\s*#66706b/);
    expect(root).toMatch(/--chart-label-active:\s*#08543f/);
  });

  it('의미 클래스가 차트 토큰을 쓰고, 다크 게이지 트랙·채움도 토큰으로 바뀐다', () => {
    expect(css).toContain('.chart-bar-today');
    expect(css).toContain('background-color: var(--chart-today)');
    expect(css).toContain('.chart-bar-past');
    expect(css).toContain('background-color: var(--chart-past)');
    expect(css).toContain('.chart-bar-empty');
    expect(css).toContain('background-color: var(--chart-empty)');
    expect(css).toContain('.meter-track');
    expect(css).toContain('.meter-fill');
    expect(css).toContain('.meter-fill-alt');
    expect(dark).toMatch(/--meter-track:\s*rgba\(255,\s*255,\s*255,\s*0\.1[4-9]\)/);
    expect(dark).toMatch(/--meter-fill:\s*#34d399/);
    expect(dark).toMatch(/--meter-fill-alt:\s*#8fa39b/);
  });

  it('다크 WCAG 대비: 활성 라벨·비활성 라벨 ≥ 4.5:1, 지난 막대(비텍스트) ≥ 3:1', () => {
    expect(contrastOn(hexToRgb('#34D399'), DARK_CARD)).toBeGreaterThanOrEqual(4.5);
    expect(contrastOn(hexToRgb('#C5CEC9'), DARK_CARD)).toBeGreaterThanOrEqual(4.5);
    expect(contrastOn(hexToRgb('#F2F5F3'), DARK_CARD)).toBeGreaterThanOrEqual(4.5);
    expect(contrastOn(hexToRgb('#64748B'), DARK_CARD)).toBeGreaterThanOrEqual(3);
  });

  it('WeeklyStudyChart: 의미 클래스만 쓰고, 다크에서 묻히던 bg-slate-200/bg-slate-100/bg-mint 막대가 없다', () => {
    const chart = read('src/components/WeeklyStudyChart.tsx');
    expect(chart).toContain('chart-bar-today');
    expect(chart).toContain('chart-bar-past');
    expect(chart).toContain('chart-bar-empty');
    expect(chart).toContain('chart-day-active');
    expect(chart).toContain('chart-day');
    expect(chart).toContain('chart-title');
    expect(chart).toContain('chart-value');
    expect(chart).toContain('role="img" aria-label="이번 주 요일별 순공 시간"');
    expect(chart).toContain('title={`${d.label} ${timeLabel}`}');
    for (const banned of ['bg-slate-200', 'bg-slate-100', 'bg-mint"', 'text-muted']) {
      expect(chart, `WeeklyStudyChart 에 남으면 안 되는 클래스: ${banned}`).not.toContain(banned);
    }
  });

  it('ChildStudyPage: study-week-card 카드 안에서 WeeklyStudyChart 를 쓰고, 한도 게이지는 meter 토큰 클래스를 쓴다', () => {
    const study = read('src/pages/ChildStudyPage.tsx');
    const card = study.indexOf('data-testid="study-week-card"');
    const chartUse = study.indexOf('<WeeklyStudyChart week={week} />');
    expect(card).toBeGreaterThan(-1);
    expect(chartUse).toBeGreaterThan(card);
    expect(study).not.toContain('role="img" aria-label="이번 주 요일별 순공 시간"');
    expect(study).not.toContain('bg-slate-200');
    expect(study).toContain('meter-track');
    expect(study).toContain('meter-fill ');
    expect(study).toContain('meter-fill-alt');
    expect(study).not.toContain('overflow-hidden rounded-full bg-slate-100');
  });

  it('부모 정산 원장(ParentLedgerPage) 게이지도 meter 토큰 클래스를 쓴다', () => {
    const ledger = read('src/pages/ParentLedgerPage.tsx');
    expect(ledger).toContain('meter-track');
    expect(ledger).toContain('meter-fill ');
    expect(ledger).toContain('meter-fill-alt');
    expect(ledger).not.toContain('overflow-hidden rounded-full bg-slate-100');
  });

  it('v2.0.13 추천 자세는 실사 4장으로 바뀌었고, v2.0.17 부터 프레임·라벨은 CSS 토큰 클래스를 쓴다', () => {
    // v2.0.13: SVG 도표 → 실사 사진(StudyPostureDiagram). 사진 라벨은 어두운 반투명 뱃지 위 흰 글씨라
    // 라이트/다크 모두 대비를 지킨다. 과거 SVG 가 쓰던 --diagram-* 토큰 값은 CSS 에서 유지된다.
    const diagram = read('src/components/StudyPostureDiagram.tsx');
    expect(diagram).toContain('guide/study-pov-front-50cm.jpg');
    expect(diagram).toContain('guide/study-pov-side45-50cm.jpg');
    expect(diagram).toContain('posture-photo');
    expect(diagram).toContain('posture-label');
    expect(diagram).not.toContain('dark:');
    expect(diagram).not.toContain('<svg');
    expect(dark).toMatch(/--diagram-bg:\s*#0d1110/);
    expect(dark).toMatch(/--diagram-ink:\s*#34d399/);
    expect(dark).toMatch(/--diagram-ink-soft:\s*rgba\(52,\s*211,\s*153,\s*0\.7/);
    // 라이트 도표 값은 기존 알라바스터 + 딥 포레스트 그대로
    const root = css.slice(css.indexOf(':root {'), css.indexOf('@layer base'));
    expect(root).toMatch(/--diagram-bg:\s*#f7f6f2/);
    expect(root).toMatch(/--diagram-ink:\s*#0b6b50/);
  });

  it('다크에서 밝은 배지·버튼 위 글씨는 text-on-bright 토큰(--c-on-bright)으로 어두운 잉크가 된다', () => {
    // v2.0.17 — 흩어져 있던 dark:text-[#0D1110] 하드코딩을 --c-on-bright 토큰 클래스로 통일
    expect(dark).toMatch(/--c-on-bright:\s*13 17 16/);
    const root = css.slice(css.indexOf(':root {'), css.indexOf('@layer base'));
    expect(root).toMatch(/--c-on-bright:\s*255 255 255/);
    expect(css).toContain('.text-on-bright {');
    const squat = read('src/components/SquatPosturePanel.tsx');
    expect(squat).toContain("'bg-warn text-on-bright'");
    expect(squat).toContain("'bg-mint text-on-bright'");
    expect(squat).toContain('bg-mint px-3 py-1.5 text-[15px] font-extrabold leading-none text-on-bright shadow-mint');
    expect(read('src/components/BottomNav.tsx')).toContain('bg-warn px-1 text-[10px] font-bold leading-none text-on-bright');
    expect(read('src/pages/WelcomeFlowPage.tsx')).toContain('bg-mint text-on-bright');
    expect(squat).not.toContain('dark:text-[');
    expect(dark).toMatch(/\.btn-blue,\s*\.btn-amber,\s*\.btn-danger\s*\{\s*color:\s*#0d1110;/);
    // 다크에서 #0D1110 잉크 위 밝은 배지 대비도 4.5:1 이상
    expect(contrastOn(hexToRgb('#0D1110'), hexToRgb('#34D399'))).toBeGreaterThanOrEqual(4.5);
    expect(contrastOn(hexToRgb('#0D1110'), hexToRgb('#D9A441'))).toBeGreaterThanOrEqual(4.5);
  });
});
