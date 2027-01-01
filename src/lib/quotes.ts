// 공부하면 용돈줌 v2.0.23 — 진짜 명언·책 발췌 글귀 (계속 디벨롭하는 자산)
//
// 글귀 원본은 public/quotes.json 하나로 분리한다 — 컴포넌트에 하드코딩하지 않으므로
// 빌드 없이 파일만 바꿔 배포하면 앱은 다음 실행에서 새 글귀를 읽는다 (서비스 워커가 오프라인 캐시에도 포함).
// v2.0.23 부터 AI 작문 문구를 전면 걷어내고 실제 인물의 검증된 명언·책 발췌만 싣는다.
// 항목마다 id·audience·theme·text·author(필수)·source(책/연설 출처, 선택)·addedAt·active 를 둔다.
// 좋아요(❤️)는 localStorage 에 quoteId·text 스냅샷·author·source·likedAt 을 함께 보관해, 나중에 quotes.json 에서
// 글이 비활성화(active:false)되거나 빠져도 '좋아요한 글귀' 목록에서 사라지지 않는다.
import { useSyncExternalStore } from 'react';

export type QuoteAudience = 'child' | 'parent';
export type ChildQuoteTheme = 'study' | 'ambition' | 'future' | 'confidence';
export type ParentQuoteTheme = 'trust' | 'love' | 'parenting';
export type QuoteTheme = ChildQuoteTheme | ParentQuoteTheme;

export interface QuoteItem {
  id: string;
  audience: QuoteAudience;
  theme: QuoteTheme;
  text: string;
  /** 실제 인물 이름 (v2.0.23 필수) */
  author: string;
  /** 책 제목 또는 연설·인터뷰 출처 (선택) */
  source?: string;
  addedAt: string;
  active: boolean;
}

export interface QuotesFile {
  quotesVersion: string;
  updatedAt?: string;
  quotes: QuoteItem[];
}

export const CHILD_QUOTE_THEMES: readonly ChildQuoteTheme[] = ['study', 'ambition', 'future', 'confidence'];
export const PARENT_QUOTE_THEMES: readonly ParentQuoteTheme[] = ['trust', 'love', 'parenting'];

export const QUOTE_THEME_LABELS: Record<QuoteTheme, string> = {
  study: '공부',
  ambition: '야망',
  future: '미래',
  confidence: '자신감',
  trust: '신뢰',
  love: '사랑',
  parenting: '육아',
};

export const QUOTES_FILE_NAME = 'quotes.json';
function baseUrl(): string {
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL;
  return base || '/';
}
export const QUOTES_URL = `${baseUrl()}${QUOTES_FILE_NAME}`;

export const QUOTE_PREFS_STORAGE_KEY = 'study-allowance-quotes-v1';

/** 좋아요한 글귀 1개 — text 스냅샷을 같이 보관해 원본 파일이 바뀌어도 목록이 유지된다 */
export interface LikedQuote {
  quoteId: string;
  text: string;
  /** v2.0.23 — 출처 스냅샷 (예전 좋아요에는 없을 수 있어 선택 필드) */
  author?: string;
  source?: string;
  audience: QuoteAudience;
  theme: string;
  /** 역할별·자녀별(childId) 분리 키 */
  ownerId: string;
  likedAt: string;
}

/** 표기용 출처 한 줄 — '— 제임스 클리어, 〈아주 작은 습관의 힘〉' (source 없으면 저자만) */
export function formatQuoteAttribution(author?: string | null, source?: string | null): string {
  const a = typeof author === 'string' ? author.trim() : '';
  const s = typeof source === 'string' ? source.trim() : '';
  if (!a) return '';
  return s ? `— ${a}, 〈${s}〉` : `— ${a}`;
}

export interface QuotePrefs {
  version: 1;
  /** audience 별 현재 글귀 위치 — 진입/전환 때마다 다음 글로 넘어간다 */
  cursors: Record<QuoteAudience, number>;
  liked: LikedQuote[];
}

export function emptyQuotePrefs(): QuotePrefs {
  return { version: 1, cursors: { child: 0, parent: 0 }, liked: [] };
}

function isAudience(value: unknown): value is QuoteAudience {
  return value === 'child' || value === 'parent';
}

function isQuoteThemeFor(audience: QuoteAudience, value: unknown): value is QuoteTheme {
  if (typeof value !== 'string') return false;
  return audience === 'child'
    ? (CHILD_QUOTE_THEMES as readonly string[]).includes(value)
    : (PARENT_QUOTE_THEMES as readonly string[]).includes(value);
}

