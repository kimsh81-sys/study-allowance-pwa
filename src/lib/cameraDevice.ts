// 공부하면 용돈줌 v2.0.24 — 판정 기기 선택 · 기기별 2초 자세 캘리브레이션
//
// · 공부와 스쿼트가 같은 기기 선택값(localStorage)을 공유한다.
// · 캘리브레이션 기준점(yaw/pitch/eyeGazeVertical 중앙값)은 기기별로 따로 저장한다.
// · 오디오 싱크 시각은 public/audio/calib-start.mp3 를 ffmpeg silencedetect 로 실측한 값이다.
//   (문장 "평소처럼...있어주세요" 0~3.1s → "시이작!" 3.61s → "하나!" 5.28s → "둘!" 6.94s → 끝 7.69s)
import { useSyncExternalStore } from 'react';

export type CameraDeviceKind = 'phone_tablet' | 'webcam' | 'laptop';

export const CAMERA_DEVICE_KINDS: readonly CameraDeviceKind[] = ['phone_tablet', 'webcam', 'laptop'];
export const DEFAULT_CAMERA_DEVICE: CameraDeviceKind = 'phone_tablet';

export const CAMERA_DEVICE_STORAGE_KEY = 'study-allowance-camera-device-v1';
export const CAMERA_CALIBRATION_STORAGE_KEY = 'study-allowance-camera-calibration-v1';

export const CAMERA_DEVICE_QUESTION = '뭘로 판정하나요?';
export const CAMERA_DEVICE_OPTIONS: readonly { kind: CameraDeviceKind; label: string; shortLabel: string }[] = [
  { kind: 'phone_tablet', label: '1. 폰, 태블릿', shortLabel: '폰, 태블릿' },
  { kind: 'webcam', label: '2. 웹캠', shortLabel: '웹캠' },
  { kind: 'laptop', label: '3. 노트북', shortLabel: '노트북' },
];

export function isCameraDeviceKind(value: unknown): value is CameraDeviceKind {
  return value === 'phone_tablet' || value === 'webcam' || value === 'laptop';
}

export function cameraDeviceLabel(kind: CameraDeviceKind, withNumber = false): string {
  const option = CAMERA_DEVICE_OPTIONS.find((o) => o.kind === kind) ?? CAMERA_DEVICE_OPTIONS[0];
  return withNumber ? option.label : option.shortLabel;
}

// ---------------------------------------------------------------------------
// 기기별 캘리브레이션 프로필
// ---------------------------------------------------------------------------
export interface CalibrationProfile {
  /** 기준 자세의 좌우 고개 방향 중앙값 */
  yaw: number;
  /** 기준 자세의 상하 고개 방향 중앙값 */
  pitch: number;
  /** 눈 시선(vertical, +위/−아래) 중앙값 — 블렌드셰이프를 못 얻은 프레임만 있으면 생략 */
  eyeGazeVertical?: number;
  calibratedAt: number;
}

export type CalibrationProfiles = Record<CameraDeviceKind, CalibrationProfile | null>;
export type CalibrationSample = { yaw: number; pitch: number; eyeGazeVertical?: number | null };

export interface CalibrationTiming {
  promptStartMs: number;
  startMs: number;
  oneMs: number;
  twoMs: number;
  samplingStartMs: number;
  samplingEndMs: number;
  endMs: number;
}

/**
 * calib-start.mp3 실측 타이밍 (ffmpeg silencedetect -40dB, d=0.06):
 *   말소리 1 0.00~1.70 / 말소리 2 1.97~2.47 / 말소리 3 2.61~3.09 /
 *   "시이작!" 3.61~4.36 / "하나!" 5.28~5.88 / "둘!" 6.94~7.69
 * 측정 구간은 "시이작!" 시작부터 "둘!" 끝까지다.
 */
export const CALIBRATION_AUDIO_TIMING: CalibrationTiming = {
  promptStartMs: 0,
  startMs: 3610,
  oneMs: 5280,
  twoMs: 6940,
  samplingStartMs: 3610,
  samplingEndMs: 7690,
  endMs: 7690,
};

