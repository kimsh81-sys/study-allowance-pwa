import { useCallback, useEffect, useRef, useState } from 'react';
import {
  autoFinishExpiredSession,
  cancelTimer,
  clearSessionBackgrounded,
  finishSessionNow,
  getAppState,
  getFocusElapsedMs,
  getRemainingSec,
  markSessionBackgrounded,
  pauseTimer,
  resumeTimer,
  skipBreak,
  tickTimer,
  useAppState,
} from '../data/mockStore';
import { GongbuyongMascot } from './GongbuyongMascot';
import { SquatNudge } from './SquatNudge';
import { StudyFocusCamera } from './StudyFocusCamera';
import { StudyGuideSheet } from './StudyGuideSheet';
import { STUDY_GUIDE_COPY } from '../lib/studyGuide';
import { calcCapUsage, calcSessionAmount, getTimerPreset } from '../lib/points';
import { capPercent, isCapUnlimited } from '../lib/allowancePresets';
import { formatDuration, formatHmsClock, formatWon } from '../lib/format';
import { getTodaySummary, type SubjectKey } from '../lib/insights';
import { evaluateFocusVerification, makeFocusAggregation, type FocusAggregation } from '../lib/focusPose';
import {
  evaluateStudyGate,
  isGateFailure,
  resolveSessionBadge,
  shouldAccumulateStudy,
  shouldShowSquatNudge,
  type ManualOverride,
  type StudyGateResult,
} from '../lib/studyFocus';
import { isLeaveExpired, remainingLeaveMs } from '../lib/leaveGuard';
import { notifyStudyAutoFinished, notifyStudyLeft } from '../lib/leaveNotify';
import { getFocusFrameTheme, resolveFocusFrameState } from '../lib/focusFrame';

const DARK_OUTLINE_BTN =
  'flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[18px] border border-[#2A3A34] bg-transparent px-4 text-[16px] font-bold text-[#E7EEEB] transition hover:bg-[#16211D] active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]';
const DARK_PRIMARY_BTN =
  'flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[18px] bg-[#0E7C5F] px-4 text-[16px] font-bold text-white shadow-[0_12px_28px_rgba(11,107,80,0.35)] transition hover:bg-[#0B6B50] active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]';

const CHIP_TONE: Record<string, string> = {
  focus: 'border-[#1F4A3B] bg-[#10241D] text-[#34D399]',
  warn: 'border-[#5A4420] bg-[#241B0E] text-[#E8B45C]',
  idle: 'border-[#24332D] bg-[#131B18] text-[#93A69D]',
  break: 'border-[#1E3A5A] bg-[#101B2A] text-[#60A5FA]',
};
const DOT_TONE: Record<string, string> = {
  focus: 'bg-[#34D399]',
  warn: 'bg-[#E8B45C]',
  idle: 'bg-[#5C8A79]',
  break: 'bg-[#60A5FA]',
};

function PauseGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <rect x="3" y="2.2" width="3.4" height="11.6" rx="1" />
      <rect x="9.6" y="2.2" width="3.4" height="11.6" rx="1" />
    </svg>
  );
}

function PlayGlyph() {
  return (
    <svg width="14" height="16" viewBox="0 0 14 16" fill="currentColor" aria-hidden="true">
      <path d="M2.4 1.8a1 1 0 0 1 1.5-.86l9.2 5.7a1 1 0 0 1 0 1.72l-9.2 5.7a1 1 0 0 1-1.5-.86z" />
    </svg>
  );
}

/**
 * 공부 세션(옵시디언 다크 몰입 타이머) — 공부 시작 후 타이머가 있는 동안만 마운트된다.
 * · StudyFocusCamera 가 자동으로 카메라를 켜고(전면 셀프캠 기본) 집중 게이트를 올려 준다
 * · 게이트가 '집중'이면 타이머 진행, 자리 비움·비집중·딴짓 물체면 즉시 자동 일시정지, 돌아오면 자동 재개
 * · 카메라/모델 실패 환경에서는 실패 배너 + 수동 `타이머 계속/일시정지` 폴백을 쓴다
 * · 쉬는 시간·직접 '잠깐 쉬기'·세션 종료 직후에는 스쿼트(미션용) 유도를 띄운다
 */
