import { useEffect, useState } from 'react';
import { EXERCISE_COPY } from '../lib/exercise';
import { SQUAT_POSE_COPY } from '../lib/squatPose';
import { useSquatPoseCamera } from '../lib/useSquatPoseCamera';
import { getFocusFrameTheme, resolveSquatFrameState } from '../lib/focusFrame';
import {
  cameraDeviceLabel,
  setSelectedCameraDevice,
  useCameraDevice,
  type CameraDeviceKind,
} from '../lib/cameraDevice';
import { CameraDevicePicker } from './CameraDevicePicker';

/**
 * 스쿼트 자세 판독기 패널 — 자녀 `미션용`(/child/mission)과 부모 `미션용`(/parent/mission)이
 * 같은 컴포넌트를 쓴다 (v2.0.5).
 *
 * · 카메라 OFF: 가운데 큼직한 `운동 시작` 메인 버튼 하나 + 한 줄 구도 안내
 *   (`폰을 세워두고 무릎까지 보이게 서세요`)
 * · 카메라 ON: v2.0.20 — 공부 화면(StudySessionView)처럼 뷰포트 전체를 쓰는 몰입형 전체화면.
 *   카메라 프리뷰(object-cover) + 졸라맨 스켈레톤 캔버스가 화면을 꽉 채우고,
 *   상단(상태 배지 · 무릎 각도/깊이 · +1)과 하단(`{reps} / {capReps}개` · `카메라 끄기`)은
 *   안전영역(env(safe-area-inset-top/bottom))을 지켜 플로팅 오버레이로 올린다.
 *   화면 주변 전체 + 두꺼운 외곽 테두리는 인식 상태(초록) / 미인식·잘림(노랑) 색으로 감싼다.
 * · 온디바이스 PoseLandmarker가 다운→스탠딩 전환을 세어 +1 한다. 사진·영상·랜드마크는 저장·전송하지 않는다.
 * · v2.0.6: 카메라 버튼을 화면 가운데 큼직한 단일 메인 CTA(`운동 시작`)로 승격.
 * · v2.0.11: `{reps} / {capReps}개` 진행 표시를 카메라를 켠 운동 실행 화면 안에 넣는다.
 * · v2.0.13: <video> 를 object-cover 로 채우고, 그 위 <canvas> 에 졸라맨(얼굴 원 + 관절 뼈대)
 *   오버레이를 실시간으로 그린다. 좌표 보정은 drawSquatSkeleton(squatSkeleton.ts)이 맞춘다.
 * · v2.0.15: 접힌 `수동 기록` 토글과 +1개/+10개 수동 추가 버튼을 전면 제거했다.
 *   스쿼트 횟수는 카메라(PoseLandmarker) 자동 인식으로만 올라간다.
 * · v2.0.20: 스쿼트 실행 화면을 전체화면 몰입형으로 바꾸고, 발목이 안 보여도 무릎까지 보이면
 *   인식하도록 완화했다(squatPose.ts).
 */
export interface SquatPosturePanelProps {
  /** data-testid 접두어: 자녀 'squat' · 부모 'parent-squat' */
  prefix: 'squat' | 'parent-squat';
  /** 오늘 누적 횟수 */
  reps: number;
  /** 하루 상한 개수 — 실행 중 화면 안의 '{reps} / {capReps}개' 표시에 쓴다 */
  capReps: number;
  /** 실행 중 진행 표시 뒤에 붙이는 짧은 문구 (부모: '0 / 100P') */
  activeProgressNote?: string;
  /** 제목 오른쪽 요약 (예: '30개 · 3세트 인정' / '30개 · 30P') */
  headerSummary: string;
  /** 카메라가 스쿼트 1회를 셀 때마다 호출 — 자동 인식으로만 횟수가 올라간다 */
  onCount: () => void;
}

