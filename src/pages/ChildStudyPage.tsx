import { useEffect, useRef, useState } from 'react';
import {
  cancelTimer,
  finishSessionNow,
  getFocusElapsedMs,
  getRemainingSec,
  getSegmentElapsedMs,
  pauseTimer,
  resumeTimer,
  setTimerLectureMode,
  setTimerScreenShare,
  skipBreak,
  startTimer,
  tickTimer,
  useAppState,
} from '../data/mockStore';
import { BalanceThreeTier } from '../components/BalanceThreeTier';
import { FocusCameraPanel } from '../components/FocusCameraPanel';
import { GongbuyongMascot } from '../components/GongbuyongMascot';
import { SessionCard } from '../components/SessionCard';
import { StudyGuideSheet } from '../components/StudyGuideSheet';
import { STUDY_GUIDE_COPY } from '../lib/studyGuide';
import { formatDistractionBanner } from '../lib/objectDetect';
import { calcCapUsage, calcSessionAmount, computeBalance, getTimerPreset, TIMER_PRESETS } from '../lib/points';
import { formatClock, formatDuration, formatHmsClock, formatWon } from '../lib/format';
import { getTodaySummary, parseSubject, SUBJECT_STORAGE_KEY, type SubjectKey } from '../lib/insights';
import { evaluateFocusVerification, makeFocusAggregation, type FocusAggregation } from '../lib/focusPose';
import type { TimerMode } from '../types/v18';

const RING_RADIUS = 126;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function readSubject(): SubjectKey {
  try {
    return parseSubject(typeof localStorage !== 'undefined' ? localStorage.getItem(SUBJECT_STORAGE_KEY) : null);
  } catch {
    return '수학';
  }
}

const DARK_OUTLINE_BTN =
  'flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[18px] border border-[#2A3A34] bg-transparent px-4 text-[16px] font-bold text-[#E7EEEB] transition hover:bg-[#16211D] active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]';
const DARK_PRIMARY_BTN =
  'flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[18px] bg-[#0E7C5F] px-4 text-[16px] font-bold text-white shadow-[0_12px_28px_rgba(11,107,80,0.35)] transition hover:bg-[#0B6B50] active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]';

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

