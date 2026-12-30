import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAppState } from '../data/mockStore';
import { AdSlot } from '../components/AdSlot';
import { GongbuyongMascot } from '../components/GongbuyongMascot';
import { PrivacySheet } from '../components/PrivacySheet';
import { computeBalance } from '../lib/points';
import { PRIVACY_COPY } from '../lib/privacyCopy';
import { STUDY_GUIDE_COPY } from '../lib/studyGuide';
import {
  SUBJECTS,
  SUBJECT_STORAGE_KEY,
  getTodaySummary,
  getWeeklyStudy,
  parseSubject,
  type SubjectKey,
} from '../lib/insights';
import { formatDuration, formatNumber, formatWon } from '../lib/format';

function readStoredSubject(): SubjectKey {
  try {
    return parseSubject(typeof localStorage !== 'undefined' ? localStorage.getItem(SUBJECT_STORAGE_KEY) : null);
  } catch {
    return '수학';
  }
}

/**
 * /child — 자녀 홈 (Pickle Showdown 시안)
 * Warm Alabaster + Deep Forest Emerald. 화면당 큰 숫자 하나(오늘 쌓인 용돈),
 * 이번 주 월~일 막대, 과목 선택, 공부 시작하기 CTA 하나.
 */
export function ChildHomePage() {
  const state = useAppState();
  const [subject, setSubject] = useState<SubjectKey>(readStoredSubject);
  const [privacyOpen, setPrivacyOpen] = useState(false);

  const now = new Date();
  const today = getTodaySummary(state.sessions, state.ledger, now);
  const week = getWeeklyStudy(state.sessions, now);
  const balance = computeBalance(state.ledger);

  const selectSubject = (next: SubjectKey) => {
    setSubject(next);
    try {
      localStorage.setItem(SUBJECT_STORAGE_KEY, next);
    } catch {
      // 저장 실패해도 이번 선택은 화면에 남는다
    }
  };

  return (
    <div className="space-y-6">
      {/* 첫 화면 — 오늘 쌓인 용돈 히어로 */}
      <div className="flex min-h-[calc(100dvh-10rem)] flex-col">
        <section className="flex items-start justify-between gap-1" data-testid="home-hero">
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold text-muted">오늘 쌓인 용돈</p>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span
                className="num text-[52px] font-extrabold leading-none tracking-[-0.045em] text-ink"
                data-testid="today-earned"
              >
                {formatNumber(today.earned)}
              </span>
              <span className="text-[26px] font-extrabold tracking-[-0.02em] text-ink">원</span>
            </div>
            <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] font-semibold text-subink">
              <span>
                순공 <span className="num font-bold text-ink">{today.seconds > 0 ? formatDuration(today.seconds) : '0분'}</span>
              </span>
              {today.pending > 0 && (
                <>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-warn-dark" data-testid="today-pending">
                    <span aria-hidden="true" className="h-2 w-2 rounded-full bg-warn" />
                    확인 대기 <span className="num">+{formatWon(today.pending)}</span>
                  </span>
                </>
              )}
            </p>
          </div>
          {/* 우측 오픈 배치 — ~118px 전신 아기 공룡 (카드에 갇히지 않고 canvas 위에 자연스럽게) */}
          <div className="relative shrink-0">
            <span
              aria-hidden="true"
              className="absolute inset-2 rounded-full bg-mint-soft/70 blur-xl"
            />
            <GongbuyongMascot
              variant="avatar"
              className="relative -mr-1 h-[118px] w-[118px]"
              testId="child-home-dino"
              labelled
            />
          </div>
        </section>

        {/* 이번 주 (월~일) */}
        <section className="mt-8 border-t border-line pt-5">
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
                  <span className={`text-[12px] leading-none ${d.isToday ? 'font-bold text-mint-dark' : 'font-semibold text-muted'}`}>
                    {d.label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* 과목 */}
        <section className="mt-7">
          <p className="text-[14px] font-semibold text-muted">과목</p>
          <div className="mt-3 grid grid-cols-4 gap-2" role="group" aria-label="과목 선택">
            {SUBJECTS.map((s) => {
              const active = subject === s;
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={active}
                  onClick={() => selectSubject(s)}
                  data-testid={`subject-${s}`}
                  className={`min-h-[48px] rounded-full border px-2 text-[15px] font-bold transition ${
                    active
                      ? 'pill-active border-transparent shadow-mint'
                      : 'border-line bg-white text-subink hover:bg-slate-50'
                  }`}
                >
                  {s}
                </button>
              );
            })}
          </div>
        </section>

        {/* 카메라 촬영 안내 — 공부 시작 전 짧은 두 줄 (책·노트 구도 · 중단 기준) */}
        <section
          className="mt-7 rounded-2xl border border-line bg-white px-4 py-3.5"
          aria-label={STUDY_GUIDE_COPY.title}
          data-testid="home-study-guide"
        >
          <p className="text-[13px] font-bold text-mint-dark">{STUDY_GUIDE_COPY.title}</p>
          <p className="mt-1.5 text-[13px] font-semibold leading-relaxed text-ink" data-testid="home-guide-framing">
            {STUDY_GUIDE_COPY.framingLine}
          </p>
          <p className="mt-1 text-[13px] font-medium leading-relaxed text-subink" data-testid="home-guide-stop">
            {STUDY_GUIDE_COPY.stopLine}
          </p>
        </section>

        {/* CTA — 한 화면에 하나 */}
        <div className="mt-auto pt-8">
          <Link
            to="/child/study"
            className="cta-emerald relative flex min-h-[60px] w-full items-center justify-center rounded-[20px] px-6 text-[17px] font-extrabold tracking-[-0.01em] shadow-mint transition active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-mint/50"
            data-testid="start-study-link"
          >
            공부 시작하기
            <span
              aria-hidden="true"
              className="absolute right-3.5 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-[18px] font-bold leading-none"
            >
              →
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setPrivacyOpen(true)}
            data-testid="privacy-summary-button"
            className="mt-2.5 w-full py-2 text-center text-[13px] font-medium text-muted hover:text-subink"
          >
            {PRIVACY_COPY.summaryLine}
          </button>
        </div>
      </div>

      {/* 첫 화면 아래 — 보조 정보 */}
      <section className="card card-pad" data-testid="home-balance-summary">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">내 용돈</h2>
          <Link to="/child/wallet" className="text-[14px] font-semibold text-mint-dark">
            내역 ›
          </Link>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-mint-soft px-4 py-3.5">
            <div className="text-[13px] font-semibold text-mint-dark">확정</div>
            <div className="num mt-1.5 text-[22px] font-extrabold leading-none tracking-[-0.02em] text-ink">
              {formatWon(balance.confirmed)}
            </div>
          </div>
          <div className="rounded-2xl bg-slate-50 px-4 py-3.5">
            <div className="text-[13px] font-semibold text-muted">확인 대기</div>
            <div className="num mt-1.5 text-[22px] font-extrabold leading-none tracking-[-0.02em] text-subink">
              {formatWon(balance.pending)}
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

      <AdSlot placement="child-home" />
      <PrivacySheet open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
    </div>
  );
}
