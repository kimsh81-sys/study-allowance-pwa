import { useEffect, useRef, useState } from 'react';
import {
  createInvite,
  setConsent,
  setParentPin,
  updateRules,
  useAppState,
} from '../data/mockStore';
import { AdSlot } from '../components/AdSlot';
import { PrivacySheet } from '../components/PrivacySheet';
import { PromiseListCard } from '../components/PromiseListCard';
import { QuoteBanner } from '../components/QuoteBanner';
import { RuleHistoryList } from '../components/RuleHistoryList';
import { SquatRewardSettingCard } from '../components/SquatRewardSettingCard';
import { formatKoreanDateTime, formatNumber, formatWon } from '../lib/format';
import { PRIVACY_COPY, SNAPSHOT_RETENTION_DAYS } from '../lib/privacyCopy';
import {
  CAP_SECTION_LABEL,
  DEFAULT_GRADE_BAND_ID,
  GRADE_BANDS,
  GRADE_BAND_STORAGE_KEY,
  GRADE_GUIDE_NOTE,
  MONTHLY_CAP_CHIPS,
  RATE_MAX,
  RATE_MIN,
  RATE_STEP,
  WEEKLY_CAP_CHIPS,
  clampCap,
  clampRatePerHour,
  formatCapState,
  formatPerMinuteLine,
  getGradeBand,
  gradeGuideLine,
  isCapUnlimited,
  isGradeBandId,
  stepRatePerHour,
  type GradeBandId,
} from '../lib/allowancePresets';
import type { PayoutCycle } from '../types/v18';

/** 저장된 학년 선택을 읽는다(없으면 중등 기본) */
function readGradeBand(): GradeBandId {
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(GRADE_BAND_STORAGE_KEY) : null;
    return isGradeBandId(saved) ? saved : DEFAULT_GRADE_BAND_ID;
  } catch {
    return DEFAULT_GRADE_BAND_ID;
  }
}

