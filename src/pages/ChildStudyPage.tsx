import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  autoFinishExpiredSession,
  dismissAutoFinishedNotice,
  getActiveChildMember,
  getFocusElapsedMs,
  isSessionLiveThisLoad,
  pauseTimer,
  resumeRestoredSession,
  startTimer,
  useAppState,
} from '../data/mockStore';
import { BalanceThreeTier } from '../components/BalanceThreeTier';
import { GongbuyongMascot } from '../components/GongbuyongMascot';
import { QuoteBanner } from '../components/QuoteBanner';
import { SessionCard } from '../components/SessionCard';
import { StudySessionView } from '../components/StudySessionView';
import { StudyGuideSheet } from '../components/StudyGuideSheet';
import { WeeklyStudyChart } from '../components/WeeklyStudyChart';
import { STUDY_GUIDE_COPY } from '../lib/studyGuide';
import { calcCapUsage, computeBalance, getTimerPreset, TIMER_PRESETS } from '../lib/points';
import { capPercent, formatCapProgress } from '../lib/allowancePresets';
import { formatDuration, formatHmsClock, formatNumber, formatWon } from '../lib/format';
import {
  SUBJECTS,
  SUBJECT_STORAGE_KEY,
  getTodaySummary,
  getWeeklyStudy,
  parseSubject,
  type SubjectKey,
} from '../lib/insights';
import { formatStudyRewardRule } from '../lib/studyFocus';
import { formatAutoFinishedNotice, remainingLeaveMs } from '../lib/leaveGuard';
import {
  getNotifyPermission,
  requestNotifyPermission,
  type NotifyPermission,
} from '../lib/leaveNotify';
import { resolveStudyHomeLayout } from '../lib/studyHome';
import { requestDeviceSensorPermissions } from '../lib/useDevicePosture';
import type { TimerMode } from '../types/v18';
import {
  CAMERA_DEVICE_OPTIONS,
  CAMERA_DEVICE_QUESTION,
  cameraDeviceLabel,
  setSelectedCameraDevice,
  useCameraDevice,
  type CameraDeviceKind,
} from '../lib/cameraDevice';

function readSubject(): SubjectKey {
  try {
    return parseSubject(typeof localStorage !== 'undefined' ? localStorage.getItem(SUBJECT_STORAGE_KEY) : null);
  } catch {
    return '수학';
  }
}

/**
 * /child/study — 공부용 (`공부하면 용돈줌`) v2.0.17
 *
 * 첫 화면(스크롤 0, 390×844 · 360×640) 배치:
 *   · 방금 끝난 공부(lastEnded) 카드는 ended_at 이 2시간 이내일 때만 맨 위에 보여 준다.
 *   · 초기 사용자(공부 기록 0건·최근 2시간 이내 완료 세션 없음)에게는 옵시디언 타이머 카드
 *     (과목 칩 + 00:00:00 + `공부 시작`)가 맨 위에 온다 — 그 아래에 용돈 누계 카드.
 *   · 최근 완료 세션이 있으면 방금 끝난 공부 → 용돈 누계 → 타이머 카드 순서.
 * 그 아래(스크롤 아래)로 이번 주 막대 · 촬영 안내 · 타이머 설정 · 내 용돈을 내린다.
 * 공룡 마스코트는 공부하는 모습(mascot-study.png — 안경·펼친 책·노란 연필)이다.
 *
 * `공부 시작` 을 누르면 StudySessionView 로 전환되어 자동으로 전면 셀프캠이 켜지고(후면 전환 가능),
 * 카메라가 집중을 확인하는 동안만 타이머가 흐른다 (미공부·자리 비움·딴짓 → 자동 일시정지).
 */
