// 공부하면 용돈줌 v2.0.16 — 폰 거치 각도·움직임 센서 훅
// · 공부 시작(사용자 탭) 핸들러에서 requestDeviceSensorPermissions() 를 조용히 1회 호출한다 (iOS Safari)
// · 안드로이드 크롬 등 권한 API 가 없는 기기는 바로 deviceorientation·devicemotion 리스너를 등록한다
// · 센서 값이 없으면(미지원·PC·권한 거부) tilt='none' → 게이트가 차단하지 않는 안전 폴백으로 카메라 판정만 쓴다
import { useEffect, useRef, useState } from 'react';
import {
  createMotionGuard,
  createPhoneTiltGuard,
  stepMotionGuard,
  stepPhoneTiltGuard,
  toMotionReading,
  type MotionGuardState,
  type PhoneTiltGuardState,
} from './deviceSensors';

/** 각도·움직임 확정 상태를 다시 계산하는 주기 (250ms ≈ 카메라 판정 표본과 같음) */
const POSTURE_EVAL_INTERVAL_MS = 250;
/** 이 시간 넘게 deviceorientation 이벤트가 없으면 각도 판정을 버리고 폴백(tilt='none')한다 */
const ORIENTATION_STALE_MS = 2000;

export interface DevicePosture {
  /** 'none' = 각도 이벤트 없음(미지원·권한 거부) → 폴백, 'pending' = 정상 거치 미확인, 'ok', 'bad' */
  tilt: 'none' | 'pending' | 'ok' | 'bad';
  /** 손에 들고 흔드는 중 (확정) */
  moving: boolean;
}

const EMPTY_POSTURE: DevicePosture = { tilt: 'none', moving: false };

/**
 * iOS Safari 13+ 센서 권한을 요청한다. 반드시 사용자 탭 핸들러 안에서 호출해야 한다.
 * 권한 API 가 없으면(안드로이드 크롬·PC) 아무것도 하지 않는다. 거부·실패해도 예외를 던지지 않는다(안전 폴백).
 */
export async function requestDeviceSensorPermissions(): Promise<void> {
  try {
    if (typeof window === 'undefined') return;
    const orientationCtor =
      typeof DeviceOrientationEvent !== 'undefined'
        ? (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> })
        : null;
    if (orientationCtor && typeof orientationCtor.requestPermission === 'function') {
      try {
        await orientationCtor.requestPermission();
      } catch {
        // 권한 거부/실패 → 센서 값이 없으면 안전 폴백
      }
    }
    const motionCtor =
      typeof DeviceMotionEvent !== 'undefined'
        ? (DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> })
        : null;
    if (motionCtor && typeof motionCtor.requestPermission === 'function') {
      try {
        await motionCtor.requestPermission();
      } catch {
        // 권한 거부/실패 → 센서 값이 없으면 안전 폴백
      }
    }
  } catch {
    // 권한 API 미지원 환경
  }
}

export function useDevicePosture(enabled = true): DevicePosture {
  const [posture, setPosture] = useState<DevicePosture>(EMPTY_POSTURE);
  const latestOrientationRef = useRef<{ beta: number; gamma: number; at: number } | null>(null);
  const tiltGuardRef = useRef<PhoneTiltGuardState>(createPhoneTiltGuard());
  const motionGuardRef = useRef<MotionGuardState>(createMotionGuard());

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      setPosture(EMPTY_POSTURE);
      return;
    }

    const onOrientation = (event: DeviceOrientationEvent) => {
      const beta = event.beta;
      if (typeof beta !== 'number' || !Number.isFinite(beta)) return;
      const gamma = typeof event.gamma === 'number' && Number.isFinite(event.gamma) ? event.gamma : 0;
      latestOrientationRef.current = { beta, gamma, at: Date.now() };
    };
    const onMotion = (event: DeviceMotionEvent) => {
      const reading = toMotionReading(event as unknown as { acceleration?: unknown; accelerationIncludingGravity?: unknown });
      if (!reading) return;
      motionGuardRef.current = stepMotionGuard(motionGuardRef.current, Date.now(), reading);
    };

    window.addEventListener('deviceorientation', onOrientation);
    window.addEventListener('devicemotion', onMotion);

    const id = window.setInterval(() => {
      const now = Date.now();
      const o = latestOrientationRef.current;
      if (o && now - o.at <= ORIENTATION_STALE_MS) {
        tiltGuardRef.current = stepPhoneTiltGuard(tiltGuardRef.current, o.beta, o.gamma);
      } else {
        tiltGuardRef.current = createPhoneTiltGuard();
      }
      const tilt: DevicePosture['tilt'] = o && now - o.at <= ORIENTATION_STALE_MS ? tiltGuardRef.current.status : 'none';
      const moving = motionGuardRef.current.moving;
      setPosture((prev) => (prev.tilt === tilt && prev.moving === moving ? prev : { tilt, moving }));
    }, POSTURE_EVAL_INTERVAL_MS);

    return () => {
      window.removeEventListener('deviceorientation', onOrientation);
      window.removeEventListener('devicemotion', onMotion);
      window.clearInterval(id);
    };
  }, [enabled]);

  return posture;
}