function Toggle({
  checked,
  onChange,
  disabled,
  label,
  testId,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label: string;
  testId?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition ${checked ? 'bg-mint' : 'bg-slate-300'} disabled:opacity-40`}
      data-testid={testId}
    >
      <span
        className={`switch-knob absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${
          checked ? 'left-[26px]' : 'left-1'
        }`}
      />
    </button>
  );
}

/** /parent/rules — 규칙 · 동의 */
export function ParentRulesPage() {
  const state = useAppState();
  const rules = state.rules;
  const child = state.members.find((m) => m.role === 'child');
  const parent = state.members.find((m) => m.role === 'parent');

  const [gradeBandId, setGradeBandId] = useState<GradeBandId>(readGradeBand);
  const [ratePerHour, setRatePerHour] = useState(rules.rate_per_hour);
  const [rateDraft, setRateDraft] = useState(String(rules.rate_per_hour));
  const [weeklyCap, setWeeklyCap] = useState(rules.weekly_cap);
  const [monthlyCap, setMonthlyCap] = useState(rules.monthly_cap);
  const [payoutCycle, setPayoutCycle] = useState<PayoutCycle>(rules.payout_cycle);
  const [lectureEnabled, setLectureEnabled] = useState(rules.lecture_mode_enabled);
  const [snapshotEnabled, setSnapshotEnabled] = useState(rules.optional_snapshot_enabled);
  const [saveMsg, setSaveMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [rateNote, setRateNote] = useState<string | null>(null);
  const [capsOpen, setCapsOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);

  const [newPin, setNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState<string | null>(null);
  const [createdInvite, setCreatedInvite] = useState<{ code: string; role: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // v2.0.14 — 시간당 용돈은 칩·±100원·직접 입력이 바뀌면 곧바로 rules.rate_per_hour 로 저장한다(연타는 350ms 묶음).
  const rateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ratePending = useRef<number | null>(null);
  const parentNameRef = useRef(parent?.display_name ?? '부모님');
  parentNameRef.current = parent?.display_name ?? '부모님';
  const prevRulesRef = useRef(rules);

  const commitRate = (value: number) => {
    try {
      updateRules({ rate_per_hour: value }, parentNameRef.current, new Date());
      setSaveMsg(null);
      setRateNote('학생 화면에 반영됐어요');
    } catch (err) {
      setRateNote(null);
      setSaveMsg({ tone: 'err', text: err instanceof Error ? err.message : '시간당 용돈을 저장하지 못했어요.' });
    }
  };

  const scheduleRateCommit = (next: number) => {
    ratePending.current = next;
    if (rateTimer.current) clearTimeout(rateTimer.current);
    rateTimer.current = setTimeout(() => {
      rateTimer.current = null;
      const pending = ratePending.current;
      ratePending.current = null;
      if (pending !== null) commitRate(pending);
    }, 350);
  };

  const applyRate = (raw: number) => {
    const next = clampRatePerHour(raw);
    setRatePerHour(next);
    setRateDraft(String(next));
    scheduleRateCommit(next);
  };

  const handleRateInput = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 6);
    setRateDraft(digits);
    if (digits === '') return;
    const next = clampRatePerHour(Number(digits));
    setRatePerHour(next);
    scheduleRateCommit(next);
  };

  const chooseGradeBand = (id: GradeBandId) => {
    setGradeBandId(id);
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(GRADE_BAND_STORAGE_KEY, id);
    } catch {
      // 저장 실패는 무시 — 이번 화면에서는 선택이 유지된다
    }
  };

  // 규칙 값이 실제로 바뀐 항목만 초안에 반영한다 — 시간당 용돈 자동 저장이 다른 입력 중인 상한을 덮어쓰지 않게
  useEffect(() => {
    const prev = prevRulesRef.current;
    prevRulesRef.current = rules;
    if (rules.rate_per_hour !== prev.rate_per_hour && ratePending.current === null) {
      setRatePerHour(rules.rate_per_hour);
      setRateDraft(String(rules.rate_per_hour));
    }
    if (rules.weekly_cap !== prev.weekly_cap) setWeeklyCap(rules.weekly_cap);
    if (rules.monthly_cap !== prev.monthly_cap) setMonthlyCap(rules.monthly_cap);
    if (rules.payout_cycle !== prev.payout_cycle) setPayoutCycle(rules.payout_cycle);
    if (rules.lecture_mode_enabled !== prev.lecture_mode_enabled) setLectureEnabled(rules.lecture_mode_enabled);
    if (rules.optional_snapshot_enabled !== prev.optional_snapshot_enabled) {
      setSnapshotEnabled(rules.optional_snapshot_enabled);
    }
  }, [rules]);

  // 화면을 떠나기 전에 아직 묶음 대기 중인 시간당 용돈 변경을 흘려보내지 않는다
  useEffect(() => {
    return () => {
      if (rateTimer.current) {
        clearTimeout(rateTimer.current);
        rateTimer.current = null;
        const pending = ratePending.current;
        ratePending.current = null;
        if (pending !== null) {
          try {
            updateRules({ rate_per_hour: pending }, parentNameRef.current, new Date());
          } catch {
            // 무시
          }
        }
      }
    };
  }, []);

  useEffect(() => {
    if (!rateNote) return;
    const t = setTimeout(() => setRateNote(null), 1800);
    return () => clearTimeout(t);
  }, [rateNote]);

  const dirty =
    ratePerHour !== rules.rate_per_hour ||
    weeklyCap !== rules.weekly_cap ||
    monthlyCap !== rules.monthly_cap ||
    payoutCycle !== rules.payout_cycle ||
    lectureEnabled !== rules.lecture_mode_enabled ||
    snapshotEnabled !== rules.optional_snapshot_enabled;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (rateTimer.current) {
      clearTimeout(rateTimer.current);
      rateTimer.current = null;
    }
    ratePending.current = null;
    try {
      updateRules(
        {
          rate_per_hour: Math.round(clampRatePerHour(ratePerHour)),
          weekly_cap: clampCap(weeklyCap),
          monthly_cap: clampCap(monthlyCap),
          payout_cycle: payoutCycle,
          lecture_mode_enabled: lectureEnabled,
          optional_snapshot_enabled: snapshotEnabled,
          proof_retention_days: SNAPSHOT_RETENTION_DAYS,
          snapshot_retention_days: SNAPSHOT_RETENTION_DAYS,
        },
        parent?.display_name ?? '부모님',
        new Date(),
      );
      setSaveMsg({ tone: 'ok', text: '저장했어요' });
    } catch (err) {
      setSaveMsg({ tone: 'err', text: err instanceof Error ? err.message : '저장하지 못했어요.' });
    }
  };

  const gradeBand = getGradeBand(gradeBandId);
  const capStateText = formatCapState(weeklyCap, monthlyCap);
  const capsUnlimited = isCapUnlimited(weeklyCap) && isCapUnlimited(monthlyCap);

  const consentOf = (kind: 'guardian_under14' | 'child_notice_self' | 'child_collection_pause') =>
    state.consents.find((c) => c.kind === kind);

  const guardian = consentOf('guardian_under14');
  const childNotice = consentOf('child_notice_self');

  const handleCopy = async (code: string) => {
    try {
      await navigator.clipboard?.writeText(code);
    } catch {
      // ignore
    }
    setCopiedCode(code);
    window.setTimeout(() => setCopiedCode(null), 1600);
  };

  const activeInvites = state.invites.filter((i) => !i.used_at && new Date(i.expires_at).getTime() > Date.now());

  const handlePinChange = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setParentPin(newPin);
      setNewPin('');
      setPinMsg('PIN 변경 완료');
    } catch (err) {
      setPinMsg(err instanceof Error ? err.message : 'PIN을 바꾸지 못했어요.');
    }
  };

  return (
    <div className="space-y-5">
      <section>
        <p className="text-[13px] font-bold text-mint-dark">부모님 설정</p>
        <h1 className="hero-title mt-1.5 text-[28px]">규칙 · 동의</h1>
      </section>

      {/* v2.0.25 — 주요 탭 공통 명언 배너 (정산서와 같은 부모용 풀) */}
      <QuoteBanner audience="parent" ownerId={parent?.id ?? 'parent'} testId="quote-banner-parent-rules" />

      <form className="card card-pad space-y-5" onSubmit={handleSave}>
        <h2 className="section-title">용돈 규칙</h2>

        {/* v2.0.14 — ① 학년 선택 + 그 학년 권장 평균 시간당 용돈 안내 */}
        <div data-testid="grade-band-section">
          <span className="label">학생 학년</span>
          <div className="grid grid-cols-4 gap-2" role="group" aria-label="학생 학년">
            {GRADE_BANDS.map((band) => {
              const active = gradeBandId === band.id;
              return (
                <button
                  key={band.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => chooseGradeBand(band.id)}
                  data-testid={`grade-band-${band.id}`}
                  className={`flex min-h-[56px] flex-col items-center justify-center rounded-2xl border-2 px-1 text-[14px] font-bold leading-tight transition ${
                    active
                      ? 'pill-active border-transparent shadow-mint'
                      : 'border-line bg-white text-subink hover:bg-slate-50'
                  }`}
                >
                  <span>{band.label}</span>
                  <span className={`num mt-0.5 text-[11px] font-semibold ${active ? 'opacity-80' : 'text-muted'}`}>
                    {band.grades}
                  </span>
                </button>
              );
            })}
          </div>
          <div
            className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-mint-pale px-4 py-3"
            data-testid="grade-guide-line"
          >
            <div className="min-w-0">
              <p className="text-[14px] font-bold leading-snug text-mint-dark">{gradeGuideLine(gradeBandId)}</p>
              <p className="mt-0.5 text-[12px] font-medium text-muted">
                {GRADE_GUIDE_NOTE} · 아이마다 다를 수 있어요
              </p>
            </div>
            <button
              type="button"
              onClick={() => applyRate(gradeBand.avgPerHour)}
              disabled={ratePerHour === gradeBand.avgPerHour}
              className="btn-ghost shrink-0 !min-h-[44px] !px-3.5 !py-2 !text-[13px]"
              data-testid="grade-apply-avg"
            >
              {ratePerHour === gradeBand.avgPerHour ? '적용됨' : '적용'}
            </button>
          </div>
        </div>

        {/* v2.0.14 — ② 시간당 용돈: 큰 금액 · 1분마다 · ±100원 · 직접 입력 · 추천 칩 */}
        <div className="border-t border-line pt-5" data-testid="rate-section">
          <span className="label">시간당 용돈</span>
          <div className="rounded-3xl bg-slate-50 px-4 py-5 text-center">
            <div className="flex items-baseline justify-center gap-1.5">
              <span
                className="num text-[40px] font-extrabold leading-none tracking-[-0.04em] text-ink"
                data-testid="rate-headline"
              >
                {formatNumber(ratePerHour)}
              </span>
              <span className="text-[18px] font-extrabold text-ink">원</span>
              <span className="text-[14px] font-bold text-muted">/ 시간</span>
            </div>
            <p className="num mt-2 text-[13px] font-semibold text-mint-dark" data-testid="rate-per-minute">
              {formatPerMinuteLine(ratePerHour)}
            </p>
          </div>

          <div className="mt-3 flex items-stretch gap-2">
            <button
              type="button"
              onClick={() => applyRate(stepRatePerHour(ratePerHour, -1))}
              disabled={ratePerHour <= RATE_MIN}
              aria-label={`${RATE_STEP}원 내리기`}
              className="btn-ghost min-h-[56px] shrink-0 !px-3.5 !text-[15px]"
              data-testid="rate-step-down"
            >
              −{RATE_STEP}원
            </button>
            <div className="flex min-h-[56px] min-w-0 flex-1 items-center justify-center gap-1 rounded-2xl border border-line bg-white px-3 focus-within:border-mint focus-within:ring-2 focus-within:ring-mint/30">
              <input
                id="rate-per-hour"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                aria-label="시간당 용돈 직접 입력"
                className="num w-full min-w-0 border-0 bg-transparent p-0 text-center text-[20px] font-extrabold text-ink focus:outline-none"
                value={rateDraft}
                maxLength={6}
                onChange={(e) => handleRateInput(e.target.value)}
                onBlur={() => setRateDraft(String(ratePerHour))}
                data-testid="rate-input"
              />
              <span className="shrink-0 text-[14px] font-bold text-subink">원</span>
            </div>
            <button
              type="button"
              onClick={() => applyRate(stepRatePerHour(ratePerHour, 1))}
              disabled={ratePerHour >= RATE_MAX}
              aria-label={`${RATE_STEP}원 올리기`}
              className="btn-ghost min-h-[56px] shrink-0 !px-3.5 !text-[15px]"
              data-testid="rate-step-up"
            >
              +{RATE_STEP}원
            </button>
          </div>

          <div className="mt-3 grid grid-cols-4 gap-1.5" role="group" aria-label="추천 금액">
            {gradeBand.quickChips.map((chip) => {
              const active = ratePerHour === chip;
              return (
                <button
                  key={chip}
                  type="button"
                  aria-pressed={active}
                  onClick={() => applyRate(chip)}
                  data-testid={`rate-chip-${chip}`}
                  className={`num min-h-[48px] rounded-full border px-1 text-[13px] font-bold transition ${
                    active
                      ? 'pill-active border-transparent shadow-mint'
                      : 'border-line bg-white text-subink hover:bg-slate-50'
                  }`}
                >
                  {chip.toLocaleString('ko-KR')}원
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[12px] font-medium text-muted" data-testid="rate-applied-note">
            {rateNote ?? `${gradeBand.label} 추천 금액 · 탭하면 바로 반영돼요`}
          </p>
        </div>

        <div>
          <span className="label">송금 주기</span>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setPayoutCycle('weekly')}
              className={`min-h-[52px] rounded-2xl border-2 text-[15px] font-bold transition ${
                payoutCycle === 'weekly'
                  ? 'border-mint bg-mint-pale text-mint-dark'
                  : 'border-line bg-white text-subink'
              }`}
              data-testid="cycle-weekly"
            >
              주 1회
            </button>
            <button
              type="button"
              onClick={() => setPayoutCycle('daily')}
              className={`min-h-[52px] rounded-2xl border-2 text-[15px] font-bold transition ${
                payoutCycle === 'daily'
                  ? 'border-mint bg-mint-pale text-mint-dark'
                  : 'border-line bg-white text-subink'
              }`}
              data-testid="cycle-daily"
            >
              매일
            </button>
          </div>
        </div>

        <div className="space-y-3 border-t border-line pt-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[15px] font-bold text-ink">PC 인강 모드</div>
              <div className="mt-0.5 text-[13px] font-medium text-muted">고개 움직임 완화</div>
            </div>
            <Toggle checked={lectureEnabled} onChange={setLectureEnabled} label="PC 인강 모드" testId="rule-lecture-toggle" />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[15px] font-bold text-ink">저화질 스냅샷 (선택 동의)</div>
              <div className="mt-0.5 text-[13px] font-medium text-muted">
                기본 ON · 부모가 끌 수 있어요 · 최대 3장 · 7일 이내 삭제
              </div>
            </div>
            <Toggle
              checked={snapshotEnabled}
              onChange={setSnapshotEnabled}
              label="저화질 스냅샷"
              testId="rule-snapshot-toggle"
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-[15px] font-bold text-ink">스냅샷 · 기록 보관</span>
            <span className="num shrink-0 whitespace-nowrap text-[13px] font-semibold text-mint-dark">
              {PRIVACY_COPY.snapshotRetentionShort}
            </span>
          </div>
        </div>

        {/* v2.0.14 — ③ 주·월 상한은 기본 '없음(무제한)' · 카드 맨 아래 조용히 접힌 영역 */}
        <details
          className="border-t border-line pt-5"
          data-testid="cap-section"
          onToggle={(e) => setCapsOpen(e.currentTarget.open)}
        >
          <summary
            className="flex min-h-[44px] cursor-pointer list-none select-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden"
            data-testid="cap-toggle"
          >
            <span className="min-w-0">
              <span className="block text-[14px] font-bold text-subink">
                {CAP_SECTION_LABEL} ·{' '}
                <span className="font-semibold text-muted" data-testid="cap-summary-state">
                  {capStateText}
                </span>
              </span>
              {capsUnlimited && (
                <span className="mt-0.5 block text-[12px] font-medium text-muted">
                  제한 없음 · 공부한 만큼 그대로 적립돼요
                </span>
              )}
            </span>
            <span className="shrink-0 text-[12px] font-semibold text-muted">{capsOpen ? '접기 ▴' : '펼치기 ▾'}</span>
          </summary>

          <div className="mt-4 space-y-5" data-testid="cap-controls">
            {/* 주 상한 */}
            <div data-testid="weekly-cap-block">
              <div className="flex items-baseline justify-between gap-2">
                <label className="text-[14px] font-bold text-subink" htmlFor="weekly-cap">
                  주 상한
                </label>
                <span className="num text-[13px] font-semibold text-muted" data-testid="weekly-cap-current">
                  {isCapUnlimited(weeklyCap) ? '없음 (제한 없음)' : formatWon(weeklyCap)}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-5 gap-1.5" role="group" aria-label="주 상한">
                {WEEKLY_CAP_CHIPS.map((chip) => {
                  const active = weeklyCap === chip.value;
                  return (
                    <button
                      key={chip.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setWeeklyCap(chip.value)}
                      data-testid={`weekly-cap-chip-${chip.value}`}
                      className={`num min-h-[46px] rounded-full border px-1 text-[13px] font-bold transition ${
                        active
                          ? 'pill-active border-transparent shadow-mint'
                          : 'border-line bg-white text-subink hover:bg-slate-50'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 flex items-center justify-end gap-1.5">
                <input
                  id="weekly-cap"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1000}
                  placeholder="없음"
                  className="input num !w-[132px] !px-3 !py-2.5 text-right text-[15px]"
                  value={weeklyCap > 0 ? weeklyCap : ''}
                  onChange={(e) => setWeeklyCap(clampCap(Number(e.target.value) || 0))}
                  data-testid="weekly-cap-input"
                />
                <span className="text-[13px] font-bold text-subink">원</span>
              </div>
            </div>

            {/* 월 상한 */}
            <div data-testid="monthly-cap-block">
              <div className="flex items-baseline justify-between gap-2">
                <label className="text-[14px] font-bold text-subink" htmlFor="monthly-cap">
                  월 상한
                </label>
                <span className="num text-[13px] font-semibold text-muted" data-testid="monthly-cap-current">
                  {isCapUnlimited(monthlyCap) ? '없음 (제한 없음)' : formatWon(monthlyCap)}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-5 gap-1.5" role="group" aria-label="월 상한">
                {MONTHLY_CAP_CHIPS.map((chip) => {
                  const active = monthlyCap === chip.value;
                  return (
                    <button
                      key={chip.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setMonthlyCap(chip.value)}
                      data-testid={`monthly-cap-chip-${chip.value}`}
                      className={`num min-h-[46px] rounded-full border px-1 text-[13px] font-bold transition ${
                        active
                          ? 'pill-active border-transparent shadow-mint'
                          : 'border-line bg-white text-subink hover:bg-slate-50'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 flex items-center justify-end gap-1.5">
                <input
                  id="monthly-cap"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={10000}
                  placeholder="없음"
                  className="input num !w-[132px] !px-3 !py-2.5 text-right text-[15px]"
                  value={monthlyCap > 0 ? monthlyCap : ''}
                  onChange={(e) => setMonthlyCap(clampCap(Number(e.target.value) || 0))}
                  data-testid="monthly-cap-input"
                />
                <span className="text-[13px] font-bold text-subink">원</span>
              </div>
            </div>

            <p className="text-[12px] font-medium leading-relaxed text-muted">
              비우거나 0원이면 제한 없음이에요. 바꾼 뒤 저장을 눌러 주세요.
            </p>
          </div>
        </details>

        {saveMsg && (
          <p
            className={`rounded-2xl px-4 py-3 text-[14px] font-semibold ${
              saveMsg.tone === 'ok' ? 'bg-okay-soft text-okay-dark' : 'bg-danger-soft text-danger'
            }`}
          >
            {saveMsg.text}
          </p>
        )}

        <button type="submit" className="btn-primary btn-lg" disabled={!dirty} data-testid="save-rules">
          {dirty ? '변경 사항 저장' : '저장됨'}
        </button>
      </form>

      {/* v2.0.24 — 중복된 약속 빌더는 규칙 화면에서 제거, 기존 약속 현황·변경 제안은 보존 */}
      <PromiseListCard />

      {/* v2.0.9 — 학생 미션용 화면에 있던 스쿼트 보상 조건 설정을 부모 규칙으로 이전 */}
      <SquatRewardSettingCard />

      <section className="card card-pad">
        <h2 className="section-title">규칙 변경</h2>
        <div className="mt-2">
          <RuleHistoryList />
        </div>
      </section>

      <section className="card card-pad space-y-4" data-testid="parent-consent-section">
        <h2 className="section-title">동의</h2>

        <label className="flex min-h-[60px] cursor-pointer items-center gap-3 rounded-2xl bg-slate-50 px-4 py-3.5">
          <input
            type="checkbox"
            className="h-5 w-5 accent-mint"
            checked={Boolean(guardian?.granted)}
            onChange={(e) => setConsent('guardian_under14', e.target.checked, parent?.display_name ?? '부모님')}
            data-testid="consent-guardian"
          />
          <span className="text-[15px] font-semibold text-ink">법정대리인 동의</span>
          <span className="ml-auto text-[13px] font-medium text-muted">{child?.is_under_14 ? '만 14세 미만' : ''}</span>
        </label>

        <label className="flex min-h-[60px] cursor-pointer items-center gap-3 rounded-2xl bg-slate-50 px-4 py-3.5">
          <input
            type="checkbox"
            className="h-5 w-5 accent-mint"
            checked={Boolean(childNotice?.granted)}
            onChange={(e) => setConsent('child_notice_self', e.target.checked, child?.display_name ?? '자녀')}
            data-testid="consent-child-notice"
          />
          <span className="text-[15px] font-semibold text-ink">자녀 본인 동의</span>
          <span className="ml-auto text-[13px] font-medium text-muted">쉬운 설명 고지</span>
        </label>

        <div className="rounded-2xl bg-slate-50 px-4 py-4" data-testid="consent-webcam-info">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[15px] font-bold text-ink">{PRIVACY_COPY.webcamConsentTitle}</span>
            <span className="shrink-0 text-[13px] font-medium text-muted">카메라 켤 때만</span>
          </div>
          <p className="mt-1.5 text-[14px] font-medium leading-relaxed text-muted">{PRIVACY_COPY.webcamConsentDesc}</p>
        </div>

        <div className="rounded-2xl bg-slate-50 px-4 py-4" data-testid="consent-snapshot-info">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[15px] font-bold text-ink">{PRIVACY_COPY.snapshotConsentTitle}</span>
            <span className="shrink-0 text-[13px] font-semibold text-mint-dark">
              {rules.optional_snapshot_enabled ? '켜짐' : '꺼짐'}
            </span>
          </div>
          <p className="mt-1.5 text-[14px] font-medium leading-relaxed text-muted">{PRIVACY_COPY.snapshotConsentDesc}</p>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-2xl bg-slate-50 px-4 py-3.5">
          <span className="text-[15px] font-semibold text-ink">수집 중단</span>
          <span className={state.childCollectionPaused ? 'text-[14px] font-semibold text-warn-dark' : 'text-[14px] font-semibold text-mint-dark'}>
            {state.childCollectionPaused ? '자녀가 중단함' : '켜짐'}
          </span>
        </div>

        <p className="text-[13px] font-medium leading-relaxed text-muted">{PRIVACY_COPY.consentSplitNote}</p>
        <button type="button" className="btn-ghost btn-lg" onClick={() => setPrivacyOpen(true)}>
          개인정보 보호 안내 자세히
        </button>
      </section>

      <section className="card card-pad space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">수익 · 광고</h2>
          <span className="rounded-full bg-slate-50 px-3 py-1.5 text-[13px] font-semibold leading-none text-muted">무료</span>
        </div>
        <div className="rounded-2xl bg-slate-50 px-4 py-3.5 text-[15px] font-semibold text-ink">
          용돈 송금액에서 차감 없음
        </div>
        <AdSlot placement="parent-rules" />
        <p className="text-[13px] font-medium text-muted">{PRIVACY_COPY.parentAdNote}</p>
      </section>

      <section className="card card-pad space-y-4">
        <h2 className="section-title">초대코드</h2>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              const inv = createInvite('child', new Date());
              setCreatedInvite({ code: inv.code, role: '학생' });
            }}
          >
            학생 초대
          </button>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              const inv = createInvite('parent', new Date());
              setCreatedInvite({ code: inv.code, role: '부모' });
            }}
          >
            부모 초대
          </button>
        </div>
        {createdInvite && (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-mint-pale px-4 py-4">
            <div>
              <div className="text-[13px] font-semibold text-mint-dark">{createdInvite.role} · 24시간</div>
              <div className="num mt-1 text-[22px] font-extrabold tracking-wider text-ink">{createdInvite.code}</div>
            </div>
            <button
              type="button"
              className="btn-ghost !min-h-[44px] !px-4 !py-2 !text-[14px]"
              onClick={() => handleCopy(createdInvite.code)}
            >
              {copiedCode === createdInvite.code ? '복사됨 ✓' : '복사'}
            </button>
          </div>
        )}
        <ul className="space-y-2.5">
          {activeInvites.map((inv) => (
            <li key={inv.id} className="flex items-center justify-between gap-3 rounded-2xl border border-line px-4 py-3.5">
              <div className="min-w-0">
                <div className="num text-[16px] font-bold text-ink">{inv.code}</div>
                <div className="mt-0.5 text-[13px] font-medium text-muted">
                  {inv.target_role === 'child' ? '학생' : '부모'} · {formatKoreanDateTime(inv.expires_at)}
                </div>
              </div>
              <button
                type="button"
                className="btn-soft !min-h-[44px] shrink-0 !px-4 !py-2 !text-[14px]"
                onClick={() => handleCopy(inv.code)}
              >
                {copiedCode === inv.code ? '복사됨 ✓' : '복사'}
              </button>
            </li>
          ))}
          {activeInvites.length === 0 && (
            <li className="text-[14px] font-medium text-muted">사용 가능한 코드가 없어요.</li>
          )}
        </ul>
      </section>

      <form className="card card-pad" onSubmit={handlePinChange}>
        <h2 className="section-title">부모 PIN</h2>
        <div className="mt-4 flex items-center gap-3">
          <input
            aria-label="새 PIN"
            className="input num !w-36 text-center tracking-[0.4em]"
            inputMode="numeric"
            maxLength={4}
            value={newPin}
            onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder="••••"
          />
          <button type="submit" className="btn-ghost shrink-0" disabled={newPin.length !== 4}>
            변경
          </button>
        </div>
        {pinMsg && <p className="mt-3 text-[14px] font-medium text-mint-dark">{pinMsg}</p>}
      </form>

      <PrivacySheet open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
    </div>
  );
}