/** /child/study — 공부 탭 (광고 없음) */
export function ChildStudyPage() {
  const state = useAppState();
  const [now, setNow] = useState(() => Date.now());
  const [selectedMode, setSelectedMode] = useState<TimerMode>('25_5');
  const [customFocusMin, setCustomFocusMin] = useState(25);
  const [customBreakMin, setCustomBreakMin] = useState(5);
  const [lectureOn, setLectureOn] = useState(false);
  const [screenShare, setScreenShare] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  /** 딴짓 물체가 연속 감지돼 타이머가 자동 일시정지된 이유 (없으면 null) */
  const [distractionPause, setDistractionPause] = useState<{ labelKo: string } | null>(null);
  const [subject] = useState<SubjectKey>(readSubject);
  const streamRef = useRef<MediaStream | null>(null);
  /** 이번 세션의 화면 인증 집계 — 250ms 샘플 루프의 숫자 카운터만 쌓는다 (영상 저장 없음) */
  const focusMetricsRef = useRef<FocusAggregation>(makeFocusAggregation());

  useEffect(() => {
    const id = window.setInterval(() => {
      const t = Date.now();
      tickTimer(t);
      setNow(t);
    }, 500);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (state.timer === null && streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
      setScreenShare(false);
    }
  }, [state.timer]);

  useEffect(() => {
    if (!state.timer) focusMetricsRef.current = makeFocusAggregation();
  }, [state.timer]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  const rules = state.rules;
  const timer = state.timer;
  const balance = computeBalance(state.ledger);
  const usage = calcCapUsage(state.sessions, new Date(now));
  const preset = getTimerPreset(selectedMode);

  const lastEnded = state.lastEndedSessionId
    ? state.sessions.find((s) => s.id === state.lastEndedSessionId) ?? null
    : null;

  const weekPct = rules.weekly_cap > 0 ? Math.min(100, Math.round((usage.weekUsed / rules.weekly_cap) * 100)) : 100;
  const monthPct =
    rules.monthly_cap > 0 ? Math.min(100, Math.round((usage.monthUsed / rules.monthly_cap) * 100)) : 100;

  const clockSec = (() => {
    if (!timer) {
      if (selectedMode === 'free') return 0;
      if (selectedMode === 'custom') return customFocusMin * 60;
      return (preset.focusMin ?? 25) * 60;
    }
    const rem = getRemainingSec(timer, now);
    if (timer.phase === 'break') return rem ?? 0;
    return rem != null ? rem : Math.floor(getFocusElapsedMs(timer, now) / 1000);
  })();

  const segmentProgress = (() => {
    if (!timer) return null;
    const planned = timer.phase === 'focus' ? timer.planned_focus_sec : timer.planned_break_sec;
    if (!planned || planned <= 0) return null;
    const seg = getSegmentElapsedMs(timer, now) / 1000;
    return Math.max(0, Math.min(1, seg / planned));
  })();

  const screenMetricsReset = () => {
    focusMetricsRef.current = makeFocusAggregation();
  };

  const handleStart = () => {
    if (!rules.lecture_mode_enabled && lectureOn) {
      setLectureOn(false);
      return;
    }
    startTimer(
      {
        mode: selectedMode,
        customFocusMin,
        customBreakMin,
        lectureMode: lectureOn && rules.lecture_mode_enabled,
        screenShare: screenShare && lectureOn && rules.lecture_mode_enabled,
      },
      Date.now(),
    );
    screenMetricsReset();
    setDistractionPause(null);
    setNow(Date.now());
  };

  const stopShare = () => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    setScreenShare(false);
    if (state.timer) setTimerScreenShare(false);
  };

  const handleToggleShare = async () => {
    setShareError(null);
    if (screenShare) {
      stopShare();
      return;
    }
    const md = navigator.mediaDevices as MediaDevices | undefined;
    if (!md || typeof md.getDisplayMedia !== 'function') {
      setShareError('이 기기에서는 화면 공유를 지원하지 않아요.');
      return;
    }
    try {
      const stream = await md.getDisplayMedia({ video: true });
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      if (track) {
        track.addEventListener('ended', () => {
          streamRef.current = null;
          setScreenShare(false);
          setTimerScreenShare(false);
        });
      }
      setScreenShare(true);
      if (state.timer) setTimerScreenShare(true);
    } catch {
      setShareError('화면 공유를 시작하지 않았어요.');
    }
  };

  const handleToggleLecture = () => {
    const next = !lectureOn;
    setLectureOn(next);
    if (state.timer) setTimerLectureMode(next);
    if (!next) stopShare();
  };

  /** '공부 끝내기' — 확인 모달·사진·요약 없이 즉시 종료 + 자동 적립.
   * 클라이언트 불리언 하나가 아니라 화면 인증 집계 숫자(focusMetrics)로 confirmed / pending 을 가른다. */
  const handleFinish = () => {
    const finishNow = Date.now();
    try {
      const focusDurationMs = timer ? getFocusElapsedMs(timer, finishNow) : 0;
      const focusMetrics = makeFocusAggregation({ ...focusMetricsRef.current, focusDurationMs });
      const verification = evaluateFocusVerification(focusMetrics);
      finishSessionNow({ screenVerified: verification.verified, focusMetrics }, finishNow);
    } catch {
      // 이미 종료된 세션
    }
    screenMetricsReset();
    setDistractionPause(null);
    setNow(finishNow);
  };

  const lectureModeActive = timer ? timer.lecture_mode : lectureOn && rules.lecture_mode_enabled;

  // ── 집중 중: 옵시디언 다크 몰입 타이머 (광고·움직임 없음) ─────────────────
  if (timer) {
    const isBreak = timer.phase === 'break';
    const focusElapsedSec = Math.floor(getFocusElapsedMs(timer, now) / 1000);
    const displaySec = isBreak ? getRemainingSec(timer, now) ?? 0 : focusElapsedSec;
    const ringProgress = isBreak
      ? segmentProgress ?? 0
      : segmentProgress ?? (focusElapsedSec % 3600) / 3600;
    const clamped = Math.max(0, Math.min(1, ringProgress));
    const sessionEarned = calcSessionAmount(focusElapsedSec, rules.rate_per_hour);
    const today = getTodaySummary(state.sessions, state.ledger, new Date(now));
    const todayTotalSec = today.seconds + focusElapsedSec;
    const statusLabel = isBreak
      ? '쉬는 시간'
      : timer.running
        ? '집중 중'
        : distractionPause
          ? '딴짓 감지 · 일시정지'
          : '잠깐 멈춤';
    const statusDot = isBreak ? 'bg-[#60A5FA]' : timer.running ? 'bg-[#34D399]' : 'bg-[#E8B45C]';
    const ringColor = isBreak ? '#60A5FA' : timer.running ? '#34D399' : '#5C8A79';

    return (
      <section
        className="fixed inset-0 z-40 overflow-y-auto bg-[#0D1110] text-[#F2F5F3]"
        aria-label="집중 타이머"
        data-testid="focus-immersive"
      >
        <div className="relative mx-auto flex min-h-[100dvh] w-full max-w-md flex-col px-6 pb-7 pt-5">
          {/* 상단: 과목 + 상태 */}
          <header className="flex items-start justify-between gap-3">
            <div className="min-w-0 pt-0.5">
              <p className="truncate text-[18px] font-extrabold tracking-[-0.02em] text-[#F2F5F3]">{subject}</p>
              <p className="mt-1 text-[12px] font-medium text-[#7E938A]">
                {getTimerPreset(timer.mode).label}
                {timer.lecture_mode ? ' · PC 인강' : ''}
                {timer.screen_share_enabled ? ' · 공유 중' : ''}
              </p>
            </div>
            <span
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#1F4A3B] bg-[#10241D] px-3.5 py-1.5 text-[12px] font-bold leading-none text-[#34D399]"
              data-testid="study-status-chip"
            >
              <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${statusDot} ${timer.running ? 'motion-safe:animate-pulse' : ''}`} />
              {statusLabel}
            </span>
          </header>

          {/* 우상단 화면 인식 카드 (실제 카메라 or 실루엣 자리) */}
          <div className="absolute right-5 top-[76px] z-10">
            <FocusCameraPanel
              variant="floating"
              lectureMode={lectureModeActive}
              focusRunning={timer.phase === 'focus' && timer.running}
              sessionActive
              onMetricsChange={(agg) => {
                focusMetricsRef.current = agg;
              }}
              onDistraction={(info) => {
                if (timer.phase === 'focus' && timer.running) {
                  pauseTimer(Date.now());
                  setNow(Date.now());
                  setDistractionPause({ labelKo: info.labelKo });
                }
              }}
            />
          </div>

          {/* 원형 진행 링 + 타이머 */}
          <div className="flex flex-1 flex-col items-center justify-center pb-2 pt-[124px]">
            <div className="relative flex h-[272px] w-[272px] items-center justify-center">
              <div
                aria-hidden="true"
                className="absolute inset-[18px] rounded-full"
                style={{ background: 'radial-gradient(circle at 50% 50%, rgba(16,185,129,0.16) 0%, rgba(13,17,16,0) 68%)' }}
              />
              <svg viewBox="0 0 280 280" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
                <circle cx="140" cy="140" r={RING_RADIUS} fill="none" stroke="#1B2823" strokeWidth="5" />
                <circle
                  cx="140"
                  cy="140"
                  r={RING_RADIUS}
                  fill="none"
                  stroke={ringColor}
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={RING_CIRCUMFERENCE * (1 - (timer.running || clamped > 0 ? Math.max(0.006, clamped) : 0))}
                  style={{ filter: `drop-shadow(0 0 10px ${ringColor}59)` }}
                />
              </svg>
              <div className="relative flex flex-col items-center text-center">
                {/* 공룡 페이스메이커 — 원형 링 안쪽, 타이머 숫자 바로 위 ~60px 책 든 전신 공룡 (저휘도·다크 블렌딩) */}
                <GongbuyongMascot
                  variant="reading"
                  className="mb-2 h-[60px] w-[60px] opacity-95 [filter:brightness(0.84)_saturate(0.9)_drop-shadow(0_0_14px_rgba(52,211,153,0.32))]"
                  testId="focus-dino"
                  labelled
                />
                <div
                  className="num text-[44px] font-extrabold leading-none tracking-[-0.03em] text-[#F2F5F3]"
                  data-testid="timer-clock"
                >
                  {formatHmsClock(displaySec)}
                </div>
                <p className="mt-2.5 text-[13px] font-semibold text-[#7E938A]">
                  {isBreak ? '쉬는 시간이에요' : timer.running ? '집중 시간이 흐르고 있어요' : '잠깐 쉬는 중이에요'}
                </p>
              </div>
            </div>

            {/* 지금 쌓인 용돈 + 오늘 누적 */}
            <div className="mt-8 text-center">
              <p className="flex items-baseline justify-center gap-2 text-[15px] font-semibold text-[#9DB0A7]">
                지금 쌓인 용돈
                <span className="num text-[22px] font-extrabold tracking-[-0.02em] text-[#34D399]" data-testid="live-earned">
                  +{formatWon(sessionEarned)}
                </span>
              </p>
              <p className="num mt-2 text-[13px] font-medium text-[#7E938A]">
                오늘 누적 {todayTotalSec > 0 ? formatDuration(todayTotalSec) : '0분'} · 이번 주 한도 {weekPct}%
              </p>
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                data-testid="focus-guide-open"
                className="mt-4 inline-flex items-center gap-1 rounded-full border border-[#24332D] bg-[#131B18] px-3.5 py-2 text-[12px] font-semibold leading-none text-[#9DB0A7] transition hover:text-[#C5CEC9] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
              >
                {STUDY_GUIDE_COPY.openShort}
              </button>
            </div>
          </div>

          {/* 하단 버튼 2개 */}
          <div className="mt-auto pt-5">
            {distractionPause && !timer.running && !isBreak && (
              <div
                className="mb-3 rounded-2xl border border-[#5A4420] bg-[#241B0E] px-4 py-3 text-[13px] font-semibold leading-relaxed text-[#E8B45C]"
                role="status"
                data-testid="distraction-pause-banner"
              >
                {formatDistractionBanner(distractionPause.labelKo)}
              </div>
            )}
            {isBreak ? (
              <div className="grid grid-cols-2 gap-3">
                <button type="button" className={DARK_OUTLINE_BTN} onClick={() => skipBreak(Date.now())}>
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
                  onClick={() => {
                    pauseTimer(Date.now());
                    setDistractionPause(null);
                    setNow(Date.now());
                  }}
                  data-testid="pause-study"
                >
                  <PauseGlyph />
                  잠깐 쉬기
                </button>
                <button type="button" className={DARK_PRIMARY_BTN} onClick={handleFinish} data-testid="finish-study">
                  공부 끝내기
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  className={DARK_PRIMARY_BTN}
                  onClick={() => {
                    resumeTimer(Date.now());
                    setDistractionPause(null);
                    setNow(Date.now());
                  }}
                  data-testid="resume-study"
                >
                  <PlayGlyph />
                  계속하기
                </button>
                <button type="button" className={DARK_OUTLINE_BTN} onClick={handleFinish} data-testid="finish-study">
                  공부 끝내기
                </button>
              </div>
            )}

            <div className="mt-4 flex items-center justify-center gap-4 text-[12px] font-medium text-[#7E938A]">
              <span className="num">
                총 집중 {formatDuration(focusElapsedSec)}
                {timer.paused_ms > 0 ? ` · 쉬기 ${formatDuration(Math.floor(timer.paused_ms / 1000))}` : ''}
              </span>
              <button
                type="button"
                className="py-1 underline decoration-[#3A4A44] underline-offset-4 hover:text-[#C5CEC9]"
                onClick={() => {
                  if (window.confirm('타이머를 취소할까요?')) {
                    cancelTimer();
                    setDistractionPause(null);
                  }
                }}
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

  // ── 시작 전: 라이트 화면 (Alabaster + Forest Emerald) ─────────────────────
  return (
    <div className="space-y-5">
      {lastEnded && (
        <section className="space-y-3">
          <h2 className="section-title">방금 끝난 공부</h2>
          <SessionCard session={lastEnded} highlight allowDeleteProof />
        </section>
      )}

      {/* 타이머 */}
      <section className="card card-pad">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[13px] font-bold text-mint-dark">공부 타이머</p>
          <span className="chip border border-line bg-white px-3 py-1.5 text-[12px] font-bold text-subink">{subject}</span>
        </div>

        <div className="mt-6 text-center">
          <div className="num text-[60px] font-extrabold leading-none tracking-[-0.045em] text-ink">
            {formatClock(clockSec)}
          </div>
          <p className="mt-3 text-[14px] font-medium text-muted">
            {selectedMode === 'free'
              ? '시간 제한 없이 계속 쌓여요'
              : selectedMode === 'custom'
                ? `집중 ${customFocusMin}분 · 쉬기 ${customBreakMin}분`
                : `${preset.focusMin}분 집중 · ${preset.breakMin}분 쉬기`}
          </p>
        </div>

        <div className="mt-7 grid grid-cols-5 gap-2" role="group" aria-label="타이머 모드">
          {TIMER_PRESETS.map((p) => {
            const active = selectedMode === p.mode;
            const short = p.mode === 'custom' ? '직접' : p.mode === 'free' ? '자유' : p.label;
            return (
              <button
                key={p.mode}
                type="button"
                onClick={() => setSelectedMode(p.mode)}
                aria-label={p.label}
                aria-pressed={active}
                className={`min-h-[48px] rounded-2xl border px-1 text-[13px] font-bold transition ${
                  active
                    ? 'pill-active border-transparent shadow-mint'
                    : 'border-line bg-white text-subink hover:bg-slate-50'
                }`}
                data-testid={`timer-mode-${p.mode}`}
              >
                {short}
              </button>
            );
          })}
        </div>

        {selectedMode === 'custom' && (
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="custom-focus">
                집중 (분)
              </label>
              <input
                id="custom-focus"
                type="number"
                min={1}
                max={180}
                className="input num"
                value={customFocusMin}
                onChange={(e) => setCustomFocusMin(Math.max(1, Math.min(180, Number(e.target.value) || 1)))}
              />
            </div>
            <div>
              <label className="label" htmlFor="custom-break">
                쉬는 시간 (분)
              </label>
              <input
                id="custom-break"
                type="number"
                min={0}
                max={60}
                className="input num"
                value={customBreakMin}
                onChange={(e) => setCustomBreakMin(Math.max(0, Math.min(60, Number(e.target.value) || 0)))}
              />
            </div>
          </div>
        )}

        <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-4">
          <div className="min-w-0">
            <div className="text-[15px] font-bold text-ink">PC 인강 모드</div>
            <div className="mt-0.5 text-[13px] font-medium text-muted">화면을 보며 강의를 들어도 순공이에요</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="PC 인강 모드"
            aria-checked={lectureOn}
            disabled={!rules.lecture_mode_enabled}
            onClick={handleToggleLecture}
            className={`relative h-7 w-12 shrink-0 rounded-full transition ${lectureOn ? 'bg-mint' : 'bg-slate-300'} disabled:opacity-40`}
            data-testid="lecture-toggle"
          >
            <span
              className={`switch-knob absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${
                lectureOn ? 'left-[26px]' : 'left-1'
              }`}
            />
          </button>
        </div>
        {lectureOn && (
          <div className="mt-3 flex items-center justify-between gap-3 px-1">
            <span className="text-[13px] font-medium text-muted">화면 공유 (선택)</span>
            <button
              type="button"
              className={`rounded-xl px-4 py-2 text-[13px] font-bold ${
                screenShare ? 'bg-info text-white' : 'border border-line bg-white text-subink'
              }`}
              onClick={handleToggleShare}
            >
              {screenShare ? '공유 끄기' : '공유 켜기'}
            </button>
          </div>
        )}
        {!rules.lecture_mode_enabled && (
          <p className="mt-2 px-1 text-[13px] font-medium text-warn-dark">부모님이 꺼 두었어요.</p>
        )}
        {shareError && <p className="mt-2 px-1 text-[13px] font-medium text-danger">{shareError}</p>}

        <button
          type="button"
          className="cta-emerald relative mt-6 flex min-h-[60px] w-full items-center justify-center rounded-[20px] px-6 text-[17px] font-extrabold tracking-[-0.01em] shadow-mint transition active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
          onClick={handleStart}
          data-testid="start-study"
        >
          공부 시작하기
          <span
            aria-hidden="true"
            className="absolute right-3.5 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-[18px] font-bold leading-none"
          >
            →
          </span>
        </button>
        <p className="mt-3 text-center text-[13px] font-medium text-muted">시작하면 옵시디언 다크 집중 화면으로 전환돼요.</p>
      </section>

      {/* 화면 인증 — 웹캠 고개 방향 판정 (선택, 타이머는 그대로 동작). 숫자 집계만 받는다 */}
      <FocusCameraPanel
        lectureMode={lectureModeActive}
        focusRunning={false}
        sessionActive={false}
        onMetricsChange={(agg) => {
          focusMetricsRef.current = agg;
        }}
      />

      {/* 포인트 + 상한 */}
      <section className="card card-pad">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">내 용돈</h2>
          <span className="text-[13px] font-medium text-muted">끝나면 자동 적립</span>
        </div>
        <div className="mt-4">
          <BalanceThreeTier variant="compact" confirmed={balance.confirmed} pending={balance.pending} />
        </div>
        <div className="mt-5 space-y-4">
          <div>
            <div className="flex items-baseline justify-between text-[13px] font-semibold text-subink">
              <span>이번 주 한도</span>
              <span className="num">
                {formatWon(usage.weekUsed)} / {formatWon(rules.weekly_cap)}
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-mint" style={{ width: `${weekPct}%` }} />
            </div>
          </div>
          <div>
            <div className="flex items-baseline justify-between text-[13px] font-semibold text-subink">
              <span>이번 달 한도</span>
              <span className="num">
                {formatWon(usage.monthUsed)} / {formatWon(rules.monthly_cap)}
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-slate-400" style={{ width: `${monthPct}%` }} />
            </div>
          </div>
        </div>
      </section>
      <StudyGuideSheet open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
}