/** 오디오 자동재생이 막혔을 때 쓰는 2초 시간 타이머 폴백 */
export const CALIBRATION_FALLBACK_TIMING: CalibrationTiming = {
  promptStartMs: 0,
  startMs: 500,
  oneMs: 1100,
  twoMs: 1700,
  samplingStartMs: 500,
  samplingEndMs: 2500,
  endMs: 2500,
};

export type CalibrationMode = 'audio' | 'fallback';
export type CalibrationCue = 'prompt' | 'start' | 'one' | 'two';

export const CALIBRATION_COPY = {
  prompt: '평소처럼 공부하는 자세로 2초만 있어주세요.',
  start: '시이작!',
  one: '하나!',
  two: '둘!',
  done: '앞으로 이 위치에서 이 자세로 판정하고, 변경이 필요하면 자세 조정 버튼을 눌러주세요.',
  noFace: '얼굴이 보이지 않았어요. 자세 조정을 눌러 다시 맞춰 주세요.',
  unavailable: '카메라를 준비하지 못해 자세 기준을 저장할 수 없어요.',
} as const;

export function calibrationTiming(mode: CalibrationMode): CalibrationTiming {
  return mode === 'audio' ? CALIBRATION_AUDIO_TIMING : CALIBRATION_FALLBACK_TIMING;
}

export function calibrationCueAt(elapsedMs: number, mode: CalibrationMode): CalibrationCue {
  const t = calibrationTiming(mode);
  const ms = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  if (ms < t.startMs) return 'prompt';
  if (ms < t.oneMs) return 'start';
  if (ms < t.twoMs) return 'one';
  return 'two';
}

export function calibrationCueText(cue: CalibrationCue): string {
  return CALIBRATION_COPY[cue];
}

export function isCalibrationSampling(elapsedMs: number, mode: CalibrationMode): boolean {
  const t = calibrationTiming(mode);
  return Number.isFinite(elapsedMs) && elapsedMs >= t.samplingStartMs && elapsedMs < t.samplingEndMs;
}

export function calibrationEndMs(mode: CalibrationMode): number {
  return calibrationTiming(mode).endMs;
}

/** 짝수 개면 가운데 두 값의 평균, 홀수 개면 가운데 값. 유한수가 없으면 null */
export function computeMedian(values: readonly number[]): number | null {
  const sorted = values.filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

/** 유효한 얼굴 프레임 pose 들의 중앙값으로 기기 기준점을 만든다. 유효 프레임이 없으면 null */
export function buildCalibrationProfile(
  samples: readonly CalibrationSample[],
  calibratedAt: number,
): CalibrationProfile | null {
  const poses = samples.filter(
    (s) =>
      s &&
      typeof s.yaw === 'number' &&
      Number.isFinite(s.yaw) &&
      typeof s.pitch === 'number' &&
      Number.isFinite(s.pitch),
  );
  if (poses.length === 0) return null;
  const yaw = computeMedian(poses.map((s) => s.yaw));
  const pitch = computeMedian(poses.map((s) => s.pitch));
  if (yaw === null || pitch === null) return null;
  const gazes = poses
    .map((s) => s.eyeGazeVertical)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const eyeGazeVertical = computeMedian(gazes);
  const profile: CalibrationProfile = {
    yaw: Number(yaw.toFixed(4)),
    pitch: Number(pitch.toFixed(4)),
    calibratedAt: Number.isFinite(calibratedAt) ? calibratedAt : Date.now(),
  };
  if (eyeGazeVertical !== null) profile.eyeGazeVertical = Number(eyeGazeVertical.toFixed(4));
  return profile;
}

// ---------------------------------------------------------------------------
// localStorage 영속 + 구독 (공부 ↔ 스쿼트 실시간 공유)
// ---------------------------------------------------------------------------
const listeners = new Set<() => void>();
let selectedCache: CameraDeviceKind | null | undefined;
let profilesCache: CalibrationProfiles | undefined;

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function notify(): void {
  for (const listener of listeners) listener();
}

function sanitizeProfile(value: unknown): CalibrationProfile | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.yaw !== 'number' || !Number.isFinite(v.yaw)) return null;
  if (typeof v.pitch !== 'number' || !Number.isFinite(v.pitch)) return null;
  if (typeof v.calibratedAt !== 'number' || !Number.isFinite(v.calibratedAt)) return null;
  const profile: CalibrationProfile = { yaw: v.yaw, pitch: v.pitch, calibratedAt: v.calibratedAt };
  if (typeof v.eyeGazeVertical === 'number' && Number.isFinite(v.eyeGazeVertical)) {
    profile.eyeGazeVertical = v.eyeGazeVertical;
  }
  return profile;
}

