import { describe, expect, it } from 'vitest';
import {
  FOCUS_VERIFICATION_THRESHOLDS,
  MIN_COVERAGE_RATIO,
  MIN_FOCUS_RATIO,
  MIN_FOCUS_SAMPLES,
  POSE_THRESHOLDS,
  detectDeviceKind,
  estimatePitch,
  estimateYaw,
  evaluateFocusVerification,
  formatFocusMetrics,
  isLookingDownOrSide,
  isLookingFrontScreen,
  isNearCalibration,
  judgeFocusPose,
  makeFocusAggregation,
  poseFromLandmarks,
  type FaceLandmark,
} from './focusPose';

/** 원하는 yaw·pitch 가 나오도록 MediaPipe 얼굴 랜드마크(468개)를 만든다 */
function faceLandmarks(yaw: number, pitch: number): FaceLandmark[] {
  const landmarks: FaceLandmark[] = Array.from({ length: 468 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  landmarks[234] = { x: 0.3, y: 0.4, z: 0 }; // 왼쪽 볼
  landmarks[454] = { x: 0.7, y: 0.4, z: 0 }; // 오른쪽 볼 (중심 0.5, 폭 0.4)
  landmarks[10] = { x: 0.5, y: 0.2, z: 0 }; // 이마
  landmarks[152] = { x: 0.5, y: 0.6, z: 0 }; // 턱 (중심 0.4, 높이 0.4)
  landmarks[1] = { x: 0.5 + yaw * 0.4, y: 0.4 + pitch * 0.4, z: 0 }; // 코
  return landmarks;
}

describe('고개 방향(yaw·pitch) 추정', () => {
  it('정면 얼굴은 yaw 0 · pitch 0 이다', () => {
    const lm = faceLandmarks(0, 0);
    expect(estimateYaw(lm)).toBeCloseTo(0, 5);
    expect(estimatePitch(lm)).toBeCloseTo(0, 5);
  });

  it('코가 오른쪽으로 치우치면 yaw 가 커지고, 아래로 내려오면 pitch 가 커진다', () => {
    const side = poseFromLandmarks(faceLandmarks(0.3, 0));
    expect(side.yaw).toBeCloseTo(0.3, 5);
    expect(side.pitch).toBeCloseTo(0, 5);

    const left = estimateYaw(faceLandmarks(-0.3, 0));
    expect(left).toBeCloseTo(-0.3, 5);

    const down = poseFromLandmarks(faceLandmarks(0, 0.2));
    expect(down.pitch).toBeCloseTo(0.2, 5);
    expect(down.yaw).toBeCloseTo(0, 5);
  });
});

describe('기본 판정 (PC·모바일 공통): 아래(책)·옆 = 순공, 정면 = 딴짓 경고', () => {
  it('아래(책상) 보기 — pitch > 0.14 → 순공 ✅', () => {
    const v = judgeFocusPose({ yaw: 0, pitch: 0.2 }, { device: 'pc', lectureMode: false });
    expect(v.status).toBe('focus');
    expect(v.reason).toBe('down');
    expect(v.label).toContain('아래');
  });

  it('옆 방향 보기 — |yaw| > 0.22 → 순공 ✅ (좌우 모두)', () => {
    const right = judgeFocusPose({ yaw: 0.3, pitch: 0.05 }, { device: 'pc', lectureMode: false });
    expect(right.status).toBe('focus');
    expect(right.reason).toBe('side');

    const left = judgeFocusPose({ yaw: -0.3, pitch: 0.05 }, { device: 'mobile', lectureMode: false });
    expect(left.status).toBe('focus');
    expect(left.reason).toBe('side');
  });

  it('기기 정면 — |yaw| <= 0.22 && pitch <= 0.14 → 딴짓 경고 ⚠️', () => {
    const pc = judgeFocusPose({ yaw: 0.1, pitch: 0.05 }, { device: 'pc', lectureMode: false });
    expect(pc.status).toBe('warn');
    expect(pc.reason).toBe('front');
    expect(pc.label).toBe('PC 정면 봄 ⚠️');

    const mobile = judgeFocusPose({ yaw: 0, pitch: 0 }, { device: 'mobile', lectureMode: false });
    expect(mobile.status).toBe('warn');
    expect(mobile.label).toBe('폰 정면 봄 ⚠️');
  });

  it('경계값: yaw 0.22 · pitch 0.14 는 정면(경고), 조금만 넘으면 순공', () => {
    const edge = judgeFocusPose(
      { yaw: POSE_THRESHOLDS.yaw, pitch: POSE_THRESHOLDS.pitch },
      { device: 'pc', lectureMode: false },
    );
    expect(edge.status).toBe('warn');

    expect(judgeFocusPose({ yaw: 0.2201, pitch: 0.14 }, { device: 'pc', lectureMode: false }).status).toBe('focus');
    expect(judgeFocusPose({ yaw: 0.22, pitch: 0.1401 }, { device: 'pc', lectureMode: false }).status).toBe('focus');
  });

  it('isLookingFrontScreen · isLookingDownOrSide 는 서로 여집합이다', () => {
    const samples = [
      { yaw: 0, pitch: 0 },
      { yaw: 0.22, pitch: 0.14 },
      { yaw: -0.3, pitch: 0 },
      { yaw: 0, pitch: 0.2 },
      { yaw: 0.5, pitch: 0.5 },
    ];
    for (const p of samples) {
      expect(isLookingFrontScreen(p)).toBe(!isLookingDownOrSide(p));
    }
  });
});

describe('PC 인강 모드 — 화면 정면(인강 시청 자세)을 너그럽게 순공으로 허용', () => {
  it('인강 모드 ON 이면 정면을 봐도 순공 ✅ (reason = lecture)', () => {
    const v = judgeFocusPose({ yaw: 0.05, pitch: 0.02 }, { device: 'pc', lectureMode: true });
    expect(v.status).toBe('focus');
    expect(v.reason).toBe('lecture');
    expect(v.label).toContain('인강');
  });

  it('인강 모드에서도 아래·옆 자세는 그대로 순공이다', () => {
    expect(judgeFocusPose({ yaw: 0, pitch: 0.25 }, { device: 'pc', lectureMode: true }).reason).toBe('down');
    expect(judgeFocusPose({ yaw: 0.4, pitch: 0.05 }, { device: 'pc', lectureMode: true }).reason).toBe('side');
  });

  it('인강 모드 OFF 면 같은 정면 자세가 경고다', () => {
    const off = judgeFocusPose({ yaw: 0.05, pitch: 0.02 }, { device: 'pc', lectureMode: false });
    expect(off.status).toBe('warn');
  });

  it('인강 모드 ON 이면 캘리브레이션 기준 밖의 정면 자세도 순공으로 허용한다', () => {
    const v = judgeFocusPose(
      { yaw: 0, pitch: 0.02 },
      { device: 'pc', lectureMode: true, calibration: { yaw: 0.3, pitch: 0.05 } },
    );
    expect(v.status).toBe('focus');
    expect(v.reason).toBe('lecture');
  });
});

describe("'이 방향이 공부' 2D 캘리브레이션", () => {
  const calibration = { yaw: 0.28, pitch: 0.05 };

  it('저장한 기준점 주변(±0.22 / ±0.16)이면 순공 ✅', () => {
    const near = judgeFocusPose({ yaw: 0.3, pitch: 0.1 }, { device: 'pc', lectureMode: false, calibration });
    expect(near.status).toBe('focus');
    expect(near.reason).toBe('calibrated');
    expect(near.label).toContain('저장한 공부 방향');

    // 경계값도 포함
    expect(isNearCalibration({ yaw: calibration.yaw + 0.22, pitch: calibration.pitch - 0.16 }, calibration)).toBe(true);
    expect(isNearCalibration({ yaw: calibration.yaw + 0.221, pitch: calibration.pitch }, calibration)).toBe(false);
    expect(isNearCalibration({ yaw: calibration.yaw, pitch: calibration.pitch + 0.161 }, calibration)).toBe(false);
  });

  it('기준점에서 멀고 화면 정면을 보면 정면 경고 ⚠️', () => {
    const front = judgeFocusPose({ yaw: 0, pitch: 0.02 }, { device: 'mobile', lectureMode: false, calibration });
    expect(front.status).toBe('warn');
    expect(front.reason).toBe('front');
    expect(front.label).toBe('폰 정면 봄 ⚠️');
  });

  it('기준점에서 멀고 정면도 아니면 공부 방향 벗어남 경고 ⚠️', () => {
    const deviated = judgeFocusPose({ yaw: -0.3, pitch: 0.3 }, { device: 'pc', lectureMode: false, calibration });
    expect(deviated.status).toBe('warn');
    expect(deviated.reason).toBe('deviated');
    expect(deviated.label).toContain('벗어남');
  });

  it('pitch 기준이 아래쪽이면 정면은 범위 밖이라 경고가 된다', () => {
    const downCal = { yaw: 0, pitch: 0.35 };
    const front = judgeFocusPose({ yaw: 0.05, pitch: 0.05 }, { device: 'pc', lectureMode: false, calibration: downCal });
    expect(front.status).toBe('warn');
    expect(front.reason).toBe('front');

    const down = judgeFocusPose({ yaw: 0.05, pitch: 0.36 }, { device: 'pc', lectureMode: false, calibration: downCal });
    expect(down.status).toBe('focus');
    expect(down.reason).toBe('calibrated');
  });

  it('캘리브레이션이 없으면 기본값(아래·옆=순공)으로 판정한다', () => {
    const v = judgeFocusPose({ yaw: 0.3, pitch: 0.05 }, { device: 'pc', lectureMode: false, calibration: null });
    expect(v.status).toBe('focus');
    expect(v.reason).toBe('side');
  });
});

describe('기기 문구 선택', () => {
  it('모바일 UA·태블릿 터치는 mobile, 데스크톱은 pc', () => {
    expect(detectDeviceKind('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148')).toBe('mobile');
    expect(detectDeviceKind('Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile')).toBe('mobile');
    expect(detectDeviceKind('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe('mobile'); // 아이패드
    expect(detectDeviceKind('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe('pc');
    expect(detectDeviceKind('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('pc');
  });
});

describe('화면 인증 지속성 집계 — evaluateFocusVerification (숫자 집계만으로 confirmed / pending)', () => {
  it('기본 임계값은 커버리지 50% · 순공 비율 70% · 최소 샘플 4개다', () => {
    expect(MIN_COVERAGE_RATIO).toBe(0.5);
    expect(MIN_FOCUS_RATIO).toBe(0.7);
    expect(MIN_FOCUS_SAMPLES).toBe(4);
    expect(FOCUS_VERIFICATION_THRESHOLDS).toEqual({
      minCoverageRatio: 0.5,
      minFocusRatio: 0.7,
      minFocusSamples: 4,
    });
  });

  it('makeFocusAggregation 이 원시 카운터에서 커버리지·순공 비율을 계산한다', () => {
    const agg = makeFocusAggregation({
      totalSamples: 100,
      focusSamples: 82,
      noFaceSamples: 10,
      warningSamples: 8,
      awayCount: 2,
      sampledMs: 300_000,
      focusDurationMs: 360_000,
    });
    expect(agg.coverageRatio).toBeCloseTo(300_000 / 360_000, 6);
    expect(agg.focusRatio).toBeCloseTo(0.82, 6);
    expect(formatFocusMetrics(agg)).toBe('화면 인증 82% · 커버리지 83%');
  });

  it('③ 정상 지속 사용(순공 82% · 커버리지 83%) → confirmed · 양호', () => {
    const agg = makeFocusAggregation({
      totalSamples: 100,
      focusSamples: 82,
      noFaceSamples: 10,
      warningSamples: 8,
      sampledMs: 300_000,
      focusDurationMs: 360_000,
    });
    const res = evaluateFocusVerification(agg);
    expect(res.verified).toBe(true);
    expect(res.bucket).toBe('confirmed');
    expect(res.reason).toBe('화면 인증 82% · 커버리지 83%');
  });

  it('① focus 1틱 후 카메라 OFF — 커버리지 미달로 pending (차감·반려 아님)', () => {
    const agg = makeFocusAggregation({
      totalSamples: 1,
      focusSamples: 1,
      sampledMs: 250,
      focusDurationMs: 360_000,
    });
    const res = evaluateFocusVerification(agg);
    expect(res.verified).toBe(false);
    expect(res.bucket).toBe('pending');
    expect(res.reason).toBe('화면 인증 커버리지 부족 (0%)');
  });

  it('② 얼굴 없음(noFaceSamples)이 다수 — 순공 비율 미달로 pending', () => {
    const agg = makeFocusAggregation({
      totalSamples: 10,
      focusSamples: 4,
      noFaceSamples: 6,
      sampledMs: 250_000,
      focusDurationMs: 360_000,
    });
    expect(agg.coverageRatio).toBeGreaterThanOrEqual(0.5);
    const res = evaluateFocusVerification(agg);
    expect(res.verified).toBe(false);
    expect(res.bucket).toBe('pending');
    expect(res.reason).toBe('화면 인증 순공 비율 낮음 (40%)');
  });

  it('④ 경계값: 정확히 커버리지 50% · 순공 70% 는 통과한다', () => {
    const exact = makeFocusAggregation({
      totalSamples: 10,
      focusSamples: 7,
      sampledMs: 500,
      focusDurationMs: 1000,
    });
    expect(exact.coverageRatio).toBe(0.5);
    expect(exact.focusRatio).toBe(0.7);
    const res = evaluateFocusVerification(exact);
    expect(res.verified).toBe(true);
    expect(res.bucket).toBe('confirmed');
    expect(res.reason).toBe('화면 인증 70% · 커버리지 50%');
  });

  it('④ 경계값: 커버리지 49% 는 pending', () => {
    const under = makeFocusAggregation({
      totalSamples: 10,
      focusSamples: 8,
      sampledMs: 490,
      focusDurationMs: 1000,
    });
    const res = evaluateFocusVerification(under);
    expect(res.verified).toBe(false);
    expect(res.reason).toBe('화면 인증 커버리지 부족 (49%)');
  });

  it('④ 경계값: 순공 비율 69% 는 pending', () => {
    const under = makeFocusAggregation({
      totalSamples: 100,
      focusSamples: 69,
      noFaceSamples: 31,
      sampledMs: 1000,
      focusDurationMs: 1000,
    });
    const res = evaluateFocusVerification(under);
    expect(res.verified).toBe(false);
    expect(res.reason).toBe('화면 인증 순공 비율 낮음 (69%)');
  });

  it('비율을 채워도 샘플이 최소 4개 미만이면 pending', () => {
    const few = makeFocusAggregation({
      totalSamples: 3,
      focusSamples: 3,
      sampledMs: 1000,
      focusDurationMs: 1000,
    });
    const res = evaluateFocusVerification(few);
    expect(res.verified).toBe(false);
    expect(res.bucket).toBe('pending');
    expect(res.reason).toBe('화면 인증 샘플 부족 (3개)');
  });

  it('비율 필드가 아니라 원시 카운터로 다시 계산한다 (변조·구버전 값 방어)', () => {
    const forged = {
      ...makeFocusAggregation({ totalSamples: 1, focusSamples: 1, sampledMs: 250, focusDurationMs: 360_000 }),
      coverageRatio: 1,
      focusRatio: 1,
    };
    const res = evaluateFocusVerification(forged);
    expect(res.verified).toBe(false);
    expect(res.reason).toBe('화면 인증 커버리지 부족 (0%)');
  });

  it('임계값을 인자로 조정할 수 있다', () => {
    const agg = makeFocusAggregation({
      totalSamples: 10,
      focusSamples: 6,
      sampledMs: 400,
      focusDurationMs: 1000,
    });
    expect(evaluateFocusVerification(agg).verified).toBe(false);
    expect(evaluateFocusVerification(agg, { minCoverageRatio: 0.4, minFocusRatio: 0.6 }).verified).toBe(true);
  });
});
