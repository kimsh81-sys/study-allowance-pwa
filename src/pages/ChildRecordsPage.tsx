import { useMemo, useState } from 'react';
import { setChildCollectionPaused, useAppState } from '../data/mockStore';
import { AdSlot } from '../components/AdSlot';
import { PrivacySheet } from '../components/PrivacySheet';
import { SessionCard } from '../components/SessionCard';
import { PRIVACY_COPY } from '../lib/privacyCopy';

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
  const [privacyOpen, setPrivacyOpen] = useState(false);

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
    <div className="space-y-5">
      <section>
        <h1 className="hero-title text-[28px]">내 기록</h1>
        <p className="mt-2 text-[15px] font-medium text-muted">공부한 시간과 적립 내역을 모아 봐요.</p>
      </section>

      <section className="card card-pad">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-[15px] font-bold text-ink">스냅샷 (선택 동의)</div>
            <div
              className={`mt-1 text-[13px] font-semibold ${
                state.childCollectionPaused ? 'text-warn-dark' : 'text-mint-dark'
              }`}
            >
              {state.childCollectionPaused ? '중단됨' : `켜짐 · ${PRIVACY_COPY.snapshotRetentionShort}`}
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="스냅샷 수집 중단"
            aria-checked={state.childCollectionPaused}
            onClick={() => setChildCollectionPaused(!state.childCollectionPaused)}
            className={`relative h-7 w-12 shrink-0 rounded-full transition ${
              state.childCollectionPaused ? 'bg-warn' : 'bg-mint'
            }`}
            data-testid="child-collection-toggle"
          >
            <span
              className={`switch-knob absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${
                state.childCollectionPaused ? 'left-[26px]' : 'left-1'
              }`}
            />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`min-h-[44px] rounded-full px-4 text-[14px] font-semibold transition ${
                filter === f.key ? 'bg-ink text-white' : 'bg-slate-50 text-subink hover:bg-slate-100'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </section>

      <section className="rounded-[24px] bg-slate-50 px-5 py-4" data-testid="child-privacy-note">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[14px] font-medium text-subink">카메라는 기기 안에서만 판정하고, 영상은 저장하지 않아요.</p>
          <button
            type="button"
            onClick={() => setPrivacyOpen(true)}
            className="shrink-0 text-[14px] font-bold text-mint-dark"
          >
            자세히 ›
          </button>
        </div>
        <p className="mt-1 text-[13px] font-medium text-muted">{PRIVACY_COPY.summaryLine}</p>
      </section>

      <section className="space-y-4">
        {sessions.map((s) => (
          <SessionCard key={s.id} session={s} allowDeleteProof />
        ))}
        {sessions.length === 0 && (
          <div className="card card-pad py-10 text-center text-[14px] font-medium text-muted">기록이 없어요.</div>
        )}
      </section>

      <AdSlot placement="child-records" />
      <PrivacySheet open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
    </div>
  );
}
