import { useAppState } from '../data/mockStore';
import { formatKoreanDateTime, formatRuleValue } from '../lib/format';

/** 규칙 변경 이력 — 부모·자녀 양쪽 화면에 같은 내역이 노출된다 (공동 설정 · 투명성) */
export function RuleHistoryList({ limit }: { limit?: number }) {
  const state = useAppState();
  const rows = limit ? state.ruleHistory.slice(0, limit) : state.ruleHistory;

  if (rows.length === 0) {
    return <p className="text-xs text-muted">아직 변경 이력이 없어요.</p>;
  }

  return (
    <ul className="divide-y divide-line">
      {rows.map((rc) => (
        <li key={rc.id} className="flex flex-wrap items-center justify-between gap-1 py-2 text-xs">
          <div className="min-w-0">
            <span className="font-bold text-ink">{rc.label}</span>
            <span className="ml-2 text-subink">
              <span className="num line-through decoration-muted/60">{formatRuleValue(rc.field, rc.old_value)}</span>
              <span className="mx-1 text-muted">→</span>
              <span className="num font-semibold text-ink">{formatRuleValue(rc.field, rc.new_value)}</span>
            </span>
          </div>
          <div className="text-[11px] text-muted">
            {rc.changed_by_name} · {formatKoreanDateTime(rc.changed_at)}
          </div>
        </li>
      ))}
    </ul>
  );
}
