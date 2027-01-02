import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import {
  QUOTE_PREFS_STORAGE_KEY,
  formatQuoteAttribution,
  parseQuotesFile,
  type QuoteItem,
} from '../src/lib/quotes';
import { APP_VERSION } from '../src/lib/version';

const read = (path: string): string => readFileSync(path, 'utf8');

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = `${dir}/${name}`;
    if (statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

interface MemStorage {
  data: Record<string, string>;
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
  clear: () => void;
  key: (index: number) => string | null;
  readonly length: number;
}

function makeStorage(initial: Record<string, string> = {}): MemStorage {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem: (key: string) => (key in data ? data[key] : null),
    setItem: (key: string, value: string) => {
      data[key] = String(value);
    },
    removeItem: (key: string) => {
      delete data[key];
    },
    clear: () => {
      for (const k of Object.keys(data)) delete data[k];
    },
    key: (index: number) => Object.keys(data)[index] ?? null,
    get length() {
      return Object.keys(data).length;
    },
  };
}

async function loadQuotesLib(storage: MemStorage) {
  vi.resetModules();
  vi.stubGlobal('localStorage', storage);
  return await import('../src/lib/quotes');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const FILE = JSON.parse(read('public/quotes.json')) as {
  quotesVersion: string;
  updatedAt?: string;
  quotes: Array<{
    id: string;
    audience: string;
    theme: string;
    text: string;
    author: string;
    source?: string;
    addedAt: string;
    active: boolean;
  }>;
};
const CHILD = FILE.quotes.filter((q) => q.audience === 'child');
const PARENT = FILE.quotes.filter((q) => q.audience === 'parent');

// ---------------------------------------------------------------------------
// A. public/quotes.json — v2.0.24 진짜 명언·책 발췌 계약
// ---------------------------------------------------------------------------
describe('v2.0.24 진짜 명언 — public/quotes.json', () => {
  it('quotesVersion = 2027-01-02-v3-real-quotes · 아이용 27개 · 부모용 23개', () => {
    expect(FILE.quotesVersion).toBe('2027-01-02-v3-real-quotes');
    expect(FILE.updatedAt).toBe('2027-01-02');
    expect(CHILD).toHaveLength(27);
    expect(PARENT).toHaveLength(23);
    expect(FILE.quotes).toHaveLength(50);
  });

  it('부모용 p-023 — 칼릴 지브란 〈예언자〉 아이들에 대하여 (2027-01-02 추가)', () => {
    const q = FILE.quotes.find((x) => x.id === 'p-023')!;
    expect(q).toBeTruthy();
    expect(q.audience).toBe('parent');
    expect(q.theme).toBe('parenting');
    expect(q.text).toBe('당신이 아이들을 닮으려 애쓸 수는 있지만, 아이들을 당신처럼 만들려 하지는 마라. 삶은 뒤로 가지 않으며 어제에 머물지도 않으므로.');
    expect(q.author).toBe('칼릴 지브란');
    expect(q.source).toBe('예언자');
    expect(q.addedAt).toBe('2027-01-02');
    expect(q.active).toBe(true);
  });

  it('모든 항목에 author 와 source 가 채워져 있고 id 가 유일하다', () => {
    const ids = new Set<string>();
    for (const q of FILE.quotes) {
      expect(ids.has(q.id), q.id).toBe(false);
      ids.add(q.id);
      expect(q.author.trim().length, q.id).toBeGreaterThan(0);
      expect((q.source ?? '').trim().length, q.id).toBeGreaterThan(0);
      expect(q.text.trim().length, q.id).toBeGreaterThan(0);
      expect(q.active).toBe(true);
    }
  });

  it('AI 가 지어낸 v1 문구와 앱 기능·용돈 언급이 0건이다', () => {
    const oldV1 = [
      '완벽 말고 완료',
      '플렉스',
      '메인 캐릭터',
      '레벨업',
      '집 공기',
      '승인 버튼',
      '용돈은 돈이 아니라',
      '승인 버튼 하나가',
      '잔소리 한 번 참은 게',
      '완벽한 부모 말고',
      '릴스',
      '자양분',
      '버프',
      '통장',
    ];
    const appWords = ['용돈', '타이머', '승인', '레벨업', '플렉스', '캐릭터', '집 공기'];
    for (const q of FILE.quotes) {
      for (const phrase of oldV1) {
        expect(q.text, `${q.id}: ${q.text}`).not.toContain(phrase);
      }
      for (const word of appWords) {
        expect(q.text, `${q.id}: ${q.text}`).not.toContain(word);
      }
    }
    // AI 작문 v1 문장 전체가 새 파일에 하나도 남지 않았다
    const v1Texts = [
      '완벽 말고 완료. 일단 켜면 반은 이긴 거.',
      '오늘 1시간 집중 = 미래의 나한테 던지는 제일 큰 플렉스.',
      '네 인생 메인 캐릭터는 너야. 지금 레벨업 중.',
      '승인 버튼 하나가 오늘 저녁 집 공기를 바꿉니다.',
    ];
    for (const old of v1Texts) {
      expect(FILE.quotes.some((q) => q.text === old)).toBe(false);
    }
  });

  it('아이용 풀에 유명 자기계발서 발췌가 반드시 들어 있다', () => {
    const childSources = CHILD.map((q) => q.source);
    for (const book of [
      '아주 작은 습관의 힘',
      '그릿',
      '원씽',
      '성공하는 사람들의 7가지 습관',
      '타이탄의 도구들',
      '딥 워크',
      '마인드셋',
      '미움받을 용기',
      '시크릿',
    ]) {
      expect(childSources, book).toContain(book);
    }
    const childAuthors = new Set(CHILD.map((q) => q.author));
    for (const author of ['제임스 클리어', '앤절라 더크워스', '게리 켈러·제이 파파산', '스티븐 코비', '팀 페리스', '캘 뉴포트', '캐럴 드웩', '기시미 이치로·고가 후미타케', '론다 번']) {
      expect(childAuthors.has(author), author).toBe(true);
    }
  });

  it('부모용 풀에 검증된 육아·사랑·인간관계 저서가 반드시 들어 있다', () => {
    const parentSources = PARENT.map((q) => q.source);
    for (const book of [
      '예언자',
      '사랑의 기술',
      '아이와 함께 자라는 부모',
      '못 참는 아이 욱하는 부모',
      '엄마가 믿는 만큼 크는 아이',
      '인간관계론',
      '성공하는 사람들의 7가지 습관',
    ]) {
      expect(parentSources, book).toContain(book);
    }
    const parentAuthors = new Set(PARENT.map((q) => q.author));
    for (const author of ['칼릴 지브란', '에리히 프롬', '서천석', '오은영', '기시미 이치로', '데일 카네기']) {
      expect(parentAuthors.has(author), author).toBe(true);
    }
  });

  it('저자-책 제목 짝이 정확하다 (오귀속 방지 고정)', () => {
    const pairOf = (needle: string) => FILE.quotes.find((q) => q.text.includes(needle))!;
    expect(pairOf('목표의 수준까지').author).toBe('제임스 클리어');
    expect(pairOf('목표의 수준까지').source).toBe('아주 작은 습관의 힘');
    expect(pairOf('지속적인 열의').author).toBe('앤절라 더크워스');
    expect(pairOf('지속적인 열의').source).toBe('그릿');
    expect(pairOf('단 하나의 일').source).toBe('원씽');
    expect(pairOf('자극과 반응 사이').source).toBe('성공하는 사람들의 7가지 습관');
    expect(pairOf('깊이 몰입해').source).toBe('딥 워크');
    expect(pairOf('어떤 관점을 택하느냐가').source).toBe('마인드셋');
    expect(pairOf('주어진 것을 어떻게 활용').source).toBe('미움받을 용기');
    expect(pairOf('가장 많이 생각하는 것을 끌어당긴다').source).toBe('시크릿');
    expect(pairOf('살아 있는 화살').source).toBe('예언자');
    expect(pairOf('능동적인 관심').source).toBe('사랑의 기술');
    expect(pairOf('기다리는 것과 아이를 다른 인격체로').author).toBe('오은영');
    expect(pairOf('기다리는 것과 아이를 다른 인격체로').source).toBe('못 참는 아이 욱하는 부모');
    expect(pairOf('부족한 그 모습대로 괜찮습니다').author).toBe('서천석');
    expect(pairOf('부족한 그 모습대로 괜찮습니다').source).toBe('아이와 함께 자라는 부모');
    expect(pairOf('야단치지도 칭찬하지도 말고').source).toBe('엄마가 믿는 만큼 크는 아이');
    expect(pairOf('인정과 격려').source).toBe('인간관계론');
    expect(pairOf('그리고 나무는 행복했습니다').source).toBe('아낌없이 주는 나무');
    expect(pairOf('두려움을 이겨 내는 것').author).toBe('넬슨 만델라');
    expect(pairOf('상상력은 지식보다').author).toBe('알베르트 아인슈타인');
  });

  it('parseQuotesFile 이 author 와 source 를 그대로 보존한다', () => {
    const parsed = parseQuotesFile(FILE)!;
    expect(parsed).not.toBeNull();
    expect(parsed.quotesVersion).toBe('2027-01-02-v3-real-quotes');
    expect(parsed.quotes).toHaveLength(50);
    const first = parsed.quotes[0];
    expect(first.author).toBe('제임스 클리어');
    expect(first.source).toBe('아주 작은 습관의 힘');
    for (const q of parsed.quotes) {
      expect(q.author.length, q.id).toBeGreaterThan(0);
      expect((q.source ?? '').length, q.id).toBeGreaterThan(0);
    }
  });

  it('명언 문장이 컴포넌트에 하드코딩돼 있지 않다', () => {
    const files = sourceFiles('src');
    for (const q of FILE.quotes.slice(0, 12)) {
      for (const f of files) {
        expect(read(f), `${q.id} in ${f}`).not.toContain(q.text);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// B. 출처 표기 헬퍼 · 좋아요 스냅샷(author·source) · 예전 저장값 호환
// ---------------------------------------------------------------------------
describe('v2.0.24 출처 표기 — — 저자, 〈출처〉', () => {
  it("formatQuoteAttribution: source 가 있으면 '— 저자, 〈출처〉', 없으면 '— 저자', 저자가 없으면 빈 문자열", () => {
    expect(formatQuoteAttribution('제임스 클리어', '아주 작은 습관의 힘')).toBe('— 제임스 클리어, 〈아주 작은 습관의 힘〉');
    expect(formatQuoteAttribution('공자', undefined)).toBe('— 공자');
    expect(formatQuoteAttribution('공자', '  ')).toBe('— 공자');
    expect(formatQuoteAttribution('', '아주 작은 습관의 힘')).toBe('');
    expect(formatQuoteAttribution(undefined, undefined)).toBe('');
  });
});

describe('v2.0.24 좋아요 스냅샷 — author·source 함께 저장', () => {
  it('좋아요 저장 시 author·source 스냅샷이 localStorage 에 남고, 원본이 바뀌어도 유지된다', async () => {
    const storage = makeStorage();
    const lib = await loadQuotesLib(storage);
    const quote = FILE.quotes.find((q) => q.audience === 'child')! as QuoteItem;
    expect(lib.toggleQuoteLike(quote, 'mem_child', '2027-01-01T12:00:00.000Z')).toBe(true);
    const saved = JSON.parse(storage.data[QUOTE_PREFS_STORAGE_KEY]) as {
      liked: Array<{ quoteId: string; text: string; author?: string; source?: string; likedAt: string }>;
    };
    expect(saved.liked[0].author).toBe(quote.author);
    expect(saved.liked[0].source).toBe(quote.source);
    expect(saved.liked[0].text).toBe(quote.text);
    // 새로고침해도 스냅샷 유지
    lib.resetQuotePrefsCacheForTest();
    const liked = lib.listLikedQuotes(lib.getQuotePrefs(), 'mem_child', 'child');
    expect(liked[0].author).toBe('제임스 클리어');
    expect(liked[0].source).toBe('아주 작은 습관의 힘');
    lib.unlikeQuote(quote.id, 'mem_child');
    expect(lib.listLikedQuotes(lib.getQuotePrefs(), 'mem_child', 'child')).toHaveLength(0);
  });

  it('source 가 없는 항목도 author 만으로 저장된다', async () => {
    const storage = makeStorage();
    const lib = await loadQuotesLib(storage);
    lib.toggleQuoteLike({ id: 'x1', text: '테스트 문장', audience: 'child', theme: 'study', author: '공자' }, 'mem_child', '2027-01-01T12:00:00.000Z');
    const saved = lib.listLikedQuotes(lib.getQuotePrefs(), 'mem_child', 'child')[0];
    expect(saved.author).toBe('공자');
    expect(saved.source).toBeUndefined();
  });

  it('v1 시절 좋아요 스냅샷(author·source 없음)도 깨지지 않고 그대로 읽힌다', async () => {
    const legacy = {
      version: 1,
      cursors: { child: 0, parent: 0 },
      liked: [
        { quoteId: 'c-001', text: '예전 AI 글귀', audience: 'child', theme: 'study', ownerId: 'mem_child', likedAt: '2027-01-01T01:00:00.000Z' },
      ],
    };
    const storage = makeStorage({ [QUOTE_PREFS_STORAGE_KEY]: JSON.stringify(legacy) });
    const lib = await loadQuotesLib(storage);
    const liked = lib.listLikedQuotes(lib.getQuotePrefs(), 'mem_child', 'child');
    expect(liked).toHaveLength(1);
    expect(liked[0].text).toBe('예전 AI 글귀');
    expect(liked[0].author).toBeUndefined();
    expect(formatQuoteAttribution(liked[0].author, liked[0].source)).toBe('');
  });

  it('새 명언 파일에서 로테이션해도 매번 author 가 있는 항목만 돈다', async () => {
    const storage = makeStorage();
    const lib = await loadQuotesLib(storage);
    const parsed = parseQuotesFile(FILE)!;
    for (let i = 0; i < 30; i += 1) {
      const picked = lib.advanceQuote('child', parsed.quotes)!;
      expect(picked).not.toBeNull();
      expect(picked.audience).toBe('child');
      expect(picked.author.length).toBeGreaterThan(0);
    }
    const parent = lib.advanceQuote('parent', parsed.quotes)!;
    expect(parent.audience).toBe('parent');
    expect(parent.author.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// C. 화면 계약 — 배너·좋아요 목록의 출처 표기
// ---------------------------------------------------------------------------
describe('v2.0.24 화면 계약 — 출처 표시', () => {
  it('QuoteBanner: 문장 아래 — 저자, 〈출처〉 줄을 그리고 data-quote-author 로 노출한다', () => {
    const banner = read('src/components/QuoteBanner.tsx');
    expect(banner).toContain('formatQuoteAttribution');
    expect(banner).toContain('data-testid="quote-author"');
    expect(banner).toContain('data-quote-author={quote.author}');
    expect(banner).toContain('data-quote-source={quote.source');
    expect(read('src/lib/quotes.ts')).toContain('— ${a}, 〈${s}〉');
  });

  it('LikedQuotesPage: 카드마다 — 저자, 〈출처〉 표시(없으면 주제 라벨로 대체)', () => {
    const page = read('src/pages/LikedQuotesPage.tsx');
    expect(page).toContain('formatQuoteAttribution');
    expect(page).toContain('data-testid="liked-quote-author"');
    expect(page).toContain('QUOTE_THEME_LABELS');
    expect(page).toContain('unlikeQuote');
  });

  it('버전 v2.0.24 · sw.js 캐시 v2.0.24 · quotes.json 프리캐시', () => {
    expect(APP_VERSION).toBe('v2.0.25');
    const sw = read('public/sw.js');
    expect(sw).toContain("study-allowance-shell-v2.0.25");
    expect(sw).toContain("new URL('quotes.json', BASE_URL)");
  });
});