/** quotes.json 파싱·검증 — 잘못된 항목은 버리고, 파일 모양이 아니면 null */
export function parseQuotesFile(raw: unknown): QuotesFile | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const version = obj.quotesVersion;
  if (typeof version !== 'string' || !version.trim()) return null;
  if (!Array.isArray(obj.quotes)) return null;
  const seen = new Set<string>();
  const quotes: QuoteItem[] = [];
  for (const entry of obj.quotes) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    const id = typeof e.id === 'string' ? e.id.trim() : '';
    const text = typeof e.text === 'string' ? e.text.trim() : '';
    const audience = e.audience;
    if (!id || seen.has(id) || !text) continue;
    if (!isAudience(audience)) continue;
    if (!isQuoteThemeFor(audience, e.theme)) continue;
    const author = typeof e.author === 'string' ? e.author.trim() : '';
    if (!author) continue; // v2.0.23 — 출처 없는 글귀는 버린다
    const source = typeof e.source === 'string' && e.source.trim() ? e.source.trim() : undefined;
    const addedAt = typeof e.addedAt === 'string' ? e.addedAt : '';
    const active = e.active !== false;
    seen.add(id);
    quotes.push({ id, audience, theme: e.theme as QuoteTheme, text, author, ...(source ? { source } : {}), addedAt, active });
  }
  return {
    quotesVersion: version.trim(),
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
    quotes,
  };
}

// ---------------------------------------------------------------------------
// 글귀 파일 로더 (런타임 fetch · 모듈 캐시 · 구독)
// ---------------------------------------------------------------------------
export interface QuotesState {
  loaded: boolean;
  failed: boolean;
  quotesVersion: string;
  quotes: QuoteItem[];
}

let quotesState: QuotesState = { loaded: false, failed: false, quotesVersion: '', quotes: [] };
let quotesLoadPromise: Promise<void> | null = null;
const quotesListeners = new Set<() => void>();

function notifyQuotes(): void {
  for (const l of quotesListeners) l();
}

export function subscribeQuotes(listener: () => void): () => void {
  quotesListeners.add(listener);
  return () => quotesListeners.delete(listener);
}

export function getQuotesState(): QuotesState {
  return quotesState;
}

export function ensureQuotesLoaded(fetchImpl?: typeof fetch): Promise<void> {
  if (quotesLoadPromise) return quotesLoadPromise;
  const doFetch = fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  if (!doFetch) {
    quotesState = { loaded: true, failed: true, quotesVersion: '', quotes: [] };
    notifyQuotes();
    quotesLoadPromise = Promise.resolve();
    return quotesLoadPromise;
  }
  quotesLoadPromise = doFetch(QUOTES_URL, { cache: 'no-cache' })
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then((raw: unknown) => {
      const parsed = parseQuotesFile(raw);
      if (!parsed) throw new Error('invalid quotes file');
      quotesState = { loaded: true, failed: false, quotesVersion: parsed.quotesVersion, quotes: parsed.quotes };
    })
    .catch(() => {
      quotesState = { loaded: true, failed: true, quotesVersion: '', quotes: [] };
    })
    .then(() => {
      notifyQuotes();
    });
  return quotesLoadPromise;
}

export function useQuotesState(): QuotesState {
  return useSyncExternalStore(subscribeQuotes, getQuotesState, getQuotesState);
}

/** 테스트용 — 로더 캐시 초기화 */
export function resetQuotesStoreForTest(): void {
  quotesState = { loaded: false, failed: false, quotesVersion: '', quotes: [] };
  quotesLoadPromise = null;
  quotesListeners.clear();
}

// ---------------------------------------------------------------------------
// 로컬 선호(좋아요 · 글귀 위치) — localStorage
// ---------------------------------------------------------------------------
let prefsCache: QuotePrefs | null = null;
const prefsListeners = new Set<() => void>();

function sanitizePrefs(raw: unknown): QuotePrefs {
  const base = emptyQuotePrefs();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  const cursors = obj.cursors && typeof obj.cursors === 'object' ? (obj.cursors as Record<string, unknown>) : {};
  const childCursor = Number(cursors.child);
  const parentCursor = Number(cursors.parent);
  base.cursors.child = Number.isFinite(childCursor) && childCursor >= 0 ? Math.floor(childCursor) : 0;
  base.cursors.parent = Number.isFinite(parentCursor) && parentCursor >= 0 ? Math.floor(parentCursor) : 0;
  if (Array.isArray(obj.liked)) {
    const seen = new Set<string>();
    for (const entry of obj.liked) {
      if (!entry || typeof entry !== 'object') continue;
      const e = entry as Record<string, unknown>;
      const quoteId = typeof e.quoteId === 'string' ? e.quoteId : '';
      const text = typeof e.text === 'string' ? e.text : '';
      const audience = e.audience;
      const ownerId = typeof e.ownerId === 'string' ? e.ownerId : '';
      const likedAt = typeof e.likedAt === 'string' ? e.likedAt : '';
      if (!quoteId || !text || !isAudience(audience) || !ownerId || !likedAt) continue;
      const dedupe = `${ownerId}|${quoteId}`;
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      const author = typeof e.author === 'string' && e.author.trim() ? e.author.trim() : undefined;
      const source = typeof e.source === 'string' && e.source.trim() ? e.source.trim() : undefined;
      base.liked.push({
        quoteId,
        text,
        ...(author ? { author } : {}),
        ...(source ? { source } : {}),
        audience,
        theme: typeof e.theme === 'string' ? e.theme : '',
        ownerId,
        likedAt,
      });
    }
  }
  return base;
}