export function SquatPosturePanel({
  prefix,
  reps,
  capReps,
  activeProgressNote,
  headerSummary,
  onCount,
}: SquatPosturePanelProps) {
  const t = (name: string) => `${prefix}-${name}`;
  // 카메라가 다운→스탠딩을 셀 때마다 오늘 횟수에 +1
  const camera = useSquatPoseCamera(onCount);
  // v2.0.24 — 공부 화면과 공유하는 판정 기기. 배지를 탭해 바로 바꿀 수 있다
  const cameraDevice = useCameraDevice();
  const deviceKind: CameraDeviceKind = cameraDevice ?? 'phone_tablet';
  const [devicePickerOpen, setDevicePickerOpen] = useState(false);
  const [showCount, setShowCount] = useState(false);

  useEffect(() => {
    if (camera.countTick === 0) return;
    setShowCount(true);
    const timer = setTimeout(() => setShowCount(false), 1200);
    return () => clearTimeout(timer);
  }, [camera.countTick]);

  const active = camera.status === 'on';
  // v2.0.20 — 전체화면 테두리 상태색: 자세가 보이면(서 있음/앉음/판독 중) 초록, 안 보이거나 준비 전이면 노랑
  const frameState = resolveSquatFrameState(camera.poseStatus);
  const frame = getFocusFrameTheme(frameState);

  const badgeTone =
    camera.cue === SQUAT_POSE_COPY.down
      ? 'bg-warn text-on-bright'
      : camera.cue === SQUAT_POSE_COPY.standing
        ? 'bg-mint text-on-bright'
        : 'bg-slate-900/70 text-white';

  return (
    <section
      className="card card-pad"
      data-testid={t('posture-panel')}
      aria-label="스쿼트 자세 판독기"
    >
      {active && (
        <div
          className="fixed inset-0 z-50 flex flex-col overflow-hidden p-3 transition-colors duration-300 sm:p-6"
          style={{ backgroundColor: frame.bg }}
          data-testid={t('fullscreen')}
          data-squat-frame={frame.state}
          data-squat-frame-color={frame.bg}
          role="dialog"
          aria-modal="true"
          aria-label="스쿼트 운동 중"
        >
          <div
            className="relative mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col overflow-hidden rounded-[24px] border-[3px] bg-slate-950 transition-[border-color,box-shadow] duration-300"
            style={{
              borderColor: frame.border,
              boxShadow: `0 0 0 3px ${frame.border}, 0 0 32px 6px ${frame.glow}`,
            }}
            data-testid={t('camera-stage')}
          >
            <video
              ref={camera.videoRef}
              data-testid={t('camera-video')}
              className="absolute inset-0 h-full w-full scale-x-[-1] object-cover"
              playsInline
              muted
              autoPlay
            />
            <canvas
              ref={camera.canvasRef}
              aria-hidden="true"
              data-testid={t('skeleton-canvas')}
              className="pointer-events-none absolute inset-0 h-full w-full"
            />

            {/* 상단 플로팅 오버레이 — 상태 배지 · 무릎 각도/깊이 · +1 */}
            <div
              className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3"
              style={{
                paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
                paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
                paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
              }}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                {camera.cue && (
                  <span
                    data-testid={t('pose-status')}
                    className={`rounded-full px-3 py-1.5 text-[13px] font-bold leading-none shadow ${badgeTone}`}
                  >
                    {camera.cue}
                  </span>
                )}
                {camera.angleLabel && (
                  <span
                    data-testid={t('pose-angle')}
                    className="num rounded-full bg-slate-900/70 px-3 py-1.5 text-[13px] font-bold leading-none text-white"
                  >
                    {camera.angleLabel}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setDevicePickerOpen(true)}
                  data-testid={t('device-badge')}
                  aria-label={`판정 기기 변경 (지금 ${cameraDeviceLabel(deviceKind)})`}
                  className="pointer-events-auto inline-flex min-h-[34px] items-center rounded-full bg-slate-900/70 px-3 text-[12px] font-bold leading-none text-white shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                >
                  기기 · {cameraDeviceLabel(deviceKind)}
                </button>
              </div>
              {showCount && (
                <span
                  data-testid={t('pose-count')}
                  className="num rounded-full bg-mint px-3 py-1.5 text-[15px] font-extrabold leading-none text-on-bright shadow-mint"
                >
                  {SQUAT_POSE_COPY.count}
                </span>
              )}
            </div>

            {/* 하단 플로팅 오버레이 — {reps} / {capReps}개 진행 배지 · 카메라 끄기 */}
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 p-3"
              style={{
                paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
                paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
                paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
              }}
            >
              <span
                data-testid={t('active-progress')}
                className="num pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-slate-900/80 px-4 py-2 text-[18px] font-extrabold leading-none text-white shadow"
              >
                {reps} / {capReps}개
                {activeProgressNote && (
                  <span className="text-[13px] font-bold text-white/80">· {activeProgressNote}</span>
                )}
              </span>
              <button
                type="button"
                onClick={camera.stop}
                data-testid={t('camera-stop')}
                className="pointer-events-auto min-h-[52px] w-full max-w-[280px] rounded-2xl border border-white/25 bg-[#0D1110]/70 px-5 text-[16px] font-bold text-white shadow-lg backdrop-blur-sm transition hover:bg-[#0D1110]/85 active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              >
                {EXERCISE_COPY.cameraStop}
              </button>
              {camera.error && (
                <p
                  className="pointer-events-auto rounded-2xl bg-warn-soft px-4 py-2.5 text-[13px] font-semibold text-warn-dark"
                  data-testid={t('camera-error')}
                >
                  {camera.error}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {!active && (
        <>
          <div className="flex items-center justify-between gap-2">
            <h2 className="section-title">스쿼트 횟수</h2>
            <span className="num text-[13px] font-semibold text-muted" data-testid={t('posture-summary')}>
              {headerSummary}
            </span>
          </div>

          {/* 한 줄 구도 안내 */}
          <p
            className="mt-3 flex items-center gap-2.5 text-[15px] font-bold leading-snug text-ink"
            data-testid={t('posture-cue')}
          >
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-mint-soft text-[15px] font-bold text-mint-dark"
            >
              ↑
            </span>
            {EXERCISE_COPY.setupCue}
          </p>

          {/* v2.0.24 — 현재 판정 기기 배지 · 탭하면 공부와 공유하는 기기를 바꾼다 */}
          <div className="mt-2 flex items-center">
            <button
              type="button"
              onClick={() => setDevicePickerOpen(true)}
              data-testid={t('device-badge')}
              aria-label={`판정 기기 변경 (지금 ${cameraDeviceLabel(deviceKind)})`}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-line bg-white px-3 text-[12px] font-bold leading-none text-mint-dark transition hover:bg-mint-soft active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
            >
              판정 · {cameraDeviceLabel(deviceKind)}
              <span aria-hidden="true" className="text-[11px]">▾</span>
            </button>
          </div>

          <div className="mt-4">
            {/* 가운데 큼직한 단일 메인 CTA — 누르면 카메라가 켜지고 스쿼트 횟수를 센다 */}
            <button
              type="button"
              onClick={camera.start}
              disabled={camera.status === 'starting'}
              data-testid={t('camera-start')}
              className={`flex min-h-[72px] w-full items-center justify-center gap-3 rounded-[22px] px-5 text-[20px] font-extrabold tracking-[-0.01em] transition active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50 ${
                camera.status === 'starting' ? 'bg-slate-100 text-muted' : 'cta-emerald shadow-mint'
              }`}
            >
              {camera.status !== 'starting' && (
                <span
                  aria-hidden="true"
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 pl-0.5 text-[15px] leading-none"
                >
                  ▶
                </span>
              )}
              {EXERCISE_COPY.cameraStart}
            </button>
            {camera.error && (
              <p
                className="mt-2 rounded-2xl bg-warn-soft px-4 py-2.5 text-[13px] font-semibold text-warn-dark"
                data-testid={t('camera-error')}
              >
                {camera.error}
              </p>
            )}
          </div>
        </>
      )}

      <CameraDevicePicker
        open={devicePickerOpen}
        current={cameraDevice}
        onSelect={(kind) => {
          // 선택값은 공부 화면과 같은 스토어에 저장되고 useSquatPoseCamera 가 다음 프레임부터 적용한다
          setSelectedCameraDevice(kind);
          setDevicePickerOpen(false);
        }}
        onClose={() => setDevicePickerOpen(false)}
      />

      <span className="sr-only" data-testid={t('posture-reps')}>
        {reps}
      </span>
    </section>
  );
}
