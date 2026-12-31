import { useEffect, useState, type ReactNode } from 'react';
import { EXERCISE_COPY } from '../lib/exercise';
import { SQUAT_POSE_COPY } from '../lib/squatPose';
import { useSquatPoseCamera } from '../lib/useSquatPoseCamera';

/**
 * 스쿼트 자세 판독기 패널 — 자녀 `미션용`(/child/mission)과 부모 `미션용`(/parent/mission)이
 * 같은 컴포넌트를 쓴다 (v2.0.5).
 *
 * · 카메라 OFF: 가운데 큼직한 `운동 시작` 메인 버튼 하나 + 한 줄 구도 안내(`폰을 세워두고 전신이 보이게 서세요`)
 * · 카메라 ON: 실시간 미러 영상 + 가벼운 상태 배지(서 있음 / 앉음! 올라오세요 / 전신이 보이게 /
 *   무릎 {angle}° / +1) + `카메라 끄기`. 온디바이스 PoseLandmarker가 다운→스탠딩 전환을 세어 +1 한다.
 * · 수동 기록은 접힌 `수동 기록` 안에만 둔다(+1개 / +10개 / 되돌리기 / 초기화).
 * · 이 패널은 사진·영상·랜드마크를 저장하거나 외부로 보내지 않는다.
 * · v2.0.6: 카메라 버튼을 화면 가운데 큼직한 단일 메인 CTA(`운동 시작`)로 승격, 상태·수동 기록은 그 아래에 정돈.
 * · v2.0.11: `{reps} / {capReps}개` 진행 표시를 카메라를 켠 운동 실행 화면 안에 넣는다.
 * · v2.0.13: <video> 를 object-cover 로 채우고, 그 위 <canvas> 에 졸라맨(얼굴 원 + 관절 뼈대)
 *   오버레이를 실시간으로 그린다. 좌표 보정은 drawSquatSkeleton(squatSkeleton.ts)이 맞춘다.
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
  /** 기록 버튼 아래 줄 (예: '오늘 30개 기록됨') */
  recordedLabel: ReactNode;
  addOneLabel?: string;
  addTenLabel: string;
  minusLabel?: string;
  resetLabel: string;
  addOneDisabled?: boolean;
  addTenDisabled?: boolean;
  minusDisabled?: boolean;
  resetDisabled?: boolean;
  onAddOne: () => void;
  onAddTen: () => void;
  onMinusTen?: () => void;
  onReset: () => void;
}

