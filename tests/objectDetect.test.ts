import { describe, expect, it } from 'vitest';
import {
  DISTRACTION_CONSECUTIVE_FRAMES,
  DISTRACTION_MIN_SCORE,
  DISTRACTION_OBJECT_LABELS,
  FUTURE_CUSTOM_OBJECT_LABELS,
  OBJECT_DETECT_INTERVAL_MS,
  OBJECT_STATUS_LABEL,
  STUDY_OBJECT_LABELS,
  createDistractionTracker,
  detectObjectsSafe,
  evaluateObjectFrame,
  formatDistractionBanner,
  labelKo,
  loadObjectDetector,
  mapMpDetections,
  type DetectedObject,
  type ObjectDetectorProvider,
} from '../src/lib/objectDetect';

const fakeVideo = {} as unknown as HTMLVideoElement;

describe('v2.0.2 기기 내 물체 인식 — 클래스 매핑과 설정', () => {
  it('COCO 기반 감지 클래스와 커스텀 확장 슬롯을 분리해 둔다', () => {
    expect(STUDY_OBJECT_LABELS).toContain('book');
    expect(DISTRACTION_OBJECT_LABELS).toContain('cell phone');
    expect(DISTRACTION_OBJECT_LABELS).toContain('remote');
    expect(DISTRACTION_OBJECT_LABELS).toContain('tv');
    expect(DISTRACTION_OBJECT_LABELS).toContain('sports ball');
    // COCO 80 클래스에는 guitar·joystick 전용 클래스가 없어 커스텀 슬롯으로 분리한다
    expect(DISTRACTION_OBJECT_LABELS as readonly string[]).not.toContain('guitar');
    expect(DISTRACTION_OBJECT_LABELS as readonly string[]).not.toContain('joystick');
    expect(FUTURE_CUSTOM_OBJECT_LABELS).toContain('guitar');
    expect(FUTURE_CUSTOM_OBJECT_LABELS).toContain('joystick');
    expect(FUTURE_CUSTOM_OBJECT_LABELS).toContain('game controller');
  });

  it('감지 간격·최소 신뢰도·연속 프레임 기준이 설정대로다', () => {
    expect(OBJECT_DETECT_INTERVAL_MS).toBeGreaterThanOrEqual(1000);
    expect(OBJECT_DETECT_INTERVAL_MS).toBeLessThanOrEqual(1500);
    expect(DISTRACTION_MIN_SCORE).toBe(0.5);
    expect(DISTRACTION_CONSECUTIVE_FRAMES).toBe(2);
  });
});

