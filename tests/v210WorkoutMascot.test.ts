import { describe, expect, it } from 'vitest';
// @ts-expect-error -- @types/node 미설치(번들 의존성 없음). 테스트 런타임(vitest/node)에는 Node 내장 모듈이 있다
import { existsSync, readFileSync } from 'node:fs';

const read = (path: string): string => readFileSync(path, 'utf8');
const stripComments = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

describe('v2.0.10 공부용 첫 화면 — 스쿼트 유도 제거', () => {
  it('ChildStudyPage 에는 SquatNudge import·렌더와 스쿼트·미션용 유도 문구가 없다', () => {
    const raw = read('src/pages/ChildStudyPage.tsx');
    const study = stripComments(raw);
    expect(study).not.toContain('SquatNudge');
    expect(study).not.toContain('squat-nudge');
    expect(raw).not.toContain('스쿼트');
    expect(raw).not.toContain('미션용');
    // 방금 끝난 공부 카드 자체는 그대로 남는다
    expect(study).toContain('lastEnded &&');
    expect(study).toContain('<SessionCard session={lastEnded} highlight allowDeleteProof />');
  });

  it('스쿼트 유도는 StudySessionView(어두운 세션 화면) 안에만 남는다 — 쉬는 시간·잠깐 쉬기·눈 감음', () => {
    const session = read('src/components/StudySessionView.tsx');
    expect(session).toContain('<SquatNudge tone="dark" />');
    expect(session).toContain('shouldShowSquatNudge(');
    expect(session).toContain('eyesClosedPaused');
    // 세션 화면 밖(공부용 첫 화면·미션/마이 등)에서 SquatNudge 를 쓰는 곳은 없다
    for (const file of [
      'src/pages/ChildStudyPage.tsx',
      'src/pages/ChildMissionPage.tsx',
      'src/pages/ParentMissionPage.tsx',
      'src/pages/ChildMyPage.tsx',
      'src/pages/ChildRecordsPage.tsx',
    ]) {
      expect(read(file), file).not.toContain('SquatNudge');
    }
  });
});

describe('v2.0.10 운동 머리끈 공룡 마스코트 — 미션용(자녀·부모)', () => {
  it('ChildMissionPage 와 ParentMissionPage 가 variant="workout"(mascot-workout.png)을 쓰고 goal 마스코트는 쓰지 않는다', () => {
    const child = read('src/pages/ChildMissionPage.tsx');
    const parent = read('src/pages/ParentMissionPage.tsx');
    for (const [name, src] of [
      ['ChildMissionPage', child],
      ['ParentMissionPage', parent],
    ]) {
      expect(src, name).toContain('<GongbuyongMascot variant="workout"');
      expect(src, name).not.toContain('variant="goal"');
      expect(src, name).not.toContain('mascot-goal.png');
    }
    expect(child).toContain('data-testid="squat-progress-card"');
    expect(parent).toContain('data-testid="parent-squat-progress-card"');
  });

  it('GongbuyongMascot 이 workout → mascot-workout.png 로 연결하고 alt 문구도 운동 공룡으로 붙인다', () => {
    const mascot = read('src/components/GongbuyongMascot.tsx');
    expect(mascot).toContain("workout: 'mascot-workout.png'");
    expect(mascot).toContain("workout: '운동 머리끈을 쓴 아기 공룡 마스코트'");
    expect(mascot).toContain('MASCOT_ALT[variant]');
    const onboarding = read('src/lib/onboarding.ts');
    expect(onboarding).toContain("'workout'");
  });

  it('정산서(ParentReviewPage)의 체크리스트 공룡(mascot-goal.png)은 그대로 유지된다', () => {
    const review = read('src/pages/ParentReviewPage.tsx');
    expect(review).toContain('variant="goal"');
    expect(existsSync('public/mascot/mascot-goal.png')).toBe(true);
  });

  it('public/mascot/mascot-workout.png 이 존재하고 512×512 RGBA PNG 다', () => {
    expect(existsSync('public/mascot/mascot-workout.png')).toBe(true);
    const png = readFileSync('public/mascot/mascot-workout.png');
    // PNG 시그니처
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    // IHDR: width(4) height(4) bitDepth(1) colorType(1) — colorType 6 = RGBA
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    expect(width).toBe(512);
    expect(height).toBe(512);
    expect(png[24]).toBe(8);
    expect(png[25]).toBe(6);
    expect(png.length).toBeGreaterThan(20_000);
  });
});