export function ChildStudyPage() {
  const state = useAppState();
  const timer = state.timer;
  const rules = state.rules;
  const activeChild = getActiveChildMember(state);

  const [subject, setSubject] = useState<SubjectKey>(readSubject);
  const [selectedMode, setSelectedMode] = useState<TimerMode>('25_5');
  const [customFocusMin, setCustomFocusMin] = useState(25);
  const [customBreakMin, setCustomBreakMin] = useState(5);
  const [lectureOn, setLectureOn] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  // v2.0.19 — 이탈 알림 권한 상태(커버 기기: granted / new: default / 거부·미지원). 자동 팝업 없이 한 줄 버튼으로만 요청한다
  const [notifyPerm, setNotifyPerm] = useState<NotifyPermission>(() => getNotifyPermission());
  // v2.0.24 — 뭘로 판정하나요? 공부·운동 공용 기기 선택(아직 안 골랐으면 선택 카드를 먼저 보여 준다)
  const selectedCameraDevice = useCameraDevice();
  const [deviceOptionsOpen, setDeviceOptionsOpen] = useState(false);
  const chooseCameraDevice = (kind: CameraDeviceKind) => {
    setSelectedCameraDevice(kind);
    setDeviceOptionsOpen(false);
  };

  const selectSubject = (next: SubjectKey) => {
    setSubject(next);
    try {
      localStorage.setItem(SUBJECT_STORAGE_KEY, next);
    } catch {
      // 저장 실패해도 이번 선택은 화면에 남는다
    }
  };

  const handleStart = () => {
    // v2.0.24 — 판정 기기를 아직 고르지 않았으면 선택 카드를 먼저 펼쳐 보여 준다
    if (!selectedCameraDevice) {
      setDeviceOptionsOpen(true);
      return;
    }
    const t = Date.now();
    // v2.0.19 — 저장값에서 복원된(10분 미만 이탈) 세션이 있으면 새 세션을 만들지 않고 사용자가 직접 이어 간다
    // (이 탭 전에는 카메라가 열리지 않는다)
    if (timer) {
      resumeRestoredSession(t);
      return;
    }
    // v2.0.16 — iOS 센서 권한은 사용자 탭 안에서만 요청할 수 있어 여기서 조용히 1회 요청한다
    // (안드로이드 크롬·PC 는 권한 API 가 없어 아무 일도 하지 않는다. 거부해도 안전 폴백)
    void requestDeviceSensorPermissions();
    startTimer(
      {
        mode: selectedMode,
        customFocusMin,
        customBreakMin,
        lectureMode: lectureOn && rules.lecture_mode_enabled,
        screenShare: false,
      },
      t,
    );
    // 진입 직후에는 00:00:00 정지 대기 — 카메라가 집중을 확인해야 타이머가 흐른다
    pauseTimer(t);
  };

  const handleEnableNotify = async () => {
    const next = await requestNotifyPermission();
    setNotifyPerm(next);
  };

  // v2.0.19 — 10분 미만 이탈로 복원된 세션이 첫 화면에 머무는 동안에도 10분이 도래하면 그 즉시 자동 반영·종료한다
  useEffect(() => {
    if (!timer || timer.backgrounded_at == null) return;
    const remain = remainingLeaveMs(timer.backgrounded_at, Date.now());
    const id = window.setTimeout(() => {
      autoFinishExpiredSession(Date.now());
    }, remain + 50);
    return () => window.clearTimeout(id);
  }, [timer]);

  // ── 세션 진행 중: 옵시디언 다크 몰입 타이머 + 자동 카메라 ─────────────────
  // v2.0.19 — 이번 페이지 로드에서 사용자가 직접 시작·재개한 '살아 있는' 세션만 카메라 화면을 연다.
  // 앱을 종료했다가 다시 켜면(저장값 복원) 카메라를 자동으로 열지 않고 첫 화면(이 파일 아래 홈)이 먼저 나온다.
  if (timer && isSessionLiveThisLoad()) {
    return <StudySessionView subject={subject} />;
  }

  // ── 시작 전: 라이트 화면 (Alabaster + Forest Emerald) ─────────────────────
  const now = new Date();
  const today = getTodaySummary(state.sessions, state.ledger, now);
  const week = getWeeklyStudy(state.sessions, now);
  const balance = computeBalance(state.ledger);
  const usage = calcCapUsage(state.sessions, now);
  const preset = getTimerPreset(selectedMode);
  const weekPct = capPercent(usage.weekUsed, rules.weekly_cap);
  const monthPct = capPercent(usage.monthUsed, rules.monthly_cap);

  const lastEnded = state.lastEndedSessionId
    ? state.sessions.find((s) => s.id === state.lastEndedSessionId) ?? null
    : null;

  // v2.0.17 — `방금 끝난 공부` 카드는 ended_at 이 2시간 이내일 때만 맨 위에 보여 준다.
  // 그 외(초기 사용자·2시간 지난 기록)에는 카드를 숨기고 어두운 타이머 카드를 맨 위로 올린다.
  const homeLayout = resolveStudyHomeLayout({ lastEnded, sessions: state.sessions }, now.getTime());

  // v2.0.19 — 10분 미만 이탈로 복원된(아직 진행 중인) 세션의 지금까지 공부 시간
  const restoredElapsedSec = timer ? Math.max(0, Math.floor(getFocusElapsedMs(timer, now.getTime()) / 1000)) : 0;
  const autoFinishedNotice = state.autoFinishedNotice ?? null;

  const lastEndedSection = lastEnded && homeLayout.showLastEnded && (
    <section className="space-y-3" data-testid="last-ended-section">
      <h2 className="section-title">방금 끝난 공부</h2>
      <SessionCard session={lastEnded} highlight allowDeleteProof />
    </section>
  );

  /* ① 용돈 누계 카드 — 컴팩트 (첫 화면에 공부 시작까지 한눈에) */
  const earnedSection = (
      <section
        className="card px-4 py-2.5"
        data-testid="study-earned-card"
        aria-label="오늘 쌓인 용돈"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[12px] font-semibold text-muted">오늘 쌓인 용돈</p>
            <div className="mt-0.5 flex items-baseline gap-1">
              <span
                className="num text-[38px] font-extrabold leading-none tracking-[-0.045em] text-ink"
                data-testid="today-earned"
              >
                {formatNumber(today.earned)}
              </span>
              <span className="text-[19px] font-extrabold tracking-[-0.02em] text-ink">원</span>
            </div>
            <p className="mt-1 text-[12px] font-semibold leading-snug text-subink" data-testid="reward-rule">
              {formatStudyRewardRule(rules.rate_per_hour)}
            </p>
            {today.pending > 0 && (
              <p
                className="mt-0.5 inline-flex items-center gap-1.5 text-[12px] font-semibold leading-snug text-warn-dark"
                data-testid="today-pending"
              >
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-warn" />
                확인 대기 <span className="num">+{formatWon(today.pending)}</span>
              </p>
            )}
          </div>
          <div className="relative shrink-0">
            <span aria-hidden="true" className="absolute inset-2 rounded-full bg-mint-soft/70 blur-xl" />
            <GongbuyongMascot
              variant="study"
              className="relative -mr-1 h-[60px] w-[60px]"
              testId="study-dino"
              labelled
            />
          </div>
        </div>
      </section>
  );

  /* ② 옵시디언 타이머 카드 — 과목 칩 + 00:00:00 정지 대기 + 공부 시작
      v2.0.11: 따로 떠 있던 과목 칩을 카드 안으로 넣어 첫 화면을 더 단단하게 묶는다
      v2.0.17: 초기 사용자·최근 2시간 이내 완료 세션이 없으면 이 카드가 화면 맨 위에 온다 */
  const timerSection = (
      <section
        className="rounded-[22px] border border-[#1B2823] bg-[#0D1110] px-4 py-3 text-[#F2F5F3] shadow-card"
        data-testid="study-timer-card"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-bold text-[#7E938A]">공부 타이머</span>
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-[#24332D] bg-[#131B18] px-3 py-1 text-[11px] font-bold leading-none text-[#93A69D]"
            data-testid="idle-status-chip"
          >
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#5C8A79]" />
            대기 중
          </span>
        </div>

        {/* 과목 칩 — 수학 / 영어 / 국어 / 자율 (어두운 카드 안 슬림 칩) */}
        <div className="mt-2.5" role="group" aria-label="과목 선택" data-testid="subject-picker">
          <div className="grid grid-cols-4 gap-1.5">
            {SUBJECTS.map((s) => {
              const active = subject === s;
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={active}
                  onClick={() => selectSubject(s)}
                  data-testid={`subject-${s}`}
                  className={`min-h-[34px] rounded-full border px-2 py-1 text-[13px] font-bold leading-none transition active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399] ${
                    active
                      ? 'border-transparent bg-[#0B6B50] text-white'
                      : 'border-white/10 bg-white/10 text-white/80 hover:bg-white/15'
                  }`}
                >
                  {s}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-1.5 text-center">
          <div
            className="num text-[46px] font-extrabold leading-none tracking-[-0.03em] text-[#F2F5F3]"
            data-testid="study-idle-clock"
          >
            {formatHmsClock(0)}
          </div>
        </div>

        {/* v2.0.24 — 뭘로 판정하나요? 기기 선택 카드 (공부·운동 공용, localStorage 저장) */}
        <div className="mt-2.5" data-testid="prestart-camera-device">
          {selectedCameraDevice && !deviceOptionsOpen ? (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#24332D] bg-[#131B18] px-3.5 py-2.5">
              <span className="min-w-0 truncate text-[13px] font-bold text-[#93A69D]" data-testid="prestart-camera-device-current">
                판정 · <span className="text-[#34D399]">{cameraDeviceLabel(selectedCameraDevice)}</span>
              </span>
              <button
                type="button"
                onClick={() => setDeviceOptionsOpen(true)}
                data-testid="prestart-camera-device-change"
                className="min-h-[36px] shrink-0 rounded-full border border-[#2A3A34] px-3 text-[12px] font-bold leading-none text-[#E7EEEB] transition hover:bg-[#16211D] active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
              >
                변경
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-[#1F4A3B] bg-[#10241D] p-3" data-testid="prestart-camera-device-card">
              <p className="text-[17px] font-extrabold tracking-[-0.02em] text-[#F2F5F3]" data-testid="camera-device-question-inline">
                {CAMERA_DEVICE_QUESTION}
              </p>
              <div className="mt-2.5 grid gap-2">
                {CAMERA_DEVICE_OPTIONS.map((option) => {
                  const active = selectedCameraDevice === option.kind;
                  return (
                    <button
                      key={option.kind}
                      type="button"
                      onClick={() => chooseCameraDevice(option.kind)}
                      data-testid={`camera-device-option-${option.kind}`}
                      aria-pressed={active}
                      className={`flex min-h-[48px] items-center justify-between rounded-[14px] border px-4 text-left text-[16px] font-extrabold transition active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399] ${
                        active
                          ? 'border-[#34D399] bg-[#0B6B50] text-white'
                          : 'border-[#2A3A34] bg-[#131B18] text-[#F2F5F3] hover:border-[#3C544B]'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleStart}
          data-testid="start-study"
          className="mt-2 flex min-h-[58px] w-full items-center justify-center rounded-[18px] bg-[#0E7C5F] px-6 text-[19px] font-extrabold tracking-[-0.01em] text-white shadow-[0_12px_28px_rgba(11,107,80,0.35)] transition hover:bg-[#0B6B50] active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
        >
          {timer ? '이어서 공부하기' : '공부 시작'}
        </button>
        {/* v2.0.19 — 잠시 나가면 OS 알림(공부중이에요~!!)을 띄우기 위한 한 줄 알림 설정. 권한 팝업은 이 버튼을 눌렀을 때만 뜬다 */}
        <div className="mt-2 flex items-center justify-between gap-2 px-1">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold leading-none text-[#7E938A]">
            <span aria-hidden="true">🔔</span>
            잠깐 나가면 알림
          </span>
          {notifyPerm === 'granted' ? (
            <span data-testid="leave-notify-on" className="text-[11px] font-bold leading-none text-[#34D399]">
              켜짐
            </span>
          ) : notifyPerm === 'default' ? (
            <button
              type="button"
              onClick={() => void handleEnableNotify()}
              data-testid="leave-notify-toggle"
              className="rounded-full border border-[#24332D] bg-[#131B18] px-2.5 py-1 text-[11px] font-bold leading-none text-[#93A69D] transition hover:text-white active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
            >
              알림 켜기
            </button>
          ) : (
            <span data-testid="leave-notify-off" className="text-[11px] font-semibold leading-none text-[#5C8A79]">
              꺼짐
            </span>
          )}
        </div>
      </section>
  );

  return (
    <div className="space-y-2.5">
      {/* v2.0.19 — 방금 10분 이탈로 자동 반영된 세션 한 줄 배너(팝업/모달 없음) */}
      {autoFinishedNotice && (
        <div
          role="status"
          data-testid="auto-finished-banner"
          className="flex items-center justify-between gap-2 rounded-2xl bg-mint-pale px-4 py-2.5"
        >
          <p className="text-[13px] font-bold leading-snug text-mint-dark">
            {formatAutoFinishedNotice(autoFinishedNotice.activeSeconds)}
          </p>
          <button
            type="button"
            onClick={() => dismissAutoFinishedNotice()}
            aria-label="알림 닫기"
            data-testid="auto-finished-dismiss"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[14px] font-bold text-mint-dark transition hover:bg-white/70 active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
          >
            ✕
          </button>
        </div>
      )}

      {/* v2.0.19 — 10분 미만 이탈로 남아 있는 세션: 카메라를 자동으로 열지 않고, 사용자가 누를 때만 이어 간다 */}
      {timer && (
        <div
          role="status"
          data-testid="resume-session-banner"
          className="flex items-center justify-between gap-3 rounded-2xl border border-mint-line bg-mint-pale px-4 py-3"
        >
          <div className="min-w-0">
            <p className="text-[13px] font-bold leading-tight text-ink">공부를 잠시 멈췄어요</p>
            <p className="mt-0.5 text-[12px] font-semibold leading-tight text-subink">
              지금까지 {formatDuration(restoredElapsedSec)} · 이어서 할 수 있어요
            </p>
          </div>
          <button
            type="button"
            onClick={() => resumeRestoredSession(Date.now())}
            data-testid="resume-session"
            className="shrink-0 rounded-full bg-[#0B6B50] px-4 py-2 text-[13px] font-extrabold leading-none text-white transition hover:bg-[#08543F] active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
          >
            이어서 공부하기
          </button>
        </div>
      )}

      {/* v2.0.22 — 공부 시작 전·끝난 뒤 홈 카드에 핫 한 줄 글귀 (진입·세션 종료 시 로테이션, ❤️ 좋아요) */}
      <QuoteBanner
        audience="child"
        ownerId={activeChild.id}
        rotateKey={`${state.lastEndedSessionId ?? 'home'}:${state.sessions.length}`}
        testId="quote-banner-child"
      />

      {homeLayout.order.map((block) => (
        <Fragment key={block}>
          {block === 'lastEnded' ? lastEndedSection : block === 'earned' ? earnedSection : timerSection}
        </Fragment>
      ))}

      {/* ↓ 스크롤 아래 — 이번 주 막대 (v2.0.12: 다크모드 고대비 차트 토큰 적용) */}
      <section className="card card-pad" data-testid="study-week-card">
        <WeeklyStudyChart week={week} />
      </section>

      {/* ↓ 스크롤 아래 — 책·노트 촬영 안내 (짧게) — 탭하면 추천 자세 예시 시트가 열린다 */}
      <section
        className="rounded-2xl border border-line bg-white px-4 py-3.5"
        aria-label={STUDY_GUIDE_COPY.title}
        data-testid="home-study-guide"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[13px] font-bold text-mint-dark">{STUDY_GUIDE_COPY.title}</p>
            <p className="mt-1.5 text-[13px] font-semibold leading-relaxed text-ink" data-testid="home-guide-framing">
              {STUDY_GUIDE_COPY.framingLine}
            </p>
            <p className="mt-1 text-[13px] font-bold text-mint-dark" data-testid="home-guide-posture">
              {STUDY_GUIDE_COPY.postureAngle}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            data-testid="home-study-guide-open"
            aria-label={`${STUDY_GUIDE_COPY.title} · ${STUDY_GUIDE_COPY.postureTitle} 보기`}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-white text-mint-dark transition hover:bg-mint-soft active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>
        </div>
      </section>

      {/* ↓ 스크롤 아래 — 타이머 설정 (모드 · PC 인강) */}
      <section className="card card-pad" data-testid="timer-settings-card">
        <div className="flex items-center justify-between gap-3">
          <h2 className="section-title">타이머 설정</h2>
          <span className="text-[13px] font-semibold text-muted">
            {selectedMode === 'free'
              ? '시간 제한 없이 계속 쌓여요'
              : selectedMode === 'custom'
                ? `집중 ${customFocusMin}분 · 쉬기 ${customBreakMin}분`
                : `${preset.focusMin}분 집중 · ${preset.breakMin}분 쉬기`}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-5 gap-2" role="group" aria-label="타이머 모드">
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
            onClick={() => setLectureOn((v) => !v)}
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
        {!rules.lecture_mode_enabled && (
          <p className="mt-2 px-1 text-[13px] font-medium text-warn-dark">부모님이 꺼 두었어요.</p>
        )}
      </section>

      {/* ↓ 스크롤 아래 — 내 용돈 + 최근 기록 */}
      <section className="card card-pad" data-testid="study-balance-card">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">내 용돈</h2>
          <Link to="/child/wallet" className="text-[14px] font-semibold text-mint-dark">
            내역 ›
          </Link>
        </div>
        <div className="mt-4">
          <BalanceThreeTier variant="compact" confirmed={balance.confirmed} pending={balance.pending} />
        </div>
        <div className="mt-5 space-y-4">
          <div>
            <div className="flex items-baseline justify-between text-[13px] font-semibold text-subink">
              <span>이번 주 한도</span>
              <span className="num">
                {formatCapProgress(usage.weekUsed, rules.weekly_cap)}
              </span>
            </div>
            <div className="meter-track mt-2 h-2 overflow-hidden rounded-full">
              <div className="meter-fill h-full rounded-full" style={{ width: `${weekPct}%` }} />
            </div>
          </div>
          <div>
            <div className="flex items-baseline justify-between text-[13px] font-semibold text-subink">
              <span>이번 달 한도</span>
              <span className="num">
                {formatCapProgress(usage.monthUsed, rules.monthly_cap)}
              </span>
            </div>
            <div className="meter-track mt-2 h-2 overflow-hidden rounded-full">
              <div className="meter-fill-alt h-full rounded-full" style={{ width: `${monthPct}%` }} />
            </div>
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between gap-2 text-[13px] font-medium text-muted">
          <Link to="/child/records" className="py-1 font-semibold text-mint-dark">
            최근 공부 기록 보기 ›
          </Link>
          <span>송금 완료 {formatWon(balance.paidOut)}</span>
        </div>
      </section>

      <StudyGuideSheet open={guideOpen} onClose={() => setGuideOpen(false)} tone="light" />
    </div>
  );
}
