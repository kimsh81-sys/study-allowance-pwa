import { useEffect, useRef, useState } from 'react';
import {
  cancelTimer,
  getFocusElapsedMs,
  getRemainingSec,
  getSegmentElapsedMs,
  pauseTimer,
  requestFinish,
  resumeTimer,
  setTimerLectureMode,
  setTimerScreenShare,
  skipBreak,
  startTimer,
  tickTimer,
  useAppState,
} from '../data/mockStore';
import { BalanceThreeTier } from '../components/BalanceThreeTier';
import { SessionCard } from '../components/SessionCard';
import { calcCapUsage, computeBalance, getTimerPreset, TIMER_PRESETS } from '../lib/points';
import {
  formatClock,
  formatDuration,
  formatKoreanDate,
  formatWon,
  toDateKey,
} from '../lib/format';
import type { TimerMode } from '../types/v18';
import { ChildProofModal } from './ChildProofModal';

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

  // 0.5초마다 타이머 진행 + 화면 갱신
  useEffect(() => {
    const id = window.setInterval(() => {
      const t = Date.now();
      tickTimer(t);
      setNow(t);
    }, 500);
    return () => window.clearInterval(id);
  }, []);

  // 세션이 끝나면(타이머 null) 화면 공유 스트림 정리
  useEffect(() => {
    if (state.timer === null && streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
      setScreenShare(false);
    }
  }, [state.timer]);

  // 언마운트 시 스트림 정리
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

  const todayKey = toDateKey(new Date(now));
  const todaySessions = state.sessions.filter((s) => toDateKey(new Date(s.ended_at)) === todayKey);
  const todaySeconds = todaySessions.reduce((a, s) => a + s.active_seconds, 0);
  const todayCredited = todaySessions.reduce((a, s) => a + s.credited_amount, 0);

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
      setShareError('이 기기/브라우저에서는 화면 공유를 지원하지 않아요.');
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
      setShareError('화면 공유를 시작하지 않았어요. (취소했거나 브라우저가 막았어요)');
    }
  };

  const handleToggleLecture = () => {
    const next = !lectureOn;
    setLectureOn(next);
    if (state.timer) setTimerLectureMode(next);
    if (!next) stopShare();
  };

  const handleFinish = () => {
    requestFinish(Date.now());
    setNow(Date.now());
  };

  return (
    <div className="space-y-4">
      {/* 포인트 3단계 잔액 + 상한 */}
      <section className="card card-pad">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">내 포인트</h2>
          <span className="text-[11px] text-muted">세션 종료 시 자동 적립</span>
        </div>
        <div className="mt-3">
          <BalanceThreeTier
            variant="compact"
            confirmed={balance.confirmed}
            pending={balance.pending}
            onHold={balance.onHold}
          />
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <div className="flex items-baseline justify-between text-[11px] font-semibold text-subink">
              <span>이번 주 상한</span>
              <span className="num">
                {formatWon(usage.weekUsed)} / {formatWon(rules.weekly_cap)}
              </span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-okay" style={{ width: `${weekPct}%` }} />
            </div>
          </div>
          <div>
            <div className="flex items-baseline justify-between text-[11px] font-semibold text-subink">
              <span>이번 달 상한</span>
              <span className="num">
                {formatWon(usage.monthUsed)} / {formatWon(rules.monthly_cap)}
              </span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-info" style={{ width: `${monthPct}%` }} />
            </div>
          </div>
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-muted">
          단가 {formatWon(rules.rate_per_hour)}/시간 · 주/월 상한은 부모님과 함께 정하고, 변경 이력은 양쪽 화면에 똑같이
          보여요. ({formatKoreanDate(now)} 기준 오늘 {formatDuration(todaySeconds)} · {formatWon(todayCredited)} 적립)
        </p>
      </section>

      {/* 방금 끝난 세션 결과 */}
      {lastEnded && !timer && (
        <section className="space-y-2">
          <h2 className="section-title">방금 끝난 공부</h2>
          <SessionCard session={lastEnded} highlight allowDeleteProof />
        </section>
      )}

      {/* 타이머 카드 */}
      <section className="card card-pad">
        {!timer ? (
          <>
            <h2 className="section-title">공부 타이머</h2>
            <p className="mt-1 text-xs text-muted">모드를 고르고 시작해요. 집중이 끝나면 쉬는 시간이 자동으로 이어져요.</p>

            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {TIMER_PRESETS.map((p) => {
                const active = selectedMode === p.mode;
                return (
                  <button
                    key={p.mode}
                    type="button"
                    onClick={() => setSelectedMode(p.mode)}
                    className={`rounded-xl border px-2 py-2.5 text-center transition ${
                      active
                        ? 'border-okay bg-okay-soft text-okay-dark'
                        : 'border-line bg-white text-subink hover:bg-slate-50'
                    }`}
                    data-testid={`timer-mode-${p.mode}`}
                  >
                    <div className="text-sm font-bold">{p.label}</div>
                    <div className="mt-0.5 text-[10px] leading-tight opacity-80">
                      {p.mode === 'free' ? '스톱워치' : p.mode === 'custom' ? '직접 입력' : `${p.focusMin}/${p.breakMin}분`}
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[11px] text-muted">{preset.description}</p>

            {selectedMode === 'custom' && (
              <div className="mt-3 grid grid-cols-2 gap-3">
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

            {/* PC 인강 모드 (안 A) */}
            <div className="mt-4 rounded-2xl border border-line bg-slate-50 p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-ink">PC 인강 모드</div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-subink">
                    안 A: 고개 움직임(yaw/pitch) 기준을 완화하고 <b>착석 중심으로 느슨하게</b> 감지해요. 인강을 보며
                    고개를 숙여도 괜찮아요.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={lectureOn}
                  disabled={!rules.lecture_mode_enabled}
                  onClick={handleToggleLecture}
                  className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                    lectureOn ? 'bg-info' : 'bg-slate-300'
                  } disabled:opacity-40`}
                  data-testid="lecture-toggle"
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
                      lectureOn ? 'left-[22px]' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>
              {!rules.lecture_mode_enabled && (
                <p className="mt-1.5 text-[11px] font-medium text-warn-dark">
                  부모님이 ‘규칙·동의’에서 PC 인강 모드를 허용해야 켤 수 있어요.
                </p>
              )}
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5">
                <div className="text-[11px] leading-relaxed text-subink">
                  <b>화면 공유 (선택)</b> · 기본 OFF · 켤 때만 브라우저가 묻고, 끄면 바로 중지돼요.
                </div>
                <button
                  type="button"
                  className={`btn !px-3 !py-1.5 !text-[11px] ${
                    screenShare ? 'bg-info text-white hover:bg-blue-700' : 'bg-white border border-line text-subink'
                  }`}
                  disabled={!lectureOn}
                  onClick={handleToggleShare}
                >
                  {screenShare ? '화면 공유 끄기 (공유 중)' : '화면 공유 켜기'}
                </button>
              </div>
              {shareError && <p className="mt-1.5 text-[11px] font-medium text-danger">{shareError}</p>}
            </div>

            <button type="button" className="btn-primary mt-4 w-full !py-3 !text-base" onClick={handleStart} data-testid="start-study">
              공부 시작
            </button>
            <p className="mt-2 text-center text-[11px] text-muted">
              카메라·AI 신뢰도 감지는 Phase 1.5에서 연결돼요. 지금은 타이머·잠깐 쉬기·결과 인증으로 신뢰도 배지가
              계산돼요.
            </p>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <h2 className="section-title">
                {timer.phase === 'focus' ? '집중 시간' : '쉬는 시간'}
              </h2>
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                <span className="chip bg-slate-100 text-subink">{getTimerPreset(timer.mode).label}</span>
                {timer.planned_focus_sec != null && (
                  <span className="chip bg-slate-100 text-subink">{timer.cycle}번째 집중</span>
                )}
                {timer.lecture_mode && <span className="chip bg-info-soft text-blue-800">PC 인강 모드</span>}
                {timer.screen_share_enabled && <span className="chip bg-info-soft text-blue-800">화면 공유 중</span>}
              </div>
            </div>

            <div className="mt-4 text-center">
              <div
                className={`num text-6xl font-extrabold tracking-tight sm:text-7xl ${
                  timer.phase === 'break' ? 'text-info' : 'text-ink'
                }`}
                data-testid="timer-clock"
              >
                {formatClock(clockSec)}
              </div>
              <div className="mt-1.5 text-xs text-muted">
                {timer.phase === 'break'
                  ? '쉬는 시간이에요. 끝나면 다음 집중이 자동으로 시작돼요.'
                  : timer.running
                    ? '집중 중 · 타이머가 흐르고 있어요'
                    : '잠깐 쉬는 중이에요. 다시 시작하려면 계속하기를 눌러 주세요.'}
              </div>
              {segmentProgress != null && (
                <div className="mx-auto mt-3 h-2.5 max-w-sm overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full ${timer.phase === 'break' ? 'bg-info' : 'bg-okay'}`}
                    style={{ width: `${Math.round(segmentProgress * 100)}%` }}
                  />
                </div>
              )}
              <div className="num mt-2 text-[11px] text-muted">
                총 집중 {formatDuration(Math.floor(getFocusElapsedMs(timer, now) / 1000))}
                {timer.paused_ms > 0 ? ` · 잠깐 쉬기 ${formatDuration(Math.floor(timer.paused_ms / 1000))}` : ''}
              </div>
            </div>

            {timer.phase === 'break' ? (
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button type="button" className="btn-blue !py-3" onClick={() => skipBreak(Date.now())}>
                  쉬는 시간 건너뛰기
                </button>
                <button type="button" className="btn-primary !py-3" onClick={handleFinish} data-testid="finish-study">
                  공부 끝내기
                </button>
              </div>
            ) : timer.running ? (
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className="btn-amber !py-3"
                  onClick={() => {
                    pauseTimer(Date.now());
                    setNow(Date.now());
                  }}
                  data-testid="pause-study"
                >
                  잠깐 쉬기
                </button>
                <button type="button" className="btn-primary !py-3" onClick={handleFinish} data-testid="finish-study">
                  공부 끝내기
                </button>
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className="btn-blue !py-3"
                  onClick={() => {
                    resumeTimer(Date.now());
                    setNow(Date.now());
                  }}
                  data-testid="resume-study"
                >
                  계속하기
                </button>
                <button type="button" className="btn-primary !py-3" onClick={handleFinish} data-testid="finish-study">
                  공부 끝내기
                </button>
              </div>
            )}

            <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-muted">
              <span>진행 중에는 포인트가 적립되지 않아요. 공부를 끝내면 자동 적립돼요.</span>
              <button
                type="button"
                className="shrink-0 font-semibold underline"
                onClick={() => {
                  if (window.confirm('이번 타이머를 취소할까요? 공부 시간은 기록되지 않아요.')) cancelTimer();
                }}
              >
                타이머 취소
              </button>
            </div>
          </>
        )}
      </section>

      {/* AI·센서 역할 안내 */}
      <section className="rounded-2xl border border-line bg-white/70 p-4 text-[11px] leading-relaxed text-subink">
        <div className="text-xs font-bold text-ink">AI·센서는 심판관이 아니에요</div>
        <ul className="mt-1.5 list-disc space-y-1 pl-4">
          <li>세션 종료 시 <b>신뢰도 배지</b>(양호 / 확인 필요)만 보여줘요. 벌점이나 강제 차감은 없어요.</li>
          <li>‘확인 필요’는 부모님 확인 전까지 <b>확인 대기</b>로 적립되고, 억울하면 <b>1줄 이의신청</b>을 할 수 있어요.</li>
          <li>이의신청 중에는 포인트 확정 차감이 보류돼요.</li>
          <li>기존 320px 랜덤 스냅샷은 선택 보조 옵션이고 <b>기본 꺼짐</b>이에요.</li>
        </ul>
      </section>

      {/* 결과 인증 모달 */}
      {state.pendingFinish && <ChildProofModal />}
    </div>
  );
}
