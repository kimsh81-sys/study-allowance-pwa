import { useEffect, useState } from 'react';
import {
  createInvite,
  setConsent,
  setParentPin,
  updateRules,
  useAppState,
} from '../data/mockStore';
import { AdSlot } from '../components/AdSlot';
import { PrivacySheet } from '../components/PrivacySheet';
import { RuleHistoryList } from '../components/RuleHistoryList';
import { SquatSnapshotSettingCard } from '../components/SquatSnapshotSettingCard';
import { formatKoreanDateTime, formatWon } from '../lib/format';
import { PRIVACY_COPY, SNAPSHOT_RETENTION_DAYS } from '../lib/privacyCopy';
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

  const [ratePerHour, setRatePerHour] = useState(rules.rate_per_hour);
  const [weeklyCap, setWeeklyCap] = useState(rules.weekly_cap);
  const [monthlyCap, setMonthlyCap] = useState(rules.monthly_cap);
  const [payoutCycle, setPayoutCycle] = useState<PayoutCycle>(rules.payout_cycle);
  const [lectureEnabled, setLectureEnabled] = useState(rules.lecture_mode_enabled);
  const [snapshotEnabled, setSnapshotEnabled] = useState(rules.optional_snapshot_enabled);
  const [saveMsg, setSaveMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [privacyOpen, setPrivacyOpen] = useState(false);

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
    <div className="space-y-5">
      <section>
        <p className="text-[13px] font-bold text-mint-dark">부모님 설정</p>
        <h1 className="hero-title mt-1.5 text-[28px]">규칙 · 동의</h1>
      </section>

      <form className="card card-pad space-y-5" onSubmit={handleSave}>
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
          <p className="num mt-2 text-[13px] font-medium text-muted">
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
                순공 60분당 최대 3장 · {PRIVACY_COPY.snapshotRetentionShort}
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

      {/* v2.0.4 — 스쿼트 스냅샷 남기기: 부모가 ON/OFF·하루 1장/2장을 정하고, 자녀 스냅샷은 여기서만 본다 */}
      <SquatSnapshotSettingCard />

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
            className="h-5 w-5 accent-[#0D9488]"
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
            className="h-5 w-5 accent-[#0D9488]"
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