export function SquatPosturePanel({
  prefix,
  reps,
  capReps,
  activeProgressNote,
  headerSummary,
  recordedLabel,
  addOneLabel = '+1개 기록',
  addTenLabel,
  minusLabel,
  resetLabel,
  addOneDisabled = false,
  addTenDisabled = false,
  minusDisabled = false,
  resetDisabled = false,
  onAddOne,
  onAddTen,
  onMinusTen,
  onReset,
}: SquatPosturePanelProps) {
  const t = (name: string) => `${prefix}-${name}`;
  // 카메라가 다운→스탠딩을 셀 때마다 부모의 오늘 횟수에 +1
  const camera = useSquatPoseCamera(onAddOne);
  const [showCount, setShowCount] = useState(false);

  useEffect(() => {
    if (camera.countTick === 0) return;
    setShowCount(true);
    const timer = setTimeout(() => setShowCount(false), 1200);
    return () => clearTimeout(timer);
  }, [camera.countTick]);

  const badgeTone =
    camera.cue === SQUAT_POSE_COPY.down
      ? 'bg-warn text-white dark:text-[#0D1110]'
      : camera.cue === SQUAT_POSE_COPY.standing
        ? 'bg-mint text-white dark:text-[#0D1110]'
        : 'bg-slate-900/70 text-white';

  return (
    <section
      className="card card-pad"
      data-testid={t('posture-panel')}
      aria-label="스쿼트 자세 판독기"
    >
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

      {camera.status === 'on' ? (
        <div className="mt-3">
          <div
            className="relative h-[320px] w-full overflow-hidden rounded-2xl bg-slate-950"
            data-testid={t('camera-stage')}
          >
            <video
              ref={camera.videoRef}
              data-testid={t('camera-video')}
              className="h-full w-full scale-x-[-1] object-cover"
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
            <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-center gap-1.5">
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
            </div>
            {showCount && (
              <span
                data-testid={t('pose-count')}
                className="num absolute right-3 top-3 rounded-full bg-mint px-3 py-1.5 text-[15px] font-extrabold leading-none text-white shadow-mint dark:text-[#0D1110]"
              >
                {SQUAT_POSE_COPY.count}
              </span>
            )}
            {/* v2.0.11: {reps} / {capReps}개 진행 표시 — 운동 실행 화면 안에만 보인다 */}
            <div className="pointer-events-none absolute inset-x-3 bottom-3 flex justify-center">
              <span
                data-testid={t('active-progress')}
                className="num inline-flex items-center gap-1.5 rounded-full bg-slate-900/75 px-4 py-2 text-[16px] font-extrabold leading-none text-white shadow"
              >
                {reps} / {capReps}개
                {activeProgressNote && (
                  <span className="text-[13px] font-bold text-white/80">· {activeProgressNote}</span>
                )}
              </span>
            </div>
          </div>

          {camera.error && (
            <p
              className="mt-2 rounded-2xl bg-warn-soft px-4 py-2.5 text-[13px] font-semibold text-warn-dark"
              data-testid={t('camera-error')}
            >
              {camera.error}
            </p>
          )}

          <button
            type="button"
            onClick={camera.stop}
            data-testid={t('camera-stop')}
            className="mt-3 min-h-[52px] w-full rounded-2xl border border-line bg-white px-4 text-[15px] font-bold text-subink transition hover:bg-slate-50 active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
          >
            {EXERCISE_COPY.cameraStop}
          </button>
        </div>
      ) : (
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
      )}

      {/* 접힌 수동 기록 — 카메라가 없거나 테스트할 때 */}
      <details className="mt-3 rounded-2xl border border-line bg-slate-50/60" data-testid={t('manual-details')}>
        <summary
          className="flex min-h-[44px] cursor-pointer list-none items-center justify-between px-4 text-[13px] font-semibold text-subink focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
          data-testid={t('manual-toggle')}
        >
          <span>{EXERCISE_COPY.manualToggle}</span>
          <span aria-hidden="true" className="text-[12px] text-muted">
            ▾
          </span>
        </summary>

        <div className="px-3 pb-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onAddOne}
              disabled={addOneDisabled}
              data-testid={t('plus-1')}
              className={`min-h-[48px] rounded-xl border border-line bg-white px-2 text-center transition hover:bg-slate-50 active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50 ${
                addOneDisabled ? 'opacity-45' : ''
              }`}
            >
              <span className="num text-[15px] font-extrabold text-ink">{addOneLabel}</span>
            </button>
            <button
              type="button"
              onClick={onAddTen}
              disabled={addTenDisabled}
              data-testid={t('plus-10')}
              className={`min-h-[48px] rounded-xl px-2 text-center transition active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50 ${
                addTenDisabled ? 'bg-slate-100 text-muted' : 'cta-emerald shadow-mint'
              }`}
            >
              <span className="num text-[15px] font-extrabold">{addTenLabel}</span>
            </button>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-muted" data-testid={t('recorded')}>
              {recordedLabel}
            </span>
            <div className="flex items-center gap-1">
              {onMinusTen && minusLabel && (
                <button
                  type="button"
                  onClick={onMinusTen}
                  disabled={minusDisabled}
                  data-testid={t('minus')}
                  className={`min-h-[40px] rounded-xl border border-line bg-white px-3 text-[12px] font-bold text-subink transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50 ${
                    minusDisabled ? 'opacity-45' : ''
                  }`}
                >
                  <span className="num">{minusLabel}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onReset}
                disabled={resetDisabled}
                data-testid={t('reset')}
                className={`min-h-[40px] rounded-xl px-3 text-[12px] font-semibold text-muted underline decoration-slate-300 underline-offset-4 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50 ${
                  resetDisabled ? 'opacity-45' : ''
                }`}
              >
                {resetLabel}
              </button>
            </div>
          </div>
        </div>
      </details>

      <span className="sr-only" data-testid={t('posture-reps')}>
        {reps}
      </span>
    </section>
  );
}
