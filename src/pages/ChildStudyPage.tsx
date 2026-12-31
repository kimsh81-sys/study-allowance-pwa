import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  pauseTimer,
  startTimer,
  useAppState,
} from '../data/mockStore';
import { BalanceThreeTier } from '../components/BalanceThreeTier';
import { GongbuyongMascot } from '../components/GongbuyongMascot';
import { SessionCard } from '../components/SessionCard';
import { StudySessionView } from '../components/StudySessionView';
import { StudyGuideSheet } from '../components/StudyGuideSheet';
import { STUDY_GUIDE_COPY } from '../lib/studyGuide';
import { calcCapUsage, computeBalance, getTimerPreset, TIMER_PRESETS } from '../lib/points';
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
import type { TimerMode } from '../types/v18';

function readSubject(): SubjectKey {
  try {
    return parseSubject(typeof localStorage !== 'undefined' ? localStorage.getItem(SUBJECT_STORAGE_KEY) : null);
  } catch {
    return '수학';
  }
}

/**
 * /child/study — 공부용 (`공부하면 용돈줌`) v2.0.11
 *
 * 첫 화면(스크롤 0, 390×844) 위에서 아래로:
 *   ① 용돈 누계 카드 — 오늘 쌓인 용돈 큰 금액 + 규칙 기반 보상 한 줄 + 확인 대기
 *   ② 옵시디언 타이머 카드 — 헤더(`공부 타이머` + `대기 중`) 아래 과목 칩(수학/영어/국어/자율),
 *      00:00:00 정지 대기 + 큼직한 `공부 시작` 버튼 (v2.0.11: 따로 떠 있던 과목 칩을 카드 안으로 이동)
 * 그 아래(스크롤 아래)로 이번 주 막대 · 촬영 안내 · 타이머 설정 · 내 용돈을 내린다.
 *
 * `공부 시작` 을 누르면 StudySessionView 로 전환되어 자동으로 전면 셀프캠이 켜지고(후면 전환 가능),
 * 카메라가 집중을 확인하는 동안만 타이머가 흐른다 (미공부·자리 비움·딴짓 → 자동 일시정지).
 */
export function ChildStudyPage() {
  const state = useAppState();
  const timer = state.timer;
  const rules = state.rules;

  const [subject, setSubject] = useState<SubjectKey>(readSubject);
  const [selectedMode, setSelectedMode] = useState<TimerMode>('25_5');
  const [customFocusMin, setCustomFocusMin] = useState(25);
  const [customBreakMin, setCustomBreakMin] = useState(5);
  const [lectureOn, setLectureOn] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const selectSubject = (next: SubjectKey) => {
    setSubject(next);
    try {
      localStorage.setItem(SUBJECT_STORAGE_KEY, next);
    } catch {
      // 저장 실패해도 이번 선택은 화면에 남는다
    }
  };

  const handleStart = () => {
    const t = Date.now();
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

  // ── 세션 진행 중: 옵시디언 다크 몰입 타이머 + 자동 카메라 ─────────────────
  if (timer) {
    return <StudySessionView subject={subject} />;
  }

  // ── 시작 전: 라이트 화면 (Alabaster + Forest Emerald) ─────────────────────
  const now = new Date();
  const today = getTodaySummary(state.sessions, state.ledger, now);
  const week = getWeeklyStudy(state.sessions, now);
  const balance = computeBalance(state.ledger);
  const usage = calcCapUsage(state.sessions, now);
  const preset = getTimerPreset(selectedMode);
  const weekPct = rules.weekly_cap > 0 ? Math.min(100, Math.round((usage.weekUsed / rules.weekly_cap) * 100)) : 100;
  const monthPct =
    rules.monthly_cap > 0 ? Math.min(100, Math.round((usage.monthUsed / rules.monthly_cap) * 100)) : 100;

  const lastEnded = state.lastEndedSessionId
    ? state.sessions.find((s) => s.id === state.lastEndedSessionId) ?? null
    : null;

  return (
    <div className="space-y-2.5">
      {/* 세션 종료 직후 — 방금 끝난 공부 (v2.0.10: 공부용 첫 화면의 운동 유도 배너는 제거) */}
      {lastEnded && (
        <section className="space-y-3">
          <h2 className="section-title">방금 끝난 공부</h2>
          <SessionCard session={lastEnded} highlight allowDeleteProof />
        </section>
      )}

      {/* ① 용돈 누계 카드 — 컴팩트 (360×640 첫 화면에 공부 시작까지 한눈에) */}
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
              variant="avatar"
              className="relative -mr-1 h-[60px] w-[60px]"
              testId="study-dino"
              labelled
            />
          </div>
        </div>
      </section>

      {/* ② 옵시디언 타이머 카드 — 상단 헤더 바로 아래 과목 칩 + 00:00:00 정지 대기 + 공부 시작
          v2.0.11: 따로 떠 있던 과목 칩을 카드 안으로 넣어 첫 화면을 더 단단하게 묶는다 */}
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
        <button
          type="button"
          onClick={handleStart}
          data-testid="start-study"
          className="mt-2 flex min-h-[58px] w-full items-center justify-center rounded-[18px] bg-[#0E7C5F] px-6 text-[19px] font-extrabold tracking-[-0.01em] text-white shadow-[0_12px_28px_rgba(11,107,80,0.35)] transition hover:bg-[#0B6B50] active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#34D399]"
        >
          공부 시작
        </button>
      </section>

      {/* ↓ 스크롤 아래 — 이번 주 막대 */}
      <section className="card card-pad" data-testid="study-week-card">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[14px] font-semibold text-muted">이번 주</span>
          <span className="num text-[18px] font-extrabold tracking-[-0.02em] text-ink">
            {week.totalSeconds > 0 ? formatDuration(week.totalSeconds) : '0분'}
          </span>
        </div>
        <div className="mt-4 grid grid-cols-7 items-end gap-2" role="img" aria-label="이번 주 요일별 순공 시간">
          {week.days.map((d) => {
            const height = d.seconds > 0 ? Math.max(10, Math.round((d.seconds / week.maxSeconds) * 78)) : 4;
            return (
              <div key={d.dateKey} className="flex flex-col items-center gap-2">
                <div className="flex h-[82px] w-full items-end justify-center">
                  <div
                    className={`w-[22px] rounded-[7px] ${
                      d.isToday ? 'bg-mint' : d.seconds > 0 ? 'bg-slate-200' : 'bg-slate-100'
                    }`}
                    style={{ height: `${height}px` }}
                  />
                </div>
                <span
                  className={`text-[12px] leading-none ${
                    d.isToday ? 'font-bold text-mint-dark' : 'font-semibold text-muted'
                  }`}
                >
                  {d.label}
                </span>
              </div>
            );
          })}
        </div>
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
