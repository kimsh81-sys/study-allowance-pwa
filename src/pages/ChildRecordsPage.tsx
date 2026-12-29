import { useMemo, useState } from 'react';
import { setChildCollectionPaused, useAppState } from '../data/mockStore';
import { AdSlot } from '../components/AdSlot';
import { SessionCard } from '../components/SessionCard';

type RecordFilter = 'all' | 'needs_review' | 'pending';

const FILTERS: { key: RecordFilter; label: string }[] = [
  { key: 'all', label: '전체' },
  { key: 'pending', label: '확인 대기' },
  { key: 'needs_review', label: '확인 필요' },
];

/** /child/records — 내 기록 */
export function ChildRecordsPage() {
  const state = useAppState();
  const [filter, setFilter] = useState<RecordFilter>('all');

  const sessions = useMemo(() => {
    const sorted = [...state.sessions].sort((a, b) => b.ended_at.localeCompare(a.ended_at));
    switch (filter) {
      case 'needs_review':
        return sorted.filter((s) => s.confidence_level === 'needs_review');
      case 'pending': {
        return sorted.filter((s) => {
          if (s.payout_request_id) return false;
          const pendingNet = state.ledger
            .filter((e) => e.session_id === s.id && e.bucket === 'pending')
            .reduce((sum, e) => sum + e.amount, 0);
          return pendingNet > 0;
        });
      }
      default:
        return sorted;
    }
  }, [state.sessions, state.ledger, filter]);

  return (
    <div className="space-y-4">
      <section className="card card-pad">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-xl font-extrabold tracking-tight text-ink">내 기록</h1>
          <span className="text-[11px] text-muted">{state.rules.proof_retention_days}일 보관</span>
        </div>

        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2.5">
          <div>
            <div className="text-xs font-bold text-ink">스냅샷 수집</div>
            <div className={`text-[11px] font-semibold ${state.childCollectionPaused ? 'text-warn-dark' : 'text-okay-dark'}`}>
              {state.childCollectionPaused ? '중단됨' : '켜짐'}
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="스냅샷 수집 중단"
            aria-checked={state.childCollectionPaused}
            onClick={() => setChildCollectionPaused(!state.childCollectionPaused)}
            className={`relative h-6 w-11 shrink-0 rounded-full transition ${
              state.childCollectionPaused ? 'bg-warn' : 'bg-okay'
            }`}
            data-testid="child-collection-toggle"
          >
            <span
              className={`switch-knob absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
                state.childCollectionPaused ? 'left-[22px]' : 'left-0.5'
              }`}
            />
          </button>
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
          <div className="card card-pad text-center text-xs text-muted">기록이 없어요</div>
        )}
      </section>

      <AdSlot placement="child-records" />
    </div>
  );
}
