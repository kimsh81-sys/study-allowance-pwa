import { useMemo, useState } from 'react';
import { setChildCollectionPaused, useAppState } from '../data/mockStore';
import { SessionCard } from '../components/SessionCard';

type RecordFilter = 'all' | 'needs_review' | 'disputed' | 'pending';

const FILTERS: { key: RecordFilter; label: string }[] = [
  { key: 'all', label: '전체' },
  { key: 'pending', label: '확인 대기' },
  { key: 'needs_review', label: '확인 필요' },
  { key: 'disputed', label: '이의신청' },
];

/** /child/records — 내 기록: 세션·증거·이의신청, 자녀 중단 수단(증거 삭제·수집 중단) */
export function ChildRecordsPage() {
  const state = useAppState();
  const [filter, setFilter] = useState<RecordFilter>('all');

  const sessions = useMemo(() => {
    const sorted = [...state.sessions].sort((a, b) => b.ended_at.localeCompare(a.ended_at));
    switch (filter) {
      case 'needs_review':
        return sorted.filter((s) => s.confidence_level === 'needs_review');
      case 'disputed':
        return sorted.filter((s) => s.dispute_status !== 'none');
      case 'pending': {
        return sorted.filter((s) => {
          if (s.payout_request_id) return false;
          const pendingNet = state.ledger
            .filter((e) => e.session_id === s.id && e.bucket === 'pending')
            .reduce((sum, e) => sum + e.amount, 0);
          return pendingNet > 0 || s.dispute_status === 'open';
        });
      }
      default:
        return sorted;
    }
  }, [state.sessions, state.ledger, filter]);

  const snapshotRuleText = state.rules.optional_snapshot_enabled
    ? '부모님 설정: 켜짐 (선택 보조 옵션)'
    : '부모님 설정: 꺼짐 (기본 OFF)';

  return (
    <div className="space-y-4">
      <section className="card card-pad">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-ink">내 기록</h1>
            <p className="mt-0.5 text-xs text-muted">
              부모님도 같은 기록을 봐요 · 증거 보관 {state.rules.proof_retention_days}일 후 자동 삭제 예정
            </p>
          </div>
          <span className="chip bg-okay-soft text-okay-dark">광고 0개</span>
        </div>

        {/* 자녀 중단 수단 — 부모 동의와 분리된 자녀 본인 권리 */}
        <div className="mt-3 rounded-xl border border-line bg-slate-50 p-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-ink">내 증거·수집 설정 (자녀 중단 수단)</div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-subink">
                선택 스냅샷(320px 랜덤)은 <b>{snapshotRuleText}</b>. 내가 중단 스위치를 켜면 부모님 설정과 상관없이
                수집되지 않아요. 저장된 결과 인증은 각 기록에서 바로 삭제할 수 있어요.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={state.childCollectionPaused}
              onClick={() => setChildCollectionPaused(!state.childCollectionPaused)}
              className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                state.childCollectionPaused ? 'bg-warn' : 'bg-slate-300'
              }`}
              data-testid="child-collection-toggle"
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
                  state.childCollectionPaused ? 'left-[22px]' : 'left-0.5'
                }`}
              />
            </button>
          </div>
          <p className={`mt-1.5 text-[11px] font-semibold ${state.childCollectionPaused ? 'text-warn-dark' : 'text-muted'}`}>
            {state.childCollectionPaused ? '지금은 선택 스냅샷 수집이 중단돼 있어요.' : '선택 스냅샷 수집 대기 상태예요.'}
          </p>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                filter === f.key ? 'bg-ink text-white' : 'bg-slate-100 text-subink hover:bg-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        {sessions.map((s) => (
          <SessionCard key={s.id} session={s} allowDeleteProof />
        ))}
        {sessions.length === 0 && (
          <div className="card card-pad text-center text-xs text-muted">
            이 조건에 맞는 기록이 없어요.
          </div>
        )}
      </section>
    </div>
  );
}
