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
import {
  formatKoreanDateTime,
  formatWon,
} from '../lib/format';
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
        className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
          checked ? 'left-[22px]' : 'left-0.5'
        }`}
      />
    </button>
  );
}

/** /parent/rules — 규칙·동의: 단가·주/월 상한·송금 주기·인강 모드·선택 스냅샷, 법정대리인 동의, 수익·광고 경계 */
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
  const [retentionDays, setRetentionDays] = useState(rules.proof_retention_days);
  const [saveMsg, setSaveMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const [newPin, setNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState<string | null>(null);
  const [createdInvite, setCreatedInvite] = useState<{ code: string; role: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // 규칙이 바깥에서 바뀌면 폼을 다시 맞춘다
  useEffect(() => {
    setRatePerHour(rules.rate_per_hour);
    setWeeklyCap(rules.weekly_cap);
    setMonthlyCap(rules.monthly_cap);
    setPayoutCycle(rules.payout_cycle);
    setLectureEnabled(rules.lecture_mode_enabled);
    setSnapshotEnabled(rules.optional_snapshot_enabled);
    setRetentionDays(rules.proof_retention_days);
  }, [rules.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps

  const dirty =
    ratePerHour !== rules.rate_per_hour ||
    weeklyCap !== rules.weekly_cap ||
    monthlyCap !== rules.monthly_cap ||
    payoutCycle !== rules.payout_cycle ||
    lectureEnabled !== rules.lecture_mode_enabled ||
    snapshotEnabled !== rules.optional_snapshot_enabled ||
    retentionDays !== rules.proof_retention_days;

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
          proof_retention_days: Math.round(retentionDays),
        },
        parent?.display_name ?? '부모님',
        new Date(),
      );
      setSaveMsg({ tone: 'ok', text: '규칙을 저장했어요. 자녀 화면과 변경 이력에 바로 보여요.' });
    } catch (err) {
      setSaveMsg({ tone: 'err', text: err instanceof Error ? err.message : '규칙을 저장하지 못했어요.' });
    }
  };

  const consentOf = (kind: 'guardian_under14' | 'child_notice_self' | 'child_collection_pause') =>
    state.consents.find((c) => c.kind === kind);

  const guardian = consentOf('guardian_under14');
  const childNotice = consentOf('child_notice_self');
  const pauseRight = consentOf('child_collection_pause');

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
      setPinMsg('부모 재인증 PIN을 바꿨어요.');
    } catch (err) {
      setPinMsg(err instanceof Error ? err.message : 'PIN을 바꾸지 못했어요.');
    }
  };

  return (
    <div className="space-y-4">
      <section className="card card-pad">
        <h1 className="text-lg font-extrabold tracking-tight text-ink">규칙·동의</h1>
        <p className="mt-0.5 text-xs text-muted">
          바뀐 규칙은 저장 즉시 자녀 화면에 보이고, 모든 변경은 양쪽 화면의 ‘변경 이력’에 똑같이 남아요.
        </p>
      </section>

      {/* 규칙 설정 */}
      <form className="card card-pad space-y-4" onSubmit={handleSave}>
        <h2 className="section-title">포인트·송금 규칙</h2>

        <div>
          <label className="label" htmlFor="rate-per-hour">
            시간당 단가 (원/시간) — 기본 예시 1시간 = 3,000원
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
            지금 단가로 1분 = {formatWon(Math.floor((ratePerHour / 60 / 10)) * 10)} · 25분 ={' '}
            {formatWon(Math.floor(((25 * ratePerHour) / 60 / 10)) * 10)}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="weekly-cap">
              주 상한 (원)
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
              월 상한 (원)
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
        <p className="text-[11px] leading-relaxed text-muted">
          주/월 상한은 <b>공동 설정</b> 항목이에요. 한도를 넘으면 그 세션의 초과분은 적립되지 않고, 상한이 소진되면
          “상한으로 ○원 제외”로 기록돼요.
        </p>

        <div>
          <span className="label">송금 주기</span>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setPayoutCycle('weekly')}
              className={`rounded-xl border px-3 py-3 text-left ${
                payoutCycle === 'weekly'
                  ? 'border-okay bg-okay-soft/60 text-ink'
                  : 'border-line bg-white text-subink'
              }`}
              data-testid="cycle-weekly"
            >
              <div className="text-sm font-bold">주 1회 모아서 송금 (기본)</div>
              <div className="mt-0.5 text-[11px] text-muted">월요일~일요일 묶음으로 한 번에 보내요</div>
            </button>
            <button
              type="button"
              onClick={() => setPayoutCycle('daily')}
              className={`rounded-xl border px-3 py-3 text-left ${
                payoutCycle === 'daily'
                  ? 'border-info bg-info-soft/60 text-ink'
                  : 'border-line bg-white text-subink'
              }`}
              data-testid="cycle-daily"
            >
              <div className="text-sm font-bold">매일 송금 (선택)</div>
              <div className="mt-0.5 text-[11px] text-muted">하루 단위로 묶어서 매일 보내요</div>
            </button>
          </div>
        </div>

        <div className="space-y-3 border-t border-line pt-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-ink">PC 인강 모드 허용</div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-subink">
                안 A: 고개 움직임(yaw/pitch) 기준 완화 + 착석 중심 느슨한 감지. 선택적 화면 공유(getDisplayMedia)는
                기본 OFF예요.
              </p>
            </div>
            <Toggle
              checked={lectureEnabled}
              onChange={setLectureEnabled}
              label="PC 인강 모드 허용"
              testId="rule-lecture-toggle"
            />
          </div>

          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-ink">선택 스냅샷 (320px 랜덤) — 기본 OFF</div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-subink">
                기존 320px 랜덤 스냅샷은 <b>선택 보조 옵션</b>으로만 켜요. 켜도 자녀 ‘내 기록’에서 언제든 수집을
                중단하거나 삭제할 수 있고, 모든 기록은 양쪽에 똑같이 보여요.
              </p>
            </div>
            <Toggle
              checked={snapshotEnabled}
              onChange={setSnapshotEnabled}
              label="선택 스냅샷"
              testId="rule-snapshot-toggle"
            />
          </div>

          <div>
            <label className="label" htmlFor="retention-days">
              결과 인증(증거) 보관 기간 (1~90일)
            </label>
            <input
              id="retention-days"
              type="number"
              min={1}
              max={90}
              className="input num max-w-[140px]"
              value={retentionDays}
              onChange={(e) => setRetentionDays(Math.max(1, Math.min(90, Number(e.target.value) || 1)))}
            />
            <p className="mt-1 text-[11px] text-muted">
              보관 기간이 지나면 삭제 예정일이 지나고 자동 삭제 대상이 돼요. 결과 인증은 <b>사진 1장 또는 1줄 요약</b> 중
              하나이며 업로드 전 자녀 본인 확인 체크가 필수예요.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-muted">
            {dirty ? '저장하지 않은 변경이 있어요.' : '모든 변경이 저장돼 있어요.'}
          </span>
          <button type="submit" className="btn-primary !text-xs" disabled={!dirty} data-testid="save-rules">
            규칙 저장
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

      {/* 변경 이력 */}
      <section className="card card-pad">
        <h2 className="section-title">규칙 변경 이력</h2>
        <p className="mt-0.5 text-[11px] text-muted">자녀의 ‘내 용돈’ 탭에도 같은 이력이 보여요.</p>
        <div className="mt-2">
          <RuleHistoryList />
        </div>
      </section>

      {/* 동의 — 만 14세 미만 법정대리인 동의 + 자녀 본인 고지·동의·중단 수단 분리 */}
      <section className="card card-pad space-y-3">
        <div>
          <h2 className="section-title">동의 (법정대리인 · 자녀 본인 분리)</h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
            {child?.display_name ?? '자녀'}
            {child?.is_under_14 ? '는 만 14세 미만이에요. ' : ' · '}법정대리인 동의와 자녀 본인 고지·동의·중단
            수단은 서로 다른 항목으로 분리돼 있어요.
          </p>
        </div>

        <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-line bg-slate-50 px-3 py-2.5">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-[#16A34A]"
            checked={Boolean(guardian?.granted)}
            onChange={(e) => setConsent('guardian_under14', e.target.checked, parent?.display_name ?? '부모님')}
            data-testid="consent-guardian"
          />
          <span className="text-xs leading-relaxed text-ink">
            <b>[법정대리인 동의]</b> 만 14세 미만 자녀의 개인정보(공부 기록·결과 인증) 처리에 동의해요.
            {guardian?.granted_at && (
              <span className="num block text-[11px] text-muted">
                {guardian.granted_by_name} · {formatKoreanDateTime(guardian.granted_at)}
              </span>
            )}
          </span>
        </label>

        <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-line bg-slate-50 px-3 py-2.5">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-[#16A34A]"
            checked={Boolean(childNotice?.granted)}
            onChange={(e) => setConsent('child_notice_self', e.target.checked, child?.display_name ?? '자녀')}
            data-testid="consent-child-notice"
          />
          <span className="text-xs leading-relaxed text-ink">
            <b>[자녀 본인 고지·동의]</b> 무엇을 기록하는지 자녀 본인에게 알렸고, 본인 동의를 받았어요.
            {childNotice?.granted_at && (
              <span className="num block text-[11px] text-muted">
                {childNotice.granted_by_name} · {formatKoreanDateTime(childNotice.granted_at)}
              </span>
            )}
          </span>
        </label>

        <div className="rounded-xl border border-okay/25 bg-okay-soft/30 px-3 py-2.5 text-xs leading-relaxed text-ink">
          <b>[자녀 중단 수단 · 분리]</b> 자녀는 ‘내 기록’ 탭에서 언제든 ① 선택 스냅샷 수집을 중단하고 ② 저장된 결과
          인증을 직접 삭제할 수 있어요.
          <div className="mt-1 text-[11px] text-subink">
            현재 상태: {state.childCollectionPaused ? '자녀가 수집 중단함' : '수집 대기 중'}
            {pauseRight?.granted_at ? ` · 마지막 변경 ${formatKoreanDateTime(pauseRight.granted_at)}` : ''}
          </div>
        </div>
      </section>

      {/* 수익 모델 · 광고 경계 */}
      <section className="card card-pad space-y-3">
        <h2 className="section-title">수익 모델 · 광고 경계 (v1.8)</h2>
        <div className="rounded-xl border border-line bg-slate-50 px-3 py-2.5 text-xs leading-relaxed text-ink">
          <b>무료 기본</b> — 구독 9,900원 모델은 폐기했어요. 향후 별도 <b>‘정산·기록 서비스 이용료’</b> 슬롯이 생길 수
          있지만, <b className="text-danger">용돈 송금액에서 차감하는 일은 절대 없어요.</b>
          <span className="ml-1 chip bg-slate-200 text-subink">이용료 슬롯 · 준비 중</span>
        </div>
        <AdSlot placement="parent-rules" />
        <p className="text-[11px] text-muted">
          광고는 부모 화면에만, 비개인맞춤으로만 붙어요. 자녀 공부 화면에는 광고가 0개예요.
        </p>
      </section>

      {/* 초대코드 관리 */}
      <section className="card card-pad space-y-3">
        <h2 className="section-title">초대코드 관리 (1회용 · 양방향)</h2>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            className="btn-ghost !text-xs"
            onClick={() => {
              const inv = createInvite('child', new Date());
              setCreatedInvite({ code: inv.code, role: '학생' });
            }}
          >
            학생 초대코드 만들기
          </button>
          <button
            type="button"
            className="btn-ghost !text-xs"
            onClick={() => {
              const inv = createInvite('parent', new Date());
              setCreatedInvite({ code: inv.code, role: '부모님' });
            }}
          >
            부모님 초대코드 만들기
          </button>
        </div>
        {createdInvite && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-okay/30 bg-okay-soft/50 px-3 py-2">
            <div>
              <div className="text-[11px] font-semibold text-okay-dark">{createdInvite.role} 초대코드 · 1회용 · 24시간</div>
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
            <li key={inv.id} className="flex items-center justify-between gap-2 rounded-xl border border-line px-3 py-2 text-xs">
              <div className="min-w-0">
                <span className="num font-bold text-ink">{inv.code}</span>
                <span className="ml-2 text-[11px] text-muted">
                  {inv.target_role === 'child' ? '학생 초대' : '부모님 초대'} · {inv.issued_by_name} · 만료{' '}
                  {formatKoreanDateTime(inv.expires_at)}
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
          {activeInvites.length === 0 && (
            <li className="text-[11px] text-muted">사용 가능한 초대코드가 없어요. 위에서 새로 만들어 주세요.</li>
          )}
        </ul>
      </section>

      {/* 공용 기기 부모 재인증 PIN */}
      <form className="card card-pad" onSubmit={handlePinChange}>
        <h2 className="section-title">공용 기기 부모 재인증 PIN</h2>
        <p className="mt-0.5 text-[11px] text-muted">
          자녀와 같은 기기를 쓸 때 부모 화면을 열기 전에 확인하는 4자리 PIN이에요. (체험 기본값: 1234)
        </p>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <div>
            <label className="label" htmlFor="new-pin">
              새 PIN (숫자 4자리)
            </label>
            <input
              id="new-pin"
              className="input num w-32 text-center tracking-[0.4em]"
              inputMode="numeric"
              maxLength={4}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="••••"
            />
          </div>
          <button type="submit" className="btn-ghost !text-xs" disabled={newPin.length !== 4}>
            PIN 변경
          </button>
        </div>
        {pinMsg && <p className="mt-2 text-[11px] font-medium text-okay-dark">{pinMsg}</p>}
      </form>
    </div>
  );
}
