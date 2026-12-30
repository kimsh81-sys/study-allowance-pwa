// 공부 카메라 촬영 안내 · 공부 인정 중단 기준 — v2.0.2
// · 사용자 지시: 카메라에 책·노트가 함께 찍히게 안내, 기타·조이스틱을 들고 있으면 바로 끄도록 안내
// · 짧고 담백한 두 줄 — 과장·허위 문구(FORBIDDEN_CLAIMS)나 해명·사족 문구는 넣지 않는다
// 이 파일의 상수는 단위 테스트(tests/studyGuide.test.ts)로 검증한다.

export const STUDY_GUIDE_COPY = {
  title: '카메라 촬영 안내',
  sheetIntro: '공부한 만큼 인정받으려면 두 가지만 기억해요',
  framingTitle: '촬영 구도',
  framingLine: '책이나 노트가 화면에 함께 보이게 놓아 주세요',
  framingDetail: '책상과 손, 책, 노트가 같이 보이도록 카메라를 두면 좋아요',
  stopTitle: '공부 인정 중단',
  stopLine: '기타를 매거나 조이스틱·게임기를 들고 있으면 바로 꺼야 해요',
  openLabel: '촬영 안내',
  openShort: '촬영 안내 · 책이나 노트가 함께 보이게',
  close: '확인',
} as const;

/** 화면에 실제로 쓰는 촬영 안내 문구 전부 (테스트·금지 문구 검사용) */
export function collectStudyGuideCopy(): string[] {
  return Object.values(STUDY_GUIDE_COPY);
}
