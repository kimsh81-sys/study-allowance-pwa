import { useEffect, useState } from 'react';
import {
  createInvite,
  setConsent,
  setParentPin,
  updateRules,
  useAppState,
} from '../data/mockStore';
import { AdSlot } from '../components/AdSlot';
import { RuleHistoryList } from '../components/RuleHistoryList';
import { formatKoreanDateTime, formatWon } from '../lib/format';
import {
  PRIVACY_COPY,
  PRIVACY_DRAFT_SECTION,
  PRIVACY_FOLLOWUP_DRAFT,
  SHOW_PRIVACY_FOLLOWUP_DRAFT,
  SNAPSHOT_RETENTION_DAYS,
} from '../lib/privacyCopy';
import type { PayoutCycle } from '../types/v18';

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
      className={`relative h-6 w-11 shrink-0 rounded-full transition ${
        checked ? 'bg-okay' : 'bg-slate-300'
      } disabled:opacity-40`}
      data-testid={testId}
    >
      <span
        className={`switch-knob absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
          checked ? 'left-[22px]' : 'left-0.5'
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

  const [ratePerHour, setRatePerHour] = useState(rules.rate_per_hour);
  const [weeklyCap, setWeeklyCap] = useState(rules.weekly_cap);
  const [monthlyCap, setMonthlyCap] = useState(rules.monthly_cap);
  const [payoutCycle, setPayoutCycle] = useState<PayoutCycle>(rules.payout_cycle);
  const [lectureEnabled, setLectureEnabled] = useState(rules.lecture_mode_enabled);
  const [snapshotEnabled, setSnapshotEnabled] = useState(rules.optional_snapshot_enabled);
  const [saveMsg, setSaveMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const [newPin, setNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState<string | null>(null);
  const [createdInvite, setCreatedInvite] = useState<{ code: string; role: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  useEffect(() => {
    setRatePerHour(rules.rate_per_hour);
    setWeeklyCap(rules.weekly_cap);
    setMonthlyCap(rules.monthly_cap);
    setPayoutCycle(rules.payout_cycle);
    setLectureEnabled(rules.lecture_mode_enabled);
    setSnapshotEnabled(rules.optional_snapshot_enabled);
  }, [rules.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps

  const dirty =
    ratePerHour !== rules.rate_per_hour ||
    weeklyCap !== rules.weekly_cap ||
    monthlyCap !== rules.monthly_cap ||
    payoutCycle !== rules.payout_cycle ||
    lectureEnabled !== rules.lecture_mode_enabled ||
    snapshotEnabled !== rules.optional_snapshot_enabled;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      updateRules(
        {
          rate_per_hour: Math.round(ratePerHour),
          weekly_cap: Math.round(weeklyCap),
          monthly_cap: Math.round(monthlyCap),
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
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-ink">규칙 · 동의</h1>
      </div>

      <form className="card card-pad space-y-4" onSubmit={handleSave}>
        <h2 className="section-title">포인트 규칙</h2>

        <div>
          <label className="label" htmlFor="rate-per-hour">
            시간당 단가
          </label>
          <input
            id="rate-per-hour"
            type="number"
            min={100}
            step={100}
            className="input num"
            value={ratePerHour}
            onChange={(e) => setRatePerHour(Math.max(0, Number(e.target.value) || 0))}
          />
          <p className="num mt-1 text-[11px] text-muted">
            25분 = {formatWon(Math.floor(((25 * ratePerHour) / 60 / 10)) * 10)}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="weekly-cap">
              주 상한
            </label>
            <input
              id="weekly-cap"
              type="number"
              min={0}
              step={1000}
              className="input num"
              value={weeklyCap}
              onChange={(e) => setWeeklyCap(Math.max(0, Number(e.target.value) || 0))}
            />
          </div>
          <div>
            <label className="label" htmlFor="monthly-cap">
              월 상한
            </label>
            <input
              id="monthly-cap"
              type="number"
              min={0}
              step={1000}
              className="input num"
              value={monthlyCap}
              onChange={(e) => setMonthlyCap(Math.max(0, Number(e.target.value) || 0))}
            />
          </div>
        </div>

        <div>
          <span className="label">송금 주기</span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPayoutCycle('weekly')}
              className={`rounded-xl border px-3 py-2.5 text-sm font-bold ${
                payoutCycle === 'weekly'
                  ? 'border-okay bg-okay-soft/60 text-ink'
                  : 'border-line bg-white text-subink'
              }`}
              data-testid="cycle-weekly"
            >
              주 1회
            </button>
            <button
              type="button"
              onClick={() => setPayoutCycle('daily')}
              className={`rounded-xl border px-3 py-2.5 text-sm font-bold ${
                payoutCycle === 'daily'
                  ? 'border-info bg-info-soft/60 text-ink'
                  : 'border-line bg-white text-subink'
              }`}
              data-testid="cycle-daily"
            >
              매일
            </button>
          </div>
        </div>

        <div className="space-y-2 border-t border-line pt-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-ink">PC 인강 모드</div>
              <div className="text-[11px] text-muted">고개 움직임 완화</div>
            </div>
            <Toggle
              checked={lectureEnabled}
              onChange={setLectureEnabled}
              label="PC 인강 모드"
              testId="rule-lecture-toggle"
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-ink">저화질 스냅샷 (선택 동의)</div>
              <div className="text-[11px] text-muted">
                웹캠 판정과 별도 · 순공 60분당 최대 3장 · {PRIVACY_COPY.snapshotRetentionShort}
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
            <span className="text-sm font-bold text-ink">스냅샷·기록 보관</span>
            <span className="num shrink-0 whitespace-nowrap text-[11px] font-semibold text-okay-dark">{PRIVACY_COPY.snapshotRetentionShort}</span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-muted">{dirty ? '변경됨' : '저장됨'}</span>
          <button type="submit" className="btn-primary !text-xs" disabled={!dirty} data-testid="save-rules">
            저장
          </button>
        </div>
        {saveMsg && (
          <p
            className={`rounded-xl px-3 py-2 text-xs font-medium ${
              saveMsg.tone === 'ok' ? 'bg-okay-soft text-okay-dark' : 'bg-danger-soft text-danger'
            }`}
          >
            {saveMsg.text}
          </p>
        )}
      </form>

      <section className="card card-pad">
        <h2 className="section-title">규칙 변경</h2>
        <div className="mt-2">
          <RuleHistoryList />
        </div>
      </section>

      <section className="card card-pad space-y-2" data-testid="parent-consent-section">
        <h2 className="section-title">동의</h2>

        <p className="text-[11px] leading-relaxed text-muted">{PRIVACY_COPY.consentSplitNote}</p>

        <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-slate-50 px-3 py-3">
          <input
            type="checkbox"
            className="h-4 w-4 accent-[#16A34A]"
            checked={Boolean(guardian?.granted)}
            onChange={(e) => setConsent('guardian_under14', e.target.checked, parent?.display_name ?? '부모님')}
            data-testid="consent-guardian"
          />
          <span className="text-xs font-semibold text-ink">법정대리인 동의</span>
          <span className="ml-auto text-[11px] text-muted">{child?.is_under_14 ? '만 14세 미만' : ''}</span>
        </label>

        <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-slate-50 px-3 py-3">
          <input
            type="checkbox"
            className="h-4 w-4 accent-[#16A34A]"
            checked={Boolean(childNotice?.granted)}
            onChange={(e) => setConsent('child_notice_self', e.target.checked, child?.display_name ?? '자녀')}
            data-testid="consent-child-notice"
          />
          <span className="text-xs font-semibold text-ink">자녀 본인 동의</span>
          <span className="ml-auto text-[11px] text-muted">쉬운 설명 고지</span>
        </label>

        <div className="rounded-xl bg-slate-50 px-3 py-2.5" data-testid="consent-webcam-info">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink">{PRIVACY_COPY.webcamConsentTitle}</span>
            <span className="shrink-0 text-[11px] text-muted">카메라 켤 때만</span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">{PRIVACY_COPY.webcamConsentDesc}</p>
        </div>

        <div className="rounded-xl bg-slate-50 px-3 py-2.5" data-testid="consent-snapshot-info">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink">{PRIVACY_COPY.snapshotConsentTitle}</span>
            <span className="shrink-0 text-[11px] font-semibold text-okay-dark">
              {rules.optional_snapshot_enabled ? '켜짐' : '꺼짐'}
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">{PRIVACY_COPY.snapshotConsentDesc}</p>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-3 text-xs">
          <span className="font-semibold text-ink">수집 중단</span>
          <span className={state.childCollectionPaused ? 'font-semibold text-warn-dark' : 'font-semibold text-okay-dark'}>
            {state.childCollectionPaused ? '자녀가 중단함' : '켜짐'}
          </span>
        </div>

        <p className="text-[11px] leading-relaxed text-muted">{PRIVACY_COPY.aggregateLogNotice}</p>
      </section>

      {/* Muse 후속 3건 초안 — 확정 전에는 기본 숨김(VITE_SHOW_PRIVACY_DRAFT=true일 때만 노출) */}
      {SHOW_PRIVACY_FOLLOWUP_DRAFT && (
        <section className="card card-pad space-y-2" data-testid="privacy-followup-draft">
          <div className="flex items-center justify-between gap-2">
            <h2 className="section-title">{PRIVACY_DRAFT_SECTION.title}</h2>
            <span className="chip shrink-0 bg-slate-100 text-subink">확정 전 초안</span>
          </div>
          <p className="text-[11px] leading-relaxed text-muted">{PRIVACY_DRAFT_SECTION.intro}</p>
          <ul className="space-y-1.5">
            {PRIVACY_FOLLOWUP_DRAFT.map((d) => (
              <li key={d.key} className="rounded-xl bg-slate-50 px-3 py-2">
                <div className="text-xs font-semibold text-ink">{d.topic}</div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{d.text}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card card-pad space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">수익 · 광고</h2>
          <span className="chip bg-slate-100 text-subink">무료</span>
        </div>
        <div className="rounded-xl bg-slate-50 px-3 py-2.5 text-xs font-semibold text-ink">
          용돈 송금액에서 차감 없음
        </div>
        <AdSlot placement="parent-rules" />
        <p className="text-[11px] text-muted">{PRIVACY_COPY.parentAdNote}</p>
      </section>

      <section className="card card-pad space-y-3">
        <h2 className="section-title">초대코드</h2>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            className="btn-ghost !text-xs"
            onClick={() => {
              const inv = createInvite('child', new Date());
              setCreatedInvite({ code: inv.code, role: '학생' });
            }}
          >
            학생 초대
          </button>
          <button
            type="button"
            className="btn-ghost !text-xs"
            onClick={() => {
              const inv = createInvite('parent', new Date());
              setCreatedInvite({ code: inv.code, role: '부모' });
            }}
          >
            부모 초대
          </button>
        </div>
        {createdInvite && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-okay/30 bg-okay-soft/50 px-3 py-2">
            <div>
              <div className="text-[11px] font-semibold text-okay-dark">{createdInvite.role} · 24시간</div>
              <div className="num text-base font-extrabold tracking-wider text-ink">{createdInvite.code}</div>
            </div>
            <button
              type="button"
              className="btn-ghost !px-2.5 !py-1.5 !text-[11px]"
              onClick={() => handleCopy(createdInvite.code)}
            >
              {copiedCode === createdInvite.code ? '복사됨 ✓' : '복사'}
            </button>
          </div>
        )}
        <ul className="space-y-1.5">
          {activeInvites.map((inv) => (
            <li key={inv.id} className="flex items-center justify-between gap-2 rounded-xl border border-line px-3 py-2">
              <div className="min-w-0">
                <span className="num text-sm font-bold text-ink">{inv.code}</span>
                <span className="ml-2 text-[11px] text-muted">
                  {inv.target_role === 'child' ? '학생' : '부모'} · {formatKoreanDateTime(inv.expires_at)}
                </span>
              </div>
              <button
                type="button"
                className="btn-soft shrink-0 whitespace-nowrap !px-2.5 !py-1.5 !text-[11px]"
                onClick={() => handleCopy(inv.code)}
              >
                {copiedCode === inv.code ? '복사됨 ✓' : '복사'}
              </button>
            </li>
          ))}
          {activeInvites.length === 0 && <li className="text-[11px] text-muted">사용 가능한 코드가 없어요</li>}
        </ul>
      </section>

      <form className="card card-pad" onSubmit={handlePinChange}>
        <h2 className="section-title">부모 PIN</h2>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            aria-label="새 PIN"
            className="input num !w-32 text-center tracking-[0.4em]"
            inputMode="numeric"
            maxLength={4}
            value={newPin}
            onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder="••••"
          />
          <button type="submit" className="btn-ghost !text-xs" disabled={newPin.length !== 4}>
            변경
          </button>
        </div>
        {pinMsg && <p className="mt-2 text-[11px] font-medium text-okay-dark">{pinMsg}</p>}
      </form>
    </div>
  );
}
