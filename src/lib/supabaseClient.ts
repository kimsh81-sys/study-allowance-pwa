// Supabase 클라이언트 — env(VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)가 없으면 null 을 반환하고
// 앱 전체가 data/mockStore.ts 로 fallback 된다.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

export const isSupabaseConfigured = Boolean(url && anonKey);

export const supabase: SupabaseClient | null =
  isSupabaseConfigured && url && anonKey ? createClient(url, anonKey) : null;

export const dataBackend: 'supabase' | 'mock' = supabase ? 'supabase' : 'mock';

export interface Phase1WeeklyMetricRow {
  family_id: string;
  week_start: string;
  sessions_completed: number;
  approved_families: number;
  payout_marked_sent: number;
  approved_amount: number;
  payout_sent_amount: number;
  disputes_opened: number;
  needs_review_sessions: number;
  cap_exhausted: boolean;
  returned_after_cap: boolean;
  approved_to_sent: boolean;
}

/** phase1_weekly_metrics 뷰 조회 (Supabase 연결 시) */
export async function fetchPhase1WeeklyMetrics(): Promise<Phase1WeeklyMetricRow[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('phase1_weekly_metrics')
    .select('*')
    .order('week_start', { ascending: false });
  if (error) {
    console.warn('[supabase] phase1_weekly_metrics 조회 실패:', error.message);
    return null;
  }
  return data as Phase1WeeklyMetricRow[];
}