export function StudySessionView({ subject }: { subject: SubjectKey }) {
  const state = useAppState();
  const timer = state.timer;
  const rules = state.rules;
  const [now, setNow] = useState(() => Date.now());
  const [gate, setGate] = useState<StudyGateResult>(() =>
    evaluateStudyGate({
      cameraOn: false,
      cameraError: null,
      aiState: 'loading',
      faceState: null,
      verdictStatus: null,
      distractionActive: false,
    }),
  );
  const [manualOverride, setManualOverride] = useState<ManualOverride>('auto');
  const [guideOpen, setGuideOpen] = useState(false);
  const [pageHidden, setPageHidden] = useState(
    () => typeof document !== 'undefined' && document.visibilityState === 'hidden',
  );
  // v2.0.19 — 10분 미만 이탈에서 돌아왔을 때: 카메라 자동 재개 없이 사용자가 '계속하기'를 누를 때까지 대기
  const [awaitingReturn, setAwaitingReturn] = useState(false);
  const metricsRef = useRef<FocusAggregation>(makeFocusAggregation());
  // v2.0.24 — 카메라 메모리 저수지(3칸)에 남은 저화질 스냅샷을 종료 시 세션에 붙인다
  const snapshotsRef = useRef<string[]>([]);
  const leaveTimerRef = useRef<number | null>(null);

  const clearLeaveTimer = useCallback(() => {
    if (leaveTimerRef.current != null) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
  }, []);

  // v2.0.19 — 탭이 살아 있는 채 10분이 도래하면 그 즉시 이탈 직전까지의 공부 시간만 반영하고 자동 종료한다
  const runAutoFinish = useCallback(
    (at: number) => {
      clearLeaveTimer();
      let result: ReturnType<typeof autoFinishExpiredSession> = null;
      try {
        result = autoFinishExpiredSession(at, { focusMetrics: metricsRef.current });
      } catch {
        result = null;
      }
      if (result) {
        // 가능하면 완료 알림(`공부 시간이 반영되었어요!`)까지 시도 — 권한/환경 실패는 조용히 무시
        void notifyStudyAutoFinished();
        setAwaitingReturn(false);
      }
      return result;
    },
    [clearLeaveTimer],
  );
  const runAutoFinishRef = useRef(runAutoFinish);
  runAutoFinishRef.current = runAutoFinish;

  useEffect(() => () => clearLeaveTimer(), [clearLeaveTimer]);

  useEffect(() => {
    const id = window.setInterval(() => {
      const t = Date.now();
      tickTimer(t);
      setNow(t);
    }, 500);
    return () => window.clearInterval(id);
  }, []);

  // v2.0.16 — 탭/앱이 hidden 으로 넘어가거나 페이지를 떠날 때 즉시 일시정지한다.
  // (닫혀 있던·백그라운드 시간이 집중 시간으로 합산되지 않게. 다시 보일 때는 카메라가 3표본 재확정해야 재개된다)
  // v2.0.19 — 이탈 시각(backgrounded_at)과 그때까지의 누적 공부 시간(elapsed_ms_at_leave)을 저장하고,
  //           `공부중이에요~!!` OS 알림을 띄우며, 10분이 지나면 이탈 직전 시간만 반영하고 자동 종료한다.
  useEffect(() => {
    const pauseOnLeave = () => {
      const cur = getAppState().timer;
      if (!cur) return;
      const alreadyMarked = cur.backgrounded_at != null;
      if (cur.running && cur.phase === 'focus') pauseTimer(Date.now());
      const t = Date.now();
      const marked = markSessionBackgrounded(t);
      if (!marked || alreadyMarked) return;
      // 창을 닫거나 백그라운드로 가면 알림창에 `공부중이에요~!!` (권한 granted 일 때만, 거부·미지원은 조용히)
      void notifyStudyLeft();
      clearLeaveTimer();
      const remain = remainingLeaveMs(marked.backgroundedAt, t);
      leaveTimerRef.current = window.setTimeout(() => {
        leaveTimerRef.current = null;
        runAutoFinishRef.current(Date.now());
      }, remain + 50);
    };
    const onVisibility = () => {
      const hidden = document.visibilityState === 'hidden';
      setPageHidden(hidden);
      if (hidden) {
        pauseOnLeave();
      } else {
        const t = Date.now();
        const cur = getAppState().timer;
        if (cur && cur.backgrounded_at != null && isLeaveExpired(cur.backgrounded_at, t)) {
          // 백그라운드 타이머가 늦게 돌았더라도 돌아온 시점에 10분이 지났으면 즉시 반영·종료
          runAutoFinishRef.current(t);
        } else if (cur) {
          // 10분 미만 — 이탈 표시만 지우고 일시정지 상태로 둔다(카메라 자동 재개 없이 '계속하기' 탭 대기)
          clearLeaveTimer();
          clearSessionBackgrounded(t);
          setAwaitingReturn(true);
        }
        setNow(t);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', pauseOnLeave);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', pauseOnLeave);
      clearLeaveTimer();
    };
  }, [clearLeaveTimer]);

  const handleGateChange = useCallback((next: StudyGateResult) => {
    setGate((prev) =>
      prev.status === next.status &&
      prev.label === next.label &&
      prev.studying === next.studying &&
      prev.canAutoJudge === next.canAutoJudge
        ? prev
        : next,
    );
  }, []);

  // 집중 게이트 → 타이머 자동 일시정지/재개 (집중 phase 일 때만, 탭이 보일 때만)
  // v2.0.19 — 이탈에서 막 돌아온 직후에는 사용자가 '계속하기'를 누르기 전까지 자동 재개하지 않는다
  useEffect(() => {
    if (!timer || timer.phase !== 'focus' || pageHidden || awaitingReturn) return;
    const desired = shouldAccumulateStudy(gate, manualOverride);
    const t = Date.now();
    if (desired && !timer.running) {
      resumeTimer(t);
      setNow(t);
    } else if (!desired && timer.running) {
      pauseTimer(t);
      setNow(t);
    }
  }, [gate, manualOverride, timer, pageHidden, awaitingReturn]);

  if (!timer) return null;

  const isBreak = timer.phase === 'break';
  const focusElapsedSec = Math.floor(getFocusElapsedMs(timer, now) / 1000);
  const displaySec = isBreak ? getRemainingSec(timer, now) ?? 0 : focusElapsedSec;
  const sessionEarned = calcSessionAmount(focusElapsedSec, rules.rate_per_hour);
  const today = getTodaySummary(state.sessions, state.ledger, new Date(now));
  const todayTotalSec = today.seconds + focusElapsedSec;
  const usage = calcCapUsage(state.sessions, new Date(now));
  const weekPct = capPercent(usage.weekUsed, rules.weekly_cap);

  const badge = resolveSessionBadge({ phase: timer.phase, gate, manualOverride });
  const gateFailure = isGateFailure(gate);
  const manualPaused = manualOverride === 'pause';
  const manualRunning = manualOverride === 'run';
  const autoPaused = !isBreak && manualOverride === 'auto' && gate.canAutoJudge && !gate.studying;
  // v2.0.8 눈 감음(졸음) 자동 일시정지에서는 상태 배지와 함께 '졸릴 때 스쿼트 한 번!' 유도를 보여 준다
  const eyesClosedPaused = !isBreak && manualOverride === 'auto' && gate.status === 'eyes-closed';
  const showSquatNudge = shouldShowSquatNudge({
    phase: timer.phase,
    manualPaused,
    autoPaused,
    eyesClosed: eyesClosedPaused,
  });

  const detailLine = (() => {
    if (isBreak) return '쉬는 시간이에요';
    if (manualPaused) return '잠깐 쉬는 중이에요';
    if (manualRunning) return '수동으로 집중 시간이 흐르고 있어요';
    switch (gate.status) {
      case 'focused':
        return '집중 시간이 흐르고 있어요';
      case 'away':
        return '얼굴이 안 보여요 · 자리로 돌아오면 자동으로 다시 흘러요';
      case 'not-focused':
        return '공부 자세로 돌아오면 자동으로 다시 흘러요';
      case 'phone':
        return '폰을 내려놓고 책을 보면 다시 흘러요';
      case 'eyes-closed':
        return '눈을 뜨고 책을 보면 다시 흘러요';
      case 'lying':
        return '똑바로 앉으면 다시 흘러요';
      case 'phone-tilt':
        return '폰을 세워 두면 다시 흘러요';
      case 'phone-motion':
        return '폰을 내려놓으면 다시 흘러요';
      case 'distracted':
        return '딴짓 물체를 치우면 자동으로 다시 흘러요';
      case 'camera-error':
      case 'ai-error':
        return '카메라 없이 수동으로 타이머를 제어해요';
      default:
        return '카메라로 집중을 확인하고 있어요';
    }
  })();

  const handleManualPause = () => {
    setManualOverride('pause');
    pauseTimer(Date.now());
    setNow(Date.now());
  };

  /** 일시정지 상태에서 다시 시작 — 카메라/모델이 실패한 환경이면 수동 진행(run)으로 전환 */
  const handlePrimaryResume = () => {
    setManualOverride(gateFailure ? 'run' : 'auto');
    setNow(Date.now());
  };

  /** v2.0.19 — 10분 미만 이탈에서 돌아온 뒤 사용자가 직접 '계속하기'를 눌렀을 때 */
  const handleReturnResume = () => {
    setAwaitingReturn(false);
    setManualOverride(gateFailure ? 'run' : 'auto');
    setNow(Date.now());
  };

  const handleFinish = () => {
    clearLeaveTimer();
    const finishNow = Date.now();
    try {
      const focusDurationMs = getFocusElapsedMs(timer, finishNow);
      const m = metricsRef.current;
      const agg = makeFocusAggregation({
        totalSamples: m.totalSamples,
        focusSamples: m.focusSamples,
        noFaceSamples: m.noFaceSamples,
        warningSamples: m.warningSamples,
        awayCount: m.awayCount,
        sampledMs: m.sampledMs,
        focusDurationMs,
      });
      const verification = evaluateFocusVerification(agg);
      finishSessionNow(
        { screenVerified: verification.verified, focusMetrics: agg, snapshotDataUrls: snapshotsRef.current },
        finishNow,
      );
    } catch {
      // 이미 종료된 세션
    }
    setNow(finishNow);
  };

  const handleCancel = () => {
    if (window.confirm('타이머를 취소할까요?')) {
      clearLeaveTimer();
      cancelTimer();
    }
  };

  const showResumeButton = manualPaused || gateFailure;

  // v2.0.20 — 화면 주변 전체 상태색: 집중 중(타이머가 실제로 흐르는 중) = 에메랄드 초록, 그 밖에는 노란색
  const frameState = resolveFocusFrameState({ phase: timer.phase, running: timer.running });
  const frame = getFocusFrameTheme(frameState);

  return (
    <section
      className="fixed inset-0 z-40 overflow-y-auto p-4 transition-colors duration-300 sm:p-8"
      style={{ backgroundColor: frame.bg }}
      aria-label="집중 타이머"
      data-testid="focus-immersive"
      data-focus-frame={frame.state}
      data-focus-frame-color={frame.bg}
    >
      <div
        className="relative mx-auto flex min-h-[calc(100dvh-2rem)] w-full max-w-md flex-col rounded-[26px] border-[3px] bg-[#0D1110] px-4 pb-6 pt-5 text-[#F2F5F3] transition-[background-color,border-color,box-shadow] duration-300 sm:min-h-[calc(100dvh-4rem)] sm:px-5"
        style={{
          borderColor: frame.border,
          boxShadow: `0 0 0 3px ${frame.border}, 0 0 32px 6px ${frame.glow}`,
        }}
        data-testid="focus-frame-card"
      >
        {/* 상단: 과목 + 상태 배지 */}
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0 pt-0.5">
            <p className="flex items-center gap-2 text-[19px] font-extrabold tracking-[-0.02em] text-[#F2F5F3]">
              <span
                className="inline-flex h-6 items-center rounded-full border border-[#1F4A3B] bg-[#10241D] px-2.5 text-[12px] font-bold leading-none text-[#34D399]"
                data-testid="session-subject"
              >
                {subject}
              </span>
              <span className="truncate text-[12px] font-semibold text-[#7E938A]">공부하면 용돈줌</span>
            </p>
            <p className="mt-1 text-[12px] font-medium text-[#7E938A]">
              {getTimerPreset(timer.mode).label}
              {timer.lecture_mode ? ' · PC 인강' : ''}
            </p>
          </div>
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[12px] font-bold leading-none ${
              CHIP_TONE[badge.tone]
            }`}
            data-testid="study-status-chip"
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${DOT_TONE[badge.tone]} ${
                timer.running ? 'motion-safe:animate-pulse' : ''
              }`}
            />
            {badge.label}
          </span>
        </header>

        {/* 쉬는 시간 · 직접 일시정지 — 공부 화면 안(카메라 위)에 바로 스쿼트 유도 (자동 일시정지 중에는 숨김) */}
        {showSquatNudge && (
          <div className="mt-3" data-testid="study-squat-nudge-wrap">
            <SquatNudge tone="dark" />
          </div>
        )}

        {/* 자동 카메라 — 전면 셀프캠 기본 · 전/후면 전환 스위치 */}
        <div className="mt-4">
          <StudyFocusCamera
            lectureMode={timer.lecture_mode}
            running={timer.phase === 'focus' && timer.running}
            sessionActive
            onGateChange={handleGateChange}
            onMetricsChange={(agg) => {
              metricsRef.current = agg;
            }}
            onSnapshotsChange={(urls) => {
              snapshotsRef.current = urls;
            }}
          />
        </div>

        {/* 타이머 + 지금 쌓인 용돈 */}
        <div className="mt-4 text-center">
          <GongbuyongMascot
            variant="study"
            className="mx-auto mb-1 h-[52px] w-[52px] opacity-95 [filter:brightness(0.9)_saturate(0.95)_drop-shadow(0_0_14px_rgba(52,211,153,0.32))]"
            testId="focus-dino"
            labelled
          />
          <div
            className="num text-[52px] font-extrabold leading-none tracking-[-0.03em] text-[#F2F5F3]"
            data-testid="timer-clock"
          >
            {formatHmsClock(displaySec)}
          </div>
          <p className="mt-2 text-[13px] font-semibold text-[#7E938A]" data-testid="study-status-detail">
            {detailLine}
          </p>
          <p className="mt-3 flex items-baseline justify-center gap-2 text-[14px] font-semibold text-[#9DB0A7]">
            지금 쌓인 용돈
            <span
              className="num text-[20px] font-extrabold tracking-[-0.02em] text-[#34D399]"
              data-testid="live-earned"
            >
              +{formatWon(sessionEarned)}
            </span>
          </p>
          <p className="num mt-1 text-[12px] font-medium text-[#7E938A]">
            오늘 누적 {todayTotalSec > 0 ? formatDuration(todayTotalSec) : '0분'} ·{' '}
            {isCapUnlimited(rules.weekly_cap) ? '주 상한 없음' : `이번 주 한도 ${weekPct}%`}
          </p>
        </div>

        {/* 카메라/모델 실패 폴백 배너 */}
        {gateFailure && (
          <div
            className="mt-3 rounded-2xl border border-[#5A4420] bg-[#241B0E] px-4 py-3 text-[13px] font-semibold leading-relaxed text-[#E8B45C]"
            role="status"
            data-testid="camera-fallback-banner"
          >
            {manualRunning
              ? '카메라 없이 수동으로 집중 시간을 세고 있어요.'
              : '카메라 없이 수동으로 타이머를 계속/일시정지할 수 있어요.'}
          </div>
        )}

        {/* 하단 버튼 */}
        <div className="mt-auto pt-5">
          {awaitingReturn ? (
            <div className="space-y-3">
              <p
                role="status"
                data-testid="return-banner"
                className="rounded-2xl border border-[#1F4A3B] bg-[#10241D] px-4 py-3 text-center text-[13px] font-semibold leading-relaxed text-[#34D399]"
              >
                잠시 자리를 비웠어요 · 계속하려면 눌러 주세요
              </p>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  className={DARK_PRIMARY_BTN}
                  onClick={handleReturnResume}
                  data-testid="return-resume"
                >
                  <PlayGlyph />
                  계속하기
                </button>
                <button type="button" className={DARK_OUTLINE_BTN} onClick={handleFinish} data-testid="finish-study">
                  공부 끝내기
                </button>
              </div>
            </div>
          ) : isBreak ? (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                className={DARK_OUTLINE_BTN}
                onClick={() => skipBreak(Date.now())}
                data-testid="skip-break"
              >
                건너뛰기
              </button>
              <button type="button" className={DARK_PRIMARY_BTN} onClick={handleFinish} data-testid="finish-study">
                공부 끝내기
              </button>
            </div>
          ) : timer.running ? (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                className={DARK_OUTLINE_BTN}
                onClick={handleManualPause}
                data-testid="pause-study"
              >
                <PauseGlyph />
                잠깐 쉬기
              </button>
              <button type="button" className={DARK_PRIMARY_BTN} onClick={handleFinish} data-testid="finish-study">
                공부 끝내기
              </button>
            </div>
          ) : showResumeButton ? (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                className={DARK_PRIMARY_BTN}
                onClick={handlePrimaryResume}
                data-testid={gateFailure ? 'manual-timer-toggle' : 'resume-study'}
              >
                <PlayGlyph />
                {gateFailure ? '타이머 계속' : '계속하기'}
              </button>
              <button type="button" className={DARK_OUTLINE_BTN} onClick={handleFinish} data-testid="finish-study">
                공부 끝내기
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                className={DARK_OUTLINE_BTN}
                onClick={handleManualPause}
                data-testid="pause-study"
              >
                <PauseGlyph />
                잠깐 쉬기
              </button>
              <button type="button" className={DARK_PRIMARY_BTN} onClick={handleFinish} data-testid="finish-study">
                공부 끝내기
              </button>
            </div>
          )}

          <div className="mt-4 flex items-center justify-center gap-4 text-[12px] font-medium text-[#7E938A]">
            <span className="num">총 집중 {formatDuration(focusElapsedSec)}</span>
            <button
              type="button"
              className="py-1 underline decoration-[#3A4A44] underline-offset-4 hover:text-[#C5CEC9]"
              onClick={() => setGuideOpen(true)}
              data-testid="focus-guide-open"
            >
              {STUDY_GUIDE_COPY.openLabel}
            </button>
            <button
              type="button"
              className="py-1 underline decoration-[#3A4A44] underline-offset-4 hover:text-[#C5CEC9]"
              onClick={handleCancel}
              data-testid="cancel-timer"
            >
              타이머 취소
            </button>
          </div>
        </div>
      </div>
      <StudyGuideSheet open={guideOpen} onClose={() => setGuideOpen(false)} tone="dark" />
    </section>
  );
}