export function readQuotePrefsFromStorage(): QuotePrefs {
  try {
    if (typeof localStorage === 'undefined') return emptyQuotePrefs();
    const raw = localStorage.getItem(QUOTE_PREFS_STORAGE_KEY);
    if (!raw) return emptyQuotePrefs();
    return sanitizePrefs(JSON.parse(raw));
  } catch {
    return emptyQuotePrefs();
  }
}

export function getQuotePrefs(): QuotePrefs {
  if (!prefsCache) prefsCache = readQuotePrefsFromStorage();
  return prefsCache;
}

function writeQuotePrefs(next: QuotePrefs): void {
  prefsCache = next;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(QUOTE_PREFS_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // 저장 실패해도 이번 화면에서는 메모리 상태로 동작
  }
  for (const l of prefsListeners) l();
}

export function subscribeQuotePrefs(listener: () => void): () => void {
  prefsListeners.add(listener);
  return () => prefsListeners.delete(listener);
}

export function useQuotePrefs(): QuotePrefs {
  return useSyncExternalStore(subscribeQuotePrefs, getQuotePrefs, getQuotePrefs);
}

/** 테스트용 — localStorage 를 바꾼 뒤 캐시를 다시 읽게 한다 */
export function resetQuotePrefsCacheForTest(): void {
  prefsCache = null;
}

// ---------------------------------------------------------------------------
// 로테이션 · 좋아요
// ---------------------------------------------------------------------------
export function activeQuotesFor(quotes: QuoteItem[], audience: QuoteAudience): QuoteItem[] {
  return quotes.filter((q) => q.active && q.audience === audience);
}

/** 다음 글귀 — 커서를 한 칸 넘기고 그 글귀를 돌려준다 (진입/전환/다음 버튼) */
export function advanceQuote(audience: QuoteAudience, quotes: QuoteItem[]): QuoteItem | null {
  const list = activeQuotesFor(quotes, audience);
  if (list.length === 0) return null;
  const prefs = getQuotePrefs();
  const cursor = prefs.cursors[audience] ?? 0;
  const next = (cursor + 1) % list.length;
  writeQuotePrefs({ ...prefs, cursors: { ...prefs.cursors, [audience]: next } });
  return list[next];
}

/** 화면에 처음 띄울 글귀 — 저장된 커서 자리 (로테이션 없음) */
export function currentQuoteAtCursor(audience: QuoteAudience, quotes: QuoteItem[]): QuoteItem | null {
  const list = activeQuotesFor(quotes, audience);
  if (list.length === 0) return null;
  const cursor = getQuotePrefs().cursors[audience] ?? 0;
  return list[cursor % list.length];
}

export function isQuoteLiked(prefs: QuotePrefs, quoteId: string, ownerId: string): boolean {
  return prefs.liked.some((l) => l.quoteId === quoteId && l.ownerId === ownerId);
}

export interface QuoteLikeTarget {
  id: string;
  text: string;
  audience: QuoteAudience;
  theme: string;
  /** v2.0.23 — 출처 스냅샷 */
  author?: string;
  source?: string;
}

/** 좋아요 토글 — 누르면 quoteId + text 스냅샷 + likedAt 저장, 다시 누르면 해제 */
export function toggleQuoteLike(target: QuoteLikeTarget, ownerId: string, nowIso?: string): boolean {
  const prefs = getQuotePrefs();
  const exists = isQuoteLiked(prefs, target.id, ownerId);
  if (exists) {
    writeQuotePrefs({
      ...prefs,
      liked: prefs.liked.filter((l) => !(l.quoteId === target.id && l.ownerId === ownerId)),
    });
    return false;
  }
  const likedAt = nowIso ?? new Date().toISOString();
  const author = typeof target.author === 'string' && target.author.trim() ? target.author.trim() : undefined;
  const source = typeof target.source === 'string' && target.source.trim() ? target.source.trim() : undefined;
  const entry: LikedQuote = {
    quoteId: target.id,
    text: target.text,
    ...(author ? { author } : {}),
    ...(source ? { source } : {}),
    audience: target.audience,
    theme: target.theme,
    ownerId,
    likedAt,
  };
  writeQuotePrefs({ ...prefs, liked: [entry, ...prefs.liked] });
  return true;
}

/** 내가 좋아요한 글귀 — 최근 누른 순. quotes.json 에서 빠져도 스냅샷으로 남는다 */
export function listLikedQuotes(prefs: QuotePrefs, ownerId: string, audience?: QuoteAudience): LikedQuote[] {
  return prefs.liked
    .filter((l) => l.ownerId === ownerId && (audience ? l.audience === audience : true))
    .slice()
    .sort((a, b) => b.likedAt.localeCompare(a.likedAt));
}

/** 좋아요한 글귀에서 해제 */
export function unlikeQuote(quoteId: string, ownerId: string): void {
  const prefs = getQuotePrefs();
  const next = prefs.liked.filter((l) => !(l.quoteId === quoteId && l.ownerId === ownerId));
  if (next.length === prefs.liked.length) return;
  writeQuotePrefs({ ...prefs, liked: next });
}
