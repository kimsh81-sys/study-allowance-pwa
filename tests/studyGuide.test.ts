import { describe, expect, it } from 'vitest';
import { collectStudyGuideCopy, STUDY_GUIDE_COPY } from '../src/lib/studyGuide';
import { FORBIDDEN_CLAIMS, containsForbiddenClaim } from '../src/lib/onboarding';

describe('v2.0.3 공부 카메라 촬영 안내 문구 — 책·노트 구도만 남긴다', () => {
  it('책·노트 촬영 구도 안내가 들어 있다', () => {
    const all = collectStudyGuideCopy().join('\n');
    expect(all).toContain('책');
    expect(all).toContain('노트');
    expect(STUDY_GUIDE_COPY.framingLine).toBe('책이나 노트가 화면에 함께 보이게 놓아 주세요');
    expect(STUDY_GUIDE_COPY.framingDetail).toContain('책');
    expect(STUDY_GUIDE_COPY.framingDetail).toContain('노트');
  });

  it('UI 문구에 기타·조이스틱·게임기 언급이 없다', () => {
    const all = collectStudyGuideCopy().join('\n');
    expect(all).not.toMatch(/기타|조이스틱|게임기/);
    expect(Object.keys(STUDY_GUIDE_COPY)).not.toContain('stopLine');
    expect(Object.keys(STUDY_GUIDE_COPY)).not.toContain('stopTitle');
  });

  it('과장·허위 금지 문구가 없다', () => {
    expect(FORBIDDEN_CLAIMS).toContain('이의제기');
    const all = collectStudyGuideCopy().join('\n');
    expect(containsForbiddenClaim(all)).toBe(false);
    expect(all).not.toMatch(/금감원|정부\s*보증|원천\s*차단|국내\s*저장|100\s*%\s*(자동|정확)|완벽\s*(감지|차단)|절대/);
  });
});