describe('v2.0.2 evaluateObjectFrame — 학습 물체 표시·딴짓 연속 감지', () => {
  it('book 이 잡히면 학습 상태(책 감지됨)를 표시하고 정지하지 않는다', () => {
    const tracker = createDistractionTracker();
    const res = evaluateObjectFrame(tracker, [{ label: 'book', score: 0.82 }]);
    expect(res.studyObjects).toHaveLength(1);
    expect(res.distractions).toHaveLength(0);
    expect(res.shouldPause).toBe(false);
    expect(res.status).toBe('book');
    expect(res.statusPill).toBe(OBJECT_STATUS_LABEL.book);
    expect(res.statusPill).toBe('책 감지됨');
  });

  it('신뢰도가 0.50 미만인 물체는 무시한다', () => {
    const tracker = createDistractionTracker();
    const res = evaluateObjectFrame(tracker, [
      { label: 'cell phone', score: 0.49 },
      { label: 'book', score: 0.3 },
    ]);
    expect(res.distractions).toHaveLength(0);
    expect(res.studyObjects).toHaveLength(0);
    expect(res.shouldPause).toBe(false);
    expect(res.status).toBeNull();
    expect(res.statusPill).toBeNull();
  });

  it('cell phone 이 단일 프레임만 잡히면 오탐으로 보고 정지하지 않는다', () => {
    const tracker = createDistractionTracker();
    const res = evaluateObjectFrame(tracker, [{ label: 'cell phone', score: 0.9 }]);
    expect(res.shouldPause).toBe(false);
    expect(res.trigger).toBeNull();
    expect(res.consecutive).toBe(1);
    expect(res.status).toBe('distraction');
    expect(res.statusPill).toBe('딴짓 감지');
  });

  it('cell phone 이 연속 2프레임 잡히면 자동 일시정지를 트리거한다', () => {
    const tracker = createDistractionTracker();
    const first = evaluateObjectFrame(tracker, [{ label: 'cell phone', score: 0.88 }]);
    expect(first.shouldPause).toBe(false);
    const second = evaluateObjectFrame(tracker, [{ label: 'cell phone', score: 0.91 }]);
    expect(second.shouldPause).toBe(true);
    expect(second.trigger).toEqual({ label: 'cell phone', labelKo: '휴대폰', score: 0.91 });
    // 트리거 후 연속 카운터는 초기화되어 바로 다음 프레임에서 또 정지하지 않는다
    expect(second.consecutive).toBe(0);
    const third = evaluateObjectFrame(tracker, [{ label: 'cell phone', score: 0.9 }]);
    expect(third.shouldPause).toBe(false);
  });

  it('remote(리모컨)도 연속 감지 시 자동 일시정지를 트리거한다', () => {
    const tracker = createDistractionTracker();
    evaluateObjectFrame(tracker, [{ label: 'remote', score: 0.64 }]);
    const res = evaluateObjectFrame(tracker, [{ label: 'remote', score: 0.72 }]);
    expect(res.shouldPause).toBe(true);
    expect(res.trigger?.label).toBe('remote');
    expect(res.trigger?.labelKo).toBe('리모컨');
    expect(formatDistractionBanner(res.trigger!.labelKo)).toBe(
      '리모컨이(가) 감지돼 잠깐 멈췄어요. 책·노트만 두고 다시 이어가요!',
    );
  });

  it('화면에 보이는 딴짓 물체 이름에는 기타·조이스틱·게임기가 없다', () => {
    const visible = DISTRACTION_OBJECT_LABELS.flatMap((label) => [labelKo(label), formatDistractionBanner(labelKo(label))]).join('\n');
    expect(visible).not.toMatch(/기타|조이스틱|게임기/);
  });

  it('중간에 딴짓 물체가 사라진 프레임이 끼면 연속 카운트가 초기화된다', () => {
    const tracker = createDistractionTracker();
    evaluateObjectFrame(tracker, [{ label: 'tv', score: 0.7 }]);
    const cleared = evaluateObjectFrame(tracker, [{ label: 'book', score: 0.8 }]);
    expect(cleared.consecutive).toBe(0);
    expect(cleared.status).toBe('book');
    const again = evaluateObjectFrame(tracker, [{ label: 'tv', score: 0.7 }]);
    expect(again.shouldPause).toBe(false);
    expect(again.consecutive).toBe(1);
  });

  it('같은 프레임에 책과 휴대폰이 함께 있으면 딴짓이 우선한다', () => {
    const tracker = createDistractionTracker();
    const frame: DetectedObject[] = [
      { label: 'book', score: 0.9 },
      { label: 'cell phone', score: 0.6 },
    ];
    evaluateObjectFrame(tracker, frame);
    const res = evaluateObjectFrame(tracker, frame);
    expect(res.shouldPause).toBe(true);
    expect(res.trigger?.label).toBe('cell phone');
    expect(res.status).toBe('distraction');
    expect(res.studyObjects).toHaveLength(1);
  });

  it('배너 문구는 감지된 물체 이름을 그대로 넣는다', () => {
    expect(formatDistractionBanner(labelKo('cell phone'))).toBe(
      '휴대폰이(가) 감지돼 잠깐 멈췄어요. 책·노트만 두고 다시 이어가요!',
    );
    expect(formatDistractionBanner(labelKo('sports ball'))).toContain('공이(가) 감지돼');
  });
});

describe('v2.0.2 모델 로드·추론 실패 시 안전 폴백', () => {
  it('모델 로드가 실패해도 throw 없이 null 을 돌려준다', async () => {
    const provider = await loadObjectDetector(async () => {
      throw new Error('model load failed');
    });
    expect(provider).toBeNull();
  });

  it('provider 가 없거나 추론이 던져도 빈 배열로 폴백한다', async () => {
    expect(await detectObjectsSafe(null, fakeVideo)).toEqual([]);
    const throwing: ObjectDetectorProvider = {
      name: 'broken',
      detect: async () => {
        throw new Error('inference failed');
      },
    };
    expect(await detectObjectsSafe(throwing, fakeVideo)).toEqual([]);
    const ok: ObjectDetectorProvider = {
      name: 'stub',
      detect: async () => [{ label: 'book', score: 0.9 }],
    };
    expect(await detectObjectsSafe(ok, fakeVideo)).toEqual([{ label: 'book', score: 0.9 }]);
  });

  it('MediaPipe 감지 결과를 DetectedObject 로 매핑한다', () => {
    const mapped = mapMpDetections([
      { categories: [{ categoryName: 'book', score: 0.87 }] },
      { categories: [{ categoryName: 'cell phone', score: 0.55 }] },
      { categories: [] },
      {},
    ]);
    expect(mapped).toEqual([
      { label: 'book', score: 0.87 },
      { label: 'cell phone', score: 0.55 },
    ]);
  });

  it('커스텀 provider 를 꽂을 수 있는 슬롯이 열려 있다', async () => {
    const custom: ObjectDetectorProvider = {
      name: 'custom-guitar-model',
      detect: async () => [{ label: 'guitar', score: 0.8 }],
    };
    const loaded = await loadObjectDetector(async () => custom);
    expect(loaded).toBe(custom);
    expect(await detectObjectsSafe(loaded, fakeVideo)).toEqual([{ label: 'guitar', score: 0.8 }]);
  });
});
