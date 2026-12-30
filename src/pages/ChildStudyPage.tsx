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
import { SessionCard } from '../components/SessionCard';
import { calcCapUsage, computeBalance, getTimerPreset, TIMER_PRESETS } from '../lib/points';
import { formatClock, formatDuration, formatWon } from '../lib/format';
import { evaluateFocusVerification, makeFocusAggregation, type FocusAggregation } from '../lib/focusPose';
import type { TimerMode } from '../types/v18';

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
    const now = Date.now();
    try {
      const focusDurationMs = timer ? getFocusElapsedMs(timer, now) : 0;
      const focusMetrics = makeFocusAggregation({ ...focusMetricsRef.current, focusDurationMs });
      const verification = evaluateFocusVerification(focusMetrics);
      finishSessionNow({ screenVerified: verification.verified, focusMetrics }, now);
    } catch {
      // 이미 종료된 세션
    }
    screenMetricsReset();
    setNow(now);
  };

  const lectureModeActive = timer ? timer.lecture_mode : lectureOn && rules.lecture_mode_enabled;

  return (
    <div className="space-y-5">
      {lastEnded && !timer && (
        <section className="space-y-3">
          <h2 className="section-title">방금 끝난 공부</h2>
          <SessionCard session={lastEnded} highlight allowDeleteProof />
        </section>
      )}

      {/* 타이머 */}
      <section className="card card-pad">
        {!timer ? (
          <>
            <p className="text-[13px] font-bold text-mint-dark">공부 타이머</p>

            <div className="mt-5 text-center">
              <div className="num text-[56px] font-extrabold leading-none tracking-[-0.04em] text-ink">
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
                    className={`min-h-[48px] rounded-2xl border-2 px-1 text-[13px] font-bold transition ${
                      active
                        ? 'border-mint bg-mint-pale text-mint-dark'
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
                className={`relative h-7 w-12 shrink-0 rounded-full transition ${
                  lectureOn ? 'bg-mint' : 'bg-slate-300'
                } disabled:opacity-40`}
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

            <button type="button" className="btn-primary btn-lg mt-6" onClick={handleStart} data-testid="start-study">
              공부 시작하기
            </button>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {timer.phase === 'break' ? (
                  <span className="chip bg-info-soft text-blue-800" data-testid="study-status-chip">
                    쉬는 시간
                  </span>
                ) : timer.running ? (
                  <span className="chip bg-okay-soft text-okay-dark" data-testid="study-status-chip">
                    집중 확인 중 · 적립 중
                  </span>
                ) : (
                  <span className="chip bg-warn-soft text-warn-dark" data-testid="study-status-chip">
                    잠시 멈춤 · 제외됨
                  </span>
                )}
              </div>
              <button
                type="button"
                className="shrink-0 px-1 py-1 text-[13px] font-semibold text-muted underline decoration-slate-300 underline-offset-4"
                onClick={() => {
                  if (window.confirm('타이머를 취소할까요?')) cancelTimer();
                }}
              >
                취소
              </button>
            </div>

            <div className="mt-6 text-center">
              <div
                className={`num text-[64px] font-extrabold leading-none tracking-[-0.04em] sm:text-[76px] ${
                  timer.phase === 'break' ? 'text-info' : 'text-ink'
                }`}
                data-testid="timer-clock"
              >
                {formatClock(clockSec)}
              </div>
              <p className="mt-3 text-[14px] font-medium text-muted">
                {timer.phase === 'break' ? '쉬는 시간이에요' : timer.running ? '집중 시간이 흐르고 있어요' : '잠깐 쉬는 중이에요'}
              </p>
              {segmentProgress != null && (
                <div className="mx-auto mt-5 h-2.5 max-w-sm overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${timer.phase === 'break' ? 'bg-info' : 'bg-mint'}`}
                    style={{ width: `${Math.round(segmentProgress * 100)}%` }}
                  />
                </div>
              )}
              <div className="num mt-3 text-[13px] font-medium text-muted">
                총 집중 {formatDuration(Math.floor(getFocusElapsedMs(timer, now) / 1000))}
                {timer.paused_ms > 0 ? ` · 쉬기 ${formatDuration(Math.floor(timer.paused_ms / 1000))}` : ''}
              </div>
            </div>

            <div className="mt-3 flex flex-wrap justify-center gap-1.5">
              <span className="chip bg-slate-100 text-subink">{getTimerPreset(timer.mode).label}</span>
              {timer.lecture_mode && <span className="chip bg-info-soft text-blue-800">PC 인강</span>}
              {timer.screen_share_enabled && <span className="chip bg-info-soft text-blue-800">공유 중</span>}
            </div>

            {timer.phase === 'break' ? (
              <div className="mt-5 grid grid-cols-2 gap-3">
                <button type="button" className="btn-blue !min-h-[56px]" onClick={() => skipBreak(Date.now())}>
                  건너뛰기
                </button>
                <button type="button" className="btn-primary !min-h-[56px]" onClick={handleFinish} data-testid="finish-study">
                  공부 끝내기
                </button>
              </div>
            ) : timer.running ? (
              <div className="mt-5 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  className="btn-ghost !min-h-[56px]"
                  onClick={() => {
                    pauseTimer(Date.now());
                    setNow(Date.now());
                  }}
                  data-testid="pause-study"
                >
                  잠깐 쉬기
                </button>
                <button type="button" className="btn-primary !min-h-[56px]" onClick={handleFinish} data-testid="finish-study">
                  공부 끝내기
                </button>
              </div>
            ) : (
              <div className="mt-5 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  className="btn-blue !min-h-[56px]"
                  onClick={() => {
                    resumeTimer(Date.now());
                    setNow(Date.now());
                  }}
                  data-testid="resume-study"
                >
                  계속하기
                </button>
                <button type="button" className="btn-primary !min-h-[56px]" onClick={handleFinish} data-testid="finish-study">
                  공부 끝내기
                </button>
              </div>
            )}

            <p className="mt-4 text-center text-[13px] font-medium text-muted">끝나면 바로 자동 적립돼요.</p>
          </>
        )}
      </section>

      {/* 화면 인증 — 웹캠 고개 방향 판정 (선택, 타이머는 그대로 동작). 숫자 집계만 받는다 */}
      <FocusCameraPanel
        lectureMode={lectureModeActive}
        focusRunning={!!timer && timer.phase === 'focus' && timer.running}
        sessionActive={!!timer}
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
    </div>
  );
}