function sanitizeProfiles(value: unknown): CalibrationProfiles {
  const out: CalibrationProfiles = { phone_tablet: null, webcam: null, laptop: null };
  if (!value || typeof value !== 'object') return out;
  const v = value as Record<string, unknown>;
  for (const kind of CAMERA_DEVICE_KINDS) out[kind] = sanitizeProfile(v[kind]);
  return out;
}

/** 저장된 기기 선택값. 아직 고르지 않았으면 null */
export function getSelectedCameraDevice(): CameraDeviceKind | null {
  if (selectedCache !== undefined) return selectedCache;
  let parsed: CameraDeviceKind | null = null;
  try {
    const raw = storage()?.getItem(CAMERA_DEVICE_STORAGE_KEY);
    if (isCameraDeviceKind(raw)) parsed = raw;
  } catch {
    parsed = null;
  }
  selectedCache = parsed;
  return parsed;
}

export function setSelectedCameraDevice(kind: CameraDeviceKind): void {
  if (!isCameraDeviceKind(kind)) return;
  selectedCache = kind;
  try {
    storage()?.setItem(CAMERA_DEVICE_STORAGE_KEY, kind);
  } catch {
    // 저장 실패해도 이번 세션 선택은 유지한다
  }
  notify();
}

/** 공부·스쿼트 공용 기기 선택 훅 — 아직 안 골랐으면 null */
export function useCameraDevice(): CameraDeviceKind | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSelectedCameraDevice,
    () => null,
  );
}

export function getCalibrationProfiles(): CalibrationProfiles {
  if (profilesCache !== undefined) return profilesCache;
  let profiles: CalibrationProfiles = { phone_tablet: null, webcam: null, laptop: null };
  try {
    const raw = storage()?.getItem(CAMERA_CALIBRATION_STORAGE_KEY);
    if (raw) profiles = sanitizeProfiles(JSON.parse(raw));
  } catch {
    profiles = { phone_tablet: null, webcam: null, laptop: null };
  }
  profilesCache = profiles;
  return profiles;
}

export function getCalibrationProfile(kind: CameraDeviceKind): CalibrationProfile | null {
  return getCalibrationProfiles()[kind] ?? null;
}

export function setCalibrationProfile(kind: CameraDeviceKind, profile: CalibrationProfile | null): void {
  if (!isCameraDeviceKind(kind)) return;
  const next: CalibrationProfiles = { ...getCalibrationProfiles(), [kind]: sanitizeProfile(profile) };
  profilesCache = next;
  try {
    storage()?.setItem(CAMERA_CALIBRATION_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // 저장 실패해도 메모리 값은 이번 세션에 유지한다
  }
  notify();
}

export function useCalibrationProfiles(): CalibrationProfiles {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getCalibrationProfiles,
    () => ({ phone_tablet: null, webcam: null, laptop: null }),
  );
}

/** 테스트용 — 모듈 캐시만 비운다 (localStorage 는 호출한 쪽에서 정리) */
export function resetCameraDeviceCacheForTests(): void {
  selectedCache = undefined;
  profilesCache = undefined;
  notify();
}

/** 번들 내장 오디오 경로 (Vite BASE_URL 기준 — GitHub Pages 하위 경로 포함) */
export function calibrationAudioUrl(file: 'calib-start.mp3' | 'calib-done.mp3'): string {
  const env = (import.meta as { env?: { BASE_URL?: string } }).env;
  const base = env?.BASE_URL ?? '/';
  return `${base}${base.endsWith('/') ? '' : '/'}audio/${file}`;
}
