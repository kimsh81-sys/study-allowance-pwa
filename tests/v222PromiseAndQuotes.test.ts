import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error -- @types/node 미설치(번들 의존성 없음). 테스트 런타임(vitest/node)에는 Node 내장 모듈이 있다
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import {
  CHORE_PHOTO_GUIDE,
  CHORE_PHOTO_RETENTION_DAYS,
  formatChangeRequestLine,
  formatPromiseSentence,
  normalizePromiseDraft,
  validateChangeProposal,
} from '../src/lib/promises';
import {
  PHOTO_PROOF_MAX_SIDE,
  computeResizedSize,
  isSanitizedPhotoDataUrl,
  reencodePhotoFile,
  type PhotoCanvasLike,
  type PhotoEncodeDeps,
} from '../src/lib/photoProof';
import {
  CHILD_QUOTE_THEMES,
  PARENT_QUOTE_THEMES,
  QUOTE_PREFS_STORAGE_KEY,
  parseQuotesFile,
  type QuoteItem,
} from '../src/lib/quotes';

const read = (path: string): string => readFileSync(path, 'utf8');
const stripComments = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1').replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '');

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = `${dir}/${name}`;
    if (statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}

const STORAGE_KEY = 'study-allowance-v1.8-mock-v2';
const NOW = 1_800_000_000_000;
const DAY_MS = 24 * 3600 * 1000;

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

type StoreModule = typeof import('../src/data/mockStore');

async function loadFresh(storage: MemStorage, now: number): Promise<StoreModule> {
  vi.resetModules();
  vi.stubGlobal('localStorage', storage);
  const spy = vi.spyOn(Date, 'now').mockReturnValue(now);
  try {
    return await import('../src/data/mockStore');
  } finally {
    spy.mockRestore();
  }
}

async function loadQuotesLib(storage: MemStorage) {
  vi.resetModules();
  vi.stubGlobal('localStorage', storage);
  return await import('../src/lib/quotes');
}

/** 캔버스 재인코딩 테스트용 가짜 JPEG dataURL (원본 바이트·EXIF 없음) */
const FAKE_JPEG_DATAURL = `data:image/jpeg;base64,${'A'.repeat(80)}`;

afterEach(() => {
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// A. 자연어 약속 빌더 — 문장 · 검증
// ---------------------------------------------------------------------------
describe('v2.0.22 자연어 약속 빌더 — 한 줄 문장', () => {
  it('예시 문장 그대로: "1주일에 공부 10시간 → 20,000원" · "하루에 설거지 1회 → 500원"', () => {
    expect(
      formatPromiseSentence({ period: 'weekly', kind: 'study', unit: 'hour', target: 10, amount: 20000 }),
    ).toBe('1주일에 공부 10시간 → 20,000원');
    expect(
      formatPromiseSentence({
        period: 'daily',
        kind: 'other',
        otherLabel: ' 설거지 ',
        unit: 'count',
        target: 1,
        amount: 500,
      }),
    ).toBe('하루에 설거지 1회 → 500원');
    expect(
      formatPromiseSentence({ period: 'monthly', kind: 'exercise', unit: 'count', target: 20, amount: 10000 }),
    ).toBe('한달에 운동 20회 → 10,000원');
  });

  it('기타 이름이 비면 "기타"로, 공부·운동은 kind 단어로', () => {
    expect(
      formatPromiseSentence({ period: 'daily', kind: 'other', otherLabel: '  ', unit: 'count', target: 1, amount: 100 }),
    ).toBe('하루에 기타 1회 → 100원');
  });

  it('빌더 검증: 목표·금액 범위, 기타 이름 길이', () => {
    expect(() =>
      normalizePromiseDraft({ period: 'daily', kind: 'study', unit: 'hour', target: 0, amount: 1000 }),
    ).toThrow();
    expect(() =>
      normalizePromiseDraft({ period: 'daily', kind: 'study', unit: 'hour', target: 1, amount: 0 }),
    ).toThrow();
    expect(() =>
      normalizePromiseDraft({
        period: 'daily',
        kind: 'other',
        otherLabel: '아주아주아주긴이름입니다요',
        unit: 'count',
        target: 1,
        amount: 500,
      }),
    ).toThrow();
  });

  it('결과물 사진 인증은 기타 + 명시적 옵트인일 때만 켜진다 (기본 OFF)', () => {
    // 공부·운동은 photoProofEnabled:true 를 넘겨도 항상 false
    expect(
      normalizePromiseDraft({ period: 'weekly', kind: 'study', unit: 'hour', target: 10, amount: 20000, photoProofEnabled: true })
        .photo_proof_enabled,
    ).toBe(false);
    expect(
      normalizePromiseDraft({ period: 'daily', kind: 'exercise', unit: 'count', target: 10, amount: 1000, photoProofEnabled: true })
        .photo_proof_enabled,
    ).toBe(false);
    // 기타: 옵션 생략(기본값) → false, true 를 명시할 때만 true
    expect(
      normalizePromiseDraft({ period: 'daily', kind: 'other', otherLabel: '설거지', unit: 'count', target: 1, amount: 500 })
        .photo_proof_enabled,
    ).toBe(false);
    expect(
      normalizePromiseDraft({
        period: 'daily',
        kind: 'other',
        otherLabel: '설거지',
        unit: 'count',
        target: 1,
        amount: 500,
        photoProofEnabled: true,
      }).photo_proof_enabled,
    ).toBe(true);
  });

  it('변경 제안 한 줄 — 바뀐 항목만 "10시간 → 7시간 · 20,000원 → 15,000원"', () => {
    expect(formatChangeRequestLine({ prev_target: 10, prev_amount: 20000, proposed_target: 7, proposed_amount: 15000 }, 'hour')).toBe(
      '10시간 → 7시간 · 20,000원 → 15,000원',
    );
    expect(formatChangeRequestLine({ prev_target: 5, prev_amount: 2000, proposed_target: 3, proposed_amount: 2000 }, 'count')).toBe(
      '5회 → 3회',
    );
    expect(formatChangeRequestLine({ prev_target: 10, prev_amount: 20000, proposed_target: 10, proposed_amount: 18000 }, 'hour')).toBe(
      '20,000원 → 18,000원',
    );
    // 지금과 똑같은 제안은 거절
    expect(() => validateChangeProposal({ target: 10, amount: 20000 }, { target: 10, amount: 20000 })).toThrow();
    expect(() => validateChangeProposal({ target: 10, amount: 20000 }, { target: 0, amount: 20000 })).toThrow();
  });

  it('사진 인증 안내는 딱 한 줄 "결과물만 찍어 주세요", 보관은 7일', () => {
    expect(CHORE_PHOTO_GUIDE).toBe('결과물만 찍어 주세요');
    expect(CHORE_PHOTO_RETENTION_DAYS).toBe(7);
  });
});

// ---------------------------------------------------------------------------
// B. 스토어 — 약속 등록 · 변경 제안(사전 협상) · 기타 사진 인증
// ---------------------------------------------------------------------------
describe('v2.0.22 스토어 — 약속 잡기 · 변경 제안 · 사진 인증', () => {
  it('초기 시드에 약속 2개(주간 공부 10시간 20,000원 · 매일 설거지 1회 500원, 사진 인증 켜짐)가 있다', async () => {
    const mod = await loadFresh(makeStorage(), NOW);
    const s = mod.getAppState();
    const mine = s.promises.filter((p) => p.child_id === 'mem_child' && p.active);
    expect(mine).toHaveLength(2);
    const texts = mine.map((p) => formatPromiseSentence({ ...p, otherLabel: p.other_label })).sort();
    expect(texts).toEqual(['1주일에 공부 10시간 → 20,000원', '하루에 설거지 1회 → 500원'].sort());
    const chore = mine.find((p) => p.kind === 'other')!;
    expect(chore.photo_proof_enabled).toBe(true);
    const study = mine.find((p) => p.kind === 'study')!;
    expect(study.photo_proof_enabled).toBe(false);
    // v2.0.24 — 2027-01-01 16:10 승환님 지시로 스냅샷 기본 ON
    expect(s.rules.optional_snapshot_enabled).toBe(true);
  });

  it('createPromiseAction: 결정한 약속이 활성 자녀(childId)에 붙고 기존 규칙·기록은 그대로다', async () => {
    const mod = await loadFresh(makeStorage(), NOW);
    const before = mod.getAppState();
    const created = mod.createPromiseAction({
      period: 'weekly',
      kind: 'other',
      otherLabel: '과학학원 출석',
      unit: 'count',
      target: 5,
      amount: 5000,
      photoProofEnabled: true,
      now: new Date(NOW),
    });
    const after = mod.getAppState();
    expect(created.child_id).toBe('mem_child');
    expect(created.photo_proof_enabled).toBe(true);
    expect(after.promises).toHaveLength(before.promises.length + 1);
    expect(after.promises[0].id).toBe(created.id);
    expect(formatPromiseSentence({ ...created, otherLabel: created.other_label })).toBe('1주일에 과학학원 출석 5회 → 5,000원');
    expect(after.rules).toEqual(before.rules);
    expect(after.sessions).toHaveLength(before.sessions.length);
    // 공부 약속은 사진 인증 옵션을 켜도 저장되지 않는다
    const study = mod.createPromiseAction({
      period: 'daily',
      kind: 'study',
      unit: 'hour',
      target: 1,
      amount: 1000,
      photoProofEnabled: true,
      now: new Date(NOW),
    });
    expect(study.photo_proof_enabled).toBe(false);
  });

  it('자녀가 2명이면 약속은 활성 자녀 id 로 분리된다', async () => {
    const mod = await loadFresh(makeStorage(), NOW);
    const invite = mod.createInvite('child', new Date(NOW));
    const res = mod.redeemInviteLink(invite.code, 'child', '민수', new Date(NOW + 60_000));
    const forSecond = mod.createPromiseAction({
      period: 'daily',
      kind: 'exercise',
      unit: 'count',
      target: 20,
      amount: 1000,
      now: new Date(NOW),
    });
    expect(forSecond.child_id).toBe(res.memberId);
    expect(mod.getAppState().promises.filter((p) => p.child_id === 'mem_child')).toHaveLength(2);
    expect(mod.getAppState().promises.filter((p) => p.child_id === res.memberId)).toHaveLength(1);
  });

  it('약속 삭제는 비활성화(기록 보존)이고 걸려 있던 변경 제안도 닫는다', async () => {
    const mod = await loadFresh(makeStorage(), NOW);
    mod.requestPromiseChangeAction('prm_seed_study', { target: 7, amount: 15000, now: new Date(NOW) });
    mod.removePromiseAction('prm_seed_study', new Date(NOW + 1000));
    const s = mod.getAppState();
    expect(s.promises.find((p) => p.id === 'prm_seed_study')?.active).toBe(false);
    expect(s.promiseChangeRequests.every((r) => r.status !== 'pending')).toBe(true);
  });

  it('변경 제안: 자녀가 보내면 pending, 부모 승인 시 약속 조건이 즉시 바뀐다', async () => {
    const mod = await loadFresh(makeStorage(), NOW);
    const req = mod.requestPromiseChangeAction('prm_seed_study', { target: 7, amount: 15000, now: new Date(NOW) });
    expect(req.status).toBe('pending');
    expect(req.prev_target).toBe(10);
    expect(req.proposed_target).toBe(7);
    expect(req.prev_amount).toBe(20000);
    expect(req.proposed_amount).toBe(15000);
    expect(req.requested_by_name).toBe('지우');
    // 같은 약속에 중복 제안 불가
    expect(() => mod.requestPromiseChangeAction('prm_seed_study', { target: 5, amount: 10000 })).toThrow();
    // 같은 값 제안 불가
    expect(() => mod.requestPromiseChangeAction('prm_seed_chore', { target: 1, amount: 500 })).toThrow();

    const decided = mod.approvePromiseChangeAction(req.id, new Date(NOW + 1000));
    expect(decided.status).toBe('approved');
    expect(decided.decided_by_name).toBe('엄마');
    const promise = mod.getAppState().promises.find((p) => p.id === 'prm_seed_study')!;
    expect(promise.target).toBe(7);
    expect(promise.amount).toBe(15000);
    expect(formatPromiseSentence({ ...promise, otherLabel: promise.other_label })).toBe('1주일에 공부 7시간 → 15,000원');
    // 같은 제안을 두 번 처리할 수 없다
    expect(() => mod.approvePromiseChangeAction(req.id)).toThrow();
    expect(() => mod.rejectPromiseChangeAction(req.id)).toThrow();
  });

  it('변경 제안 거절: 약속 조건은 그대로, 기록은 rejected 로 남는다', async () => {
    const mod = await loadFresh(makeStorage(), NOW);
    const req = mod.requestPromiseChangeAction('prm_seed_study', { target: 3, amount: 10000, now: new Date(NOW) });
    const decided = mod.rejectPromiseChangeAction(req.id, new Date(NOW + 1000));
    expect(decided.status).toBe('rejected');
    const promise = mod.getAppState().promises.find((p) => p.id === 'prm_seed_study')!;
    expect(promise.target).toBe(10);
    expect(promise.amount).toBe(20000);
    // 거절 후 다시 제안할 수 있다
    const again = mod.requestPromiseChangeAction('prm_seed_study', { target: 8, amount: 16000, now: new Date(NOW + 2000) });
    expect(again.status).toBe('pending');
    expect(again.proposed_target).toBe(8);
  });

  it('다른 자녀의 약속에는 변경 제안·사진 제출을 할 수 없다', async () => {
    const mod = await loadFresh(makeStorage(), NOW);
    const invite = mod.createInvite('child', new Date(NOW));
    mod.redeemInviteLink(invite.code, 'child', '민수', new Date(NOW + 60_000));
    expect(() => mod.requestPromiseChangeAction('prm_seed_study', { target: 7, amount: 15000 })).toThrow();
    expect(() => mod.submitChorePhotoAction('prm_seed_chore', { photoDataUrl: FAKE_JPEG_DATAURL })).toThrow();
  });

  it('예전 저장값(약속 필드 없음)은 빈 배열로 마이그레이션되고 기존 기록·규칙은 보존된다', async () => {
    const seedStorage = makeStorage();
    const seed = await loadFresh(seedStorage, NOW);
    const legacy = { ...seed.createInitialState(new Date(NOW)) } as Record<string, unknown>;
    delete legacy.promises;
    delete legacy.promiseChangeRequests;
    delete legacy.choreProofs;
    const storage = makeStorage({ [STORAGE_KEY]: JSON.stringify(legacy) });
    const mod = await loadFresh(storage, NOW);
    const s = mod.getAppState();
    expect(s.promises).toEqual([]);
    expect(s.promiseChangeRequests).toEqual([]);
    expect(s.choreProofs).toEqual([]);
    expect(s.sessions).toHaveLength(6);
    expect(s.rules.rate_per_hour).toBe(3000);
    // 다시 저장된 값에도 새 필드가 들어 있다
    const saved = JSON.parse(storage.data[STORAGE_KEY]) as { promises: unknown[] };
    expect(saved.promises).toEqual([]);
  });

  it('기타 사진 인증: 켜진 기타 약속만, 캔버스 재인코딩 JPEG dataURL 만 받는다', async () => {
    const mod = await loadFresh(makeStorage(), NOW);
    // 공부 약속 거절
    expect(() => mod.submitChorePhotoAction('prm_seed_study', { photoDataUrl: FAKE_JPEG_DATAURL, now: new Date(NOW) })).toThrow();
    // 사진 인증 꺼진 기타 약속 거절
    const offPromise = mod.createPromiseAction({
      period: 'daily',
      kind: 'other',
      otherLabel: '강아지 산책',
      unit: 'count',
      target: 1,
      amount: 300,
      now: new Date(NOW),
    });
    expect(offPromise.photo_proof_enabled).toBe(false);
    expect(() => mod.submitChorePhotoAction(offPromise.id, { photoDataUrl: FAKE_JPEG_DATAURL })).toThrow();
    // 원본 파일 바이트·PNG 등 비정규 dataURL 거절
    expect(() => mod.submitChorePhotoAction('prm_seed_chore', { photoDataUrl: 'data:image/png;base64,AAAA' })).toThrow();
    expect(() => mod.submitChorePhotoAction('prm_seed_chore', { photoDataUrl: 'Exif\u0000\u0000GPS 원본바이트' })).toThrow();
    // 정상 제출 — expires_at = 업로드 + 7일, 기록만 남고 원본 파일명 등은 없다
    const proof = mod.submitChorePhotoAction('prm_seed_chore', { photoDataUrl: FAKE_JPEG_DATAURL, now: new Date(NOW) });
    expect(proof.status).toBe('pending');
    expect(proof.photo_data_url).toBe(FAKE_JPEG_DATAURL);
    expect(proof.photo_purged).toBe(false);
    expect(new Date(proof.expires_at).getTime()).toBe(NOW + 7 * DAY_MS);
    expect(JSON.stringify(proof)).not.toContain('file');
    // 같은 약속에 미처리 사진이 있으면 중복 제출 불가
    expect(() => mod.submitChorePhotoAction('prm_seed_chore', { photoDataUrl: FAKE_JPEG_DATAURL })).toThrow();
  });

  it('부모 승인 즉시 사진 데이터가 완전히 삭제되고 상태 기록만 남는다', async () => {
    const mod = await loadFresh(makeStorage(), NOW);
    const proof = mod.submitChorePhotoAction('prm_seed_chore', { photoDataUrl: FAKE_JPEG_DATAURL, now: new Date(NOW) });
    const decided = mod.approveChoreProofAction(proof.id, new Date(NOW + 5000));
    expect(decided.status).toBe('approved');
    expect(decided.photo_data_url).toBeNull();
    expect(decided.photo_purged).toBe(true);
    expect(decided.decided_at).toBe(new Date(NOW + 5000).toISOString());
    expect(decided.decided_by_name).toBe('엄마');
    const stored = mod.getAppState();
    expect(stored.choreProofs.find((p) => p.id === proof.id)?.photo_data_url).toBeNull();
    expect(JSON.stringify(stored)).not.toContain(FAKE_JPEG_DATAURL);
    // 이미 처리된 사진은 다시 승인/거절하지 않는다
    expect(() => mod.rejectChoreProofAction(proof.id)).toThrow();
  });

  it('부모 거절 즉시 사진 데이터 삭제 — 기록은 rejected, 자녀가 다시 보낼 수 있다', async () => {
    const mod = await loadFresh(makeStorage(), NOW);
    const proof = mod.submitChorePhotoAction('prm_seed_chore', { photoDataUrl: FAKE_JPEG_DATAURL, now: new Date(NOW) });
    const decided = mod.rejectChoreProofAction(proof.id, new Date(NOW + 5000));
    expect(decided.status).toBe('rejected');
    expect(decided.photo_data_url).toBeNull();
    expect(decided.photo_purged).toBe(true);
    expect(JSON.stringify(mod.getAppState().choreProofs)).not.toContain(FAKE_JPEG_DATAURL);
    const again = mod.submitChorePhotoAction('prm_seed_chore', { photoDataUrl: FAKE_JPEG_DATAURL, now: new Date(NOW + 10000) });
    expect(again.status).toBe('pending');
  });

  it('미처리 사진도 7일이 지나면 자동 삭제 — 만료 전 유지, 만료 시 expired + 데이터 삭제', async () => {
    const mod = await loadFresh(makeStorage(), NOW);
    const proof = mod.submitChorePhotoAction('prm_seed_chore', { photoDataUrl: FAKE_JPEG_DATAURL, now: new Date(NOW) });
    // 6일 23시간 뒤 — 아직 살아 있다
    expect(mod.purgeExpiredChoreProofs(NOW + 7 * DAY_MS - 1000)).toBe(0);
    expect(mod.getAppState().choreProofs[0].photo_data_url).toBe(FAKE_JPEG_DATAURL);
    expect(mod.getAppState().choreProofs[0].status).toBe('pending');
    // 정확히 7일 — 자동 삭제
    expect(mod.purgeExpiredChoreProofs(NOW + 7 * DAY_MS)).toBe(1);
    const expired = mod.getAppState().choreProofs.find((p) => p.id === proof.id)!;
    expect(expired.status).toBe('expired');
    expect(expired.photo_data_url).toBeNull();
    expect(expired.photo_purged).toBe(true);
    expect(expired.purged_at).toBe(new Date(NOW + 7 * DAY_MS).toISOString());
    expect(JSON.stringify(mod.getAppState())).not.toContain(FAKE_JPEG_DATAURL);
  });

  it('앱 로드 시 7일 지난 미처리 사진은 저절로 정리된다', async () => {
    const seedStorage = makeStorage();
    const seed = await loadFresh(seedStorage, NOW);
    const state = seed.createInitialState(new Date(NOW));
    const withExpired = {
      ...state,
      choreProofs: [
        {
          id: 'chp_old',
          family_id: 'fam_demo',
          promise_id: 'prm_seed_chore',
          child_id: 'mem_child',
          photo_data_url: FAKE_JPEG_DATAURL,
          status: 'pending' as const,
          created_at: new Date(NOW - 8 * DAY_MS).toISOString(),
          expires_at: new Date(NOW - 1 * DAY_MS).toISOString(),
          decided_at: null,
          decided_by_name: null,
          photo_purged: false,
          purged_at: null,
        },
      ],
    };
    const storage = makeStorage({ [STORAGE_KEY]: JSON.stringify(withExpired) });
    const mod = await loadFresh(storage, NOW);
    const proof = mod.getAppState().choreProofs[0];
    expect(proof.status).toBe('expired');
    expect(proof.photo_data_url).toBeNull();
    expect(proof.photo_purged).toBe(true);
    expect(storage.data[STORAGE_KEY]).not.toContain(FAKE_JPEG_DATAURL);
  });
});

// ---------------------------------------------------------------------------
// C. 사진 재인코딩 — EXIF 제거 · 원본 바이트 미저장
// ---------------------------------------------------------------------------
describe('v2.0.22 기타 사진 — 캔버스 재인코딩(EXIF 제거) · 리사이즈', () => {
  it('긴 변을 최대 1024px 로 비율 유지해 줄인다', () => {
    expect(PHOTO_PROOF_MAX_SIDE).toBe(1024);
    expect(computeResizedSize(2400, 1800)).toEqual({ width: 1024, height: 768 });
    expect(computeResizedSize(1200, 2400)).toEqual({ width: 512, height: 1024 });
    expect(computeResizedSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(computeResizedSize(1024, 768)).toEqual({ width: 1024, height: 768 });
  });

  it('저장 가능한 값은 캔버스가 만든 JPEG dataURL 뿐이다', () => {
    expect(isSanitizedPhotoDataUrl(FAKE_JPEG_DATAURL)).toBe(true);
    expect(isSanitizedPhotoDataUrl('data:image/png;base64,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')).toBe(false);
    expect(isSanitizedPhotoDataUrl('data:image/jpeg;base64,')).toBe(false);
    expect(isSanitizedPhotoDataUrl('\xff\xd8\xff\xe1ExifGPS')).toBe(false);
    expect(isSanitizedPhotoDataUrl(`data:image/jpeg;base64,${'A'.repeat(1_600_000)}`)).toBe(false);
    expect(isSanitizedPhotoDataUrl(null)).toBe(false);
  });

  it('파일 → 캔버스 drawImage(축소) → toDataURL("image/jpeg") 결과만 돌려주고 원본 바이트는 쓰지 않는다', async () => {
    const originalBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x45, 0x78, 0x69, 0x66]); // Exif 헤더가 있는 원본
    const file = new Blob([originalBytes], { type: 'image/jpeg' });
    const calls: { draw?: number[]; toDataUrl?: unknown[] } = {};
    const canvas: PhotoCanvasLike = {
      width: 0,
      height: 0,
      getContext: (id) => {
        expect(id).toBe('2d');
        return {
          drawImage: (_image, dx, dy, dw, dh) => {
            calls.draw = [dx, dy, dw, dh];
          },
        };
      },
      toDataURL: (...args) => {
        calls.toDataUrl = args;
        return FAKE_JPEG_DATAURL;
      },
    };
    const deps: PhotoEncodeDeps = {
      loadImage: async (f) => {
        expect(f).toBe(file);
        return { image: { fake: 'decoded-bitmap' }, width: 2400, height: 1800 };
      },
      createCanvas: (w, h) => {
        expect([w, h]).toEqual([1024, 768]);
        return canvas;
      },
    };
    const result = await reencodePhotoFile(file, deps);
    expect(calls.draw).toEqual([0, 0, 1024, 768]);
    expect(calls.toDataUrl).toEqual(['image/jpeg', 0.82]);
    expect(canvas.width).toBe(1024);
    expect(canvas.height).toBe(768);
    // 결과는 캔버스 재인코딩본 그대로 — 원본 바이트·원본 dataURL 은 어디에도 쓰이지 않는다
    expect(result).toBe(FAKE_JPEG_DATAURL);
    expect(result).not.toContain('Exif');
    expect(result.startsWith('data:image/jpeg;base64,')).toBe(true);
  });

  it('작은 사진은 원본 크기 그대로 캔버스에 다시 그린다', async () => {
    let drawn: number[] = [];
    const deps: PhotoEncodeDeps = {
      loadImage: async () => ({ image: {}, width: 640, height: 480 }),
      createCanvas: (w, h) => ({
        width: w,
        height: h,
        getContext: () => ({
          drawImage: (_i, dx, dy, dw, dh) => {
            drawn = [dx, dy, dw, dh];
          },
        }),
        toDataURL: () => FAKE_JPEG_DATAURL,
      }),
    };
    const result = await reencodePhotoFile(new Blob([new Uint8Array([1, 2, 3])]), deps);
    expect(drawn).toEqual([0, 0, 640, 480]);
    expect(result).toBe(FAKE_JPEG_DATAURL);
  });

  it('photoProof.ts 는 원본을 그대로 읽는 FileReader.readAsDataURL·EXIF 파서를 쓰지 않는다', () => {
    const src = stripComments(read('src/lib/photoProof.ts'));
    expect(src).not.toContain('readAsDataURL');
    expect(src).not.toContain('FileReader');
    expect(src).toContain("canvas.toDataURL('image/jpeg'");
    expect(src).toContain('ctx.drawImage');
    const card = stripComments(read('src/components/ChildPromisesCard.tsx'));
    expect(card).toContain('reencodePhotoFile(file)');
    expect(card).toContain('CHORE_PHOTO_GUIDE');
    expect(card).not.toContain('readAsDataURL');
    expect(card).not.toContain('FileReader');
  });
});

// ---------------------------------------------------------------------------
// D. 핫한 글귀 — public/quotes.json 콘텐츠 계약
// ---------------------------------------------------------------------------
describe('v2.0.24 진짜 명언 글귀 — public/quotes.json', () => {
  const file = JSON.parse(read('public/quotes.json')) as {
    quotesVersion: string;
    updatedAt?: string;
    quotes: Array<{ id: string; audience: string; theme: string; text: string; author: string; source?: string; addedAt: string; active: boolean }>;
  };
  const child = file.quotes.filter((q) => q.audience === 'child');
  const parent = file.quotes.filter((q) => q.audience === 'parent');

  it('quotesVersion 이 있고 모든 항목에 id·audience·theme·text·author·source·addedAt·active 메타 필드가 있다', () => {
    expect(file.quotesVersion).toBe('2027-01-01-v2-real-quotes');
    expect(existsSync('public/quotes.json')).toBe(true);
    for (const q of file.quotes) {
      expect(typeof q.id).toBe('string');
      expect(q.id.length).toBeGreaterThan(0);
      expect(['child', 'parent']).toContain(q.audience);
      expect(typeof q.theme).toBe('string');
      expect(typeof q.text).toBe('string');
      expect(typeof q.author).toBe('string');
      expect(q.author.trim().length).toBeGreaterThan(0);
      expect(typeof q.source).toBe('string');
      expect((q.source ?? '').trim().length).toBeGreaterThan(0);
      expect(typeof q.addedAt).toBe('string');
      expect(q.active).toBe(true);
      expect(q.addedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it('아이용 25~30개 · 부모용 20~25개', () => {
    expect(child.length).toBeGreaterThanOrEqual(25);
    expect(child.length).toBeLessThanOrEqual(30);
    expect(parent.length).toBeGreaterThanOrEqual(20);
    expect(parent.length).toBeLessThanOrEqual(25);
  });

  it('id·문장 중복이 없고, 테마는 아이용(study·ambition·future·confidence) / 부모용(trust·love·parenting)만 쓴다', () => {
    const ids = file.quotes.map((q) => q.id);
    expect(new Set(ids).size).toBe(ids.length);
    const texts = file.quotes.map((q) => q.text);
    expect(new Set(texts).size).toBe(texts.length);
    for (const q of child) expect(CHILD_QUOTE_THEMES).toContain(q.theme);
    for (const q of parent) expect(PARENT_QUOTE_THEMES).toContain(q.theme);
    // 네 가지/세 가지 주제가 모두 들어 있다
    expect(new Set(child.map((q) => q.theme))).toEqual(new Set(CHILD_QUOTE_THEMES));
    expect(new Set(parent.map((q) => q.theme))).toEqual(new Set(PARENT_QUOTE_THEMES));
  });

  it('각 글귀는 짧은 한 줄~짧은 문단(10~90자)', () => {
    for (const q of file.quotes) {
      expect(q.text.length, q.text).toBeGreaterThanOrEqual(10);
      expect(q.text.length, q.text).toBeLessThanOrEqual(90);
    }
  });

  it('AI 작문 티 나는 문구·앱 기능 언급·케케묵은 훈화가 0건이다', () => {
    const banned = [
      '용돈',
      '타이머',
      '승인',
      '플렉스',
      '캐릭터',
      '레벨업',
      '레벨',
      '자양분',
      '버프',
      '힙한',
      '통장',
      '집 공기',
      '완벽 말고 완료',
      '노력은 배신하지 않는다',
      '천리길도 한 걸음부터',
      '믿고 기다려 주세요',
      '명언',
    ];
    for (const q of file.quotes) {
      for (const phrase of banned) {
        expect(q.text, `${q.id}: ${q.text}`).not.toContain(phrase);
      }
      // '공부' 자체는 주제어로 허용하되 앱 기능(앱 화면 속 타이머·용돈·승인 버튼) 언급은 없다
      expect(q.text, `${q.id}: ${q.text}`).not.toMatch(/공부하면\s*용돈줌|앱|버튼/);
    }
  });

  it('parseQuotesFile 이 실제 파일을 그대로 읽고(author·source 포함), author 없는 항목은 걸러 낸다', () => {
    const parsed = parseQuotesFile(file);
    expect(parsed).not.toBeNull();
    expect(parsed!.quotesVersion).toBe('2027-01-01-v2-real-quotes');
    expect(parsed!.quotes).toHaveLength(file.quotes.length);
    expect(parsed!.quotes[0].author).toBe('제임스 클리어');
    expect(parsed!.quotes[0].source).toBe('아주 작은 습관의 힘');
    const mixed = parseQuotesFile({
      quotesVersion: 'x-v1',
      quotes: [
        { id: 'ok', audience: 'child', theme: 'study', text: '좋은 한 줄', author: '제임스 클리어', source: '아주 작은 습관의 힘', addedAt: '2027-01-01', active: true },
        { id: 'ok-author-only', audience: 'child', theme: 'study', text: '저자만 있는 글', author: '공자', addedAt: '2027-01-01', active: true },
        { id: 'no-author', audience: 'child', theme: 'study', text: '저자 없는 글', addedAt: '2027-01-01', active: true },
        { id: 'bad-audience', audience: 'teacher', theme: 'study', text: 'nope', author: 'x', addedAt: '2027-01-01', active: true },
        { id: 'bad-theme', audience: 'child', theme: 'love', text: 'nope', author: 'x', addedAt: '2027-01-01', active: true },
        { id: 'ok', audience: 'child', theme: 'study', text: '중복 id', author: 'x', addedAt: '2027-01-01', active: true },
        { id: 'inactive', audience: 'parent', theme: 'trust', text: '쉬는 글', author: 'x', addedAt: '2027-01-01', active: false },
      ],
    })!;
    expect(mixed.quotes.map((q) => q.id)).toEqual(['ok', 'ok-author-only', 'inactive']);
    expect(mixed.quotes[1].source).toBeUndefined();
    expect(mixed.quotes[2].active).toBe(false);
    expect(parseQuotesFile({ quotes: [] })).toBeNull();
    expect(parseQuotesFile(null)).toBeNull();
  });

  it('글귀 문장이 컴포넌트에 하드코딩돼 있지 않다', () => {
    const files = sourceFiles('src');
    for (const q of file.quotes) {
      for (const f of files) {
        expect(read(f), `${q.text} in ${f}`).not.toContain(q.text);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// E. quotes 라이브러리 — 로테이션 · 좋아요(스냅샷 보존) · 역할/자녀 분리
// ---------------------------------------------------------------------------
const SAMPLE_QUOTES: QuoteItem[] = [
  { id: 'c1', audience: 'child', theme: 'study', text: '첫 번째 아이 글귀입니다', author: '저자 가', source: '첫 번째 책', addedAt: '2027-01-01', active: true },
  { id: 'c2', audience: 'child', theme: 'ambition', text: '두 번째 아이 글귀입니다', author: '저자 나', source: '두 번째 책', addedAt: '2027-01-01', active: true },
  { id: 'c3', audience: 'child', theme: 'future', text: '세 번째 아이 글귀입니다', author: '저자 다', addedAt: '2027-01-01', active: true },
  { id: 'c4', audience: 'child', theme: 'confidence', text: '꺼진 글귀는 건너뜁니다요', author: '저자 라', addedAt: '2027-01-01', active: false },
  { id: 'p1', audience: 'parent', theme: 'trust', text: '첫 번째 부모 글귀입니다', author: '저자 마', source: '부모 책', addedAt: '2027-01-01', active: true },
  { id: 'p2', audience: 'parent', theme: 'love', text: '두 번째 부모 글귀입니다', author: '저자 바', addedAt: '2027-01-01', active: true },
];

describe('v2.0.22 글귀 로테이션(localStorage 커서)', () => {
  it('진입할 때마다 다음 글귀로 넘어가고 활성 글만 돈다 (inactive 제외)', async () => {
    const storage = makeStorage();
    const lib = await loadQuotesLib(storage);
    expect(lib.activeQuotesFor(SAMPLE_QUOTES, 'child').map((q) => q.id)).toEqual(['c1', 'c2', 'c3']);
    expect(lib.activeQuotesFor(SAMPLE_QUOTES, 'child').map((q) => q.id)).not.toContain('c4');
    expect(lib.advanceQuote('child', SAMPLE_QUOTES)?.id).toBe('c2'); // 커서 0 → 1
    expect(lib.advanceQuote('child', SAMPLE_QUOTES)?.id).toBe('c3');
    expect(lib.advanceQuote('child', SAMPLE_QUOTES)?.id).toBe('c1'); // 순환
    expect(lib.advanceQuote('parent', SAMPLE_QUOTES)?.id).toBe('p2');
    // 커서가 localStorage 에 남아 새로 열어도 이어서 돈다
    const saved = JSON.parse(storage.data[QUOTE_PREFS_STORAGE_KEY]) as { cursors: { child: number; parent: number } };
    expect(saved.cursors).toEqual({ child: 0, parent: 1 });
    lib.resetQuotePrefsCacheForTest();
    expect(lib.advanceQuote('child', SAMPLE_QUOTES)?.id).toBe('c2');
  });

  it('글귀 파일은 런타임 fetch(quotes.json)로 읽는다', async () => {
    const storage = makeStorage();
    const lib = await loadQuotesLib(storage);
    expect(lib.QUOTES_URL.endsWith('quotes.json')).toBe(true);
    const realFile = JSON.parse(read('public/quotes.json'));
    let calledUrl = '';
    const fakeFetch = (async (url: string) => {
      calledUrl = url;
      return { ok: true, json: async () => realFile };
    }) as unknown as typeof fetch;
    await lib.ensureQuotesLoaded(fakeFetch);
    const state = lib.getQuotesState();
    expect(calledUrl).toBe(lib.QUOTES_URL);
    expect(state.loaded).toBe(true);
    expect(state.failed).toBe(false);
    expect(state.quotesVersion).toBe('2027-01-01-v2-real-quotes');
    const first = lib.advanceQuote('child', state.quotes);
    expect(first).not.toBeNull();
    expect(realFile.quotes.some((q: QuoteItem) => q.id === first!.id)).toBe(true);
  });
});

describe('v2.0.22 좋아요(❤️) — quoteId + text 스냅샷 + likedAt, 역할·자녀 분리', () => {
  it('하트 토글: 누르면 저장, 다시 누르면 해제', async () => {
    const storage = makeStorage();
    const lib = await loadQuotesLib(storage);
    const target = SAMPLE_QUOTES[0];
    expect(lib.toggleQuoteLike(target, 'mem_child', '2027-01-01T10:00:00.000Z')).toBe(true);
    let prefs = lib.getQuotePrefs();
    expect(lib.isQuoteLiked(prefs, 'c1', 'mem_child')).toBe(true);
    const saved = JSON.parse(storage.data[QUOTE_PREFS_STORAGE_KEY]) as {
      liked: Array<{ quoteId: string; text: string; author?: string; source?: string; likedAt: string; audience: string; ownerId: string }>;
    };
    expect(saved.liked).toHaveLength(1);
    expect(saved.liked[0].quoteId).toBe('c1');
    expect(saved.liked[0].text).toBe(target.text);
    expect(saved.liked[0].author).toBe('저자 가');
    expect(saved.liked[0].source).toBe('첫 번째 책');
    expect(saved.liked[0].likedAt).toBe('2027-01-01T10:00:00.000Z');
    expect(saved.liked[0].ownerId).toBe('mem_child');
    expect(saved.liked[0].audience).toBe('child');
    // 다시 누르면 해제
    expect(lib.toggleQuoteLike(target, 'mem_child')).toBe(false);
    prefs = lib.getQuotePrefs();
    expect(prefs.liked).toHaveLength(0);
    expect(JSON.parse(storage.data[QUOTE_PREFS_STORAGE_KEY]).liked).toHaveLength(0);
  });

  it('아이·부모 역할과 자녀 childId 별로 좋아요가 분리된다', async () => {
    const storage = makeStorage();
    const lib = await loadQuotesLib(storage);
    lib.toggleQuoteLike(SAMPLE_QUOTES[0], 'mem_child', '2027-01-01T10:00:00.000Z');
    lib.toggleQuoteLike(SAMPLE_QUOTES[4], 'mem_parent', '2027-01-01T10:01:00.000Z');
    lib.toggleQuoteLike(SAMPLE_QUOTES[1], 'mem_child2', '2027-01-01T10:02:00.000Z');
    const prefs = lib.getQuotePrefs();
    expect(lib.listLikedQuotes(prefs, 'mem_child', 'child').map((l) => l.quoteId)).toEqual(['c1']);
    expect(lib.listLikedQuotes(prefs, 'mem_parent', 'parent').map((l) => l.quoteId)).toEqual(['p1']);
    expect(lib.listLikedQuotes(prefs, 'mem_child').map((l) => l.quoteId)).toEqual(['c1']);
    expect(lib.listLikedQuotes(prefs, 'mem_child2').map((l) => l.quoteId)).toEqual(['c2']);
    expect(lib.listLikedQuotes(prefs, 'mem_child', 'parent')).toEqual([]);
  });

  it('좋아요한 글귀는 text 스냅샷으로 남아 — 원본이 비활성화·교체돼도 목록에서 사라지지 않는다', async () => {
    const storage = makeStorage();
    const lib = await loadQuotesLib(storage);
    lib.toggleQuoteLike(SAMPLE_QUOTES[0], 'mem_child', '2027-01-01T10:00:00.000Z');
    // 원본 quotes.json 이 바뀌어 그 글이 비활성화되고 다른 글로 교체됨
    const replaced = SAMPLE_QUOTES.filter((q) => q.id !== 'c1');
    expect(lib.activeQuotesFor(replaced, 'child').map((q) => q.id)).not.toContain('c1');
    const liked = lib.listLikedQuotes(lib.getQuotePrefs(), 'mem_child', 'child');
    expect(liked).toHaveLength(1);
    expect(liked[0].quoteId).toBe('c1');
    expect(liked[0].text).toBe('첫 번째 아이 글귀입니다');
    // 새로고침해도(캐시 초기화) 스토리지의 스냅샷 그대로
    lib.resetQuotePrefsCacheForTest();
    expect(lib.listLikedQuotes(lib.getQuotePrefs(), 'mem_child', 'child')[0].text).toBe('첫 번째 아이 글귀입니다');
    // 목록에서 해제
    lib.unlikeQuote('c1', 'mem_child');
    expect(lib.listLikedQuotes(lib.getQuotePrefs(), 'mem_child', 'child')).toHaveLength(0);
  });

  it('최근 좋아요가 목록 맨 위로 온다', async () => {
    const storage = makeStorage();
    const lib = await loadQuotesLib(storage);
    lib.toggleQuoteLike(SAMPLE_QUOTES[0], 'mem_child', '2027-01-01T10:00:00.000Z');
    lib.toggleQuoteLike(SAMPLE_QUOTES[1], 'mem_child', '2027-01-01T11:00:00.000Z');
    expect(lib.listLikedQuotes(lib.getQuotePrefs(), 'mem_child', 'child').map((l) => l.quoteId)).toEqual(['c2', 'c1']);
  });
});

// ---------------------------------------------------------------------------
// F. 화면·소스 계약 — 빌더 · 변경 제안 · 사진 모달 · 글귀 배너 · 좋아요 모아보기
// ---------------------------------------------------------------------------
describe('v2.0.22 화면 계약', () => {
  it('부모 규칙 화면에서 중복 약속 빌더를 빼고 약속 현황을 유지한다 — 빌더 액션은 결정 / 결정 후 하나 더 / 취소다', () => {
    const rules = read('src/pages/ParentRulesPage.tsx');
    expect(rules).not.toContain('PromiseBuilderCard');
    expect(rules).toContain('PromiseListCard');
    const builder = read('src/components/PromiseBuilderCard.tsx');
    expect(builder).toContain('결정 후 하나 더');
    expect(builder).toContain('data-testid="promise-decide"');
    expect(builder).toContain('data-testid="promise-decide-another"');
    expect(builder).toContain('data-testid="promise-cancel"');
    expect(builder).toContain('data-testid="promise-preview"');
    for (const id of [
      'promise-period-${opt.value}',
      'promise-kind-${opt.value}',
      'promise-unit-${opt.value}',
      'promise-amount-input',
      'promise-other-label-input',
      'promise-photo-toggle',
      'promise-target-input',
    ]) {
      expect(builder).toContain(id);
    }
    for (const value of ["value: 'daily'", "value: 'weekly'", "value: 'monthly'", "value: 'study'", "value: 'exercise'", "value: 'other'", "value: 'hour'", "value: 'count'"]) {
      expect(builder).toContain(value);
    }
    // 사진 인증 옵트인 기본값 OFF
    expect(builder).toMatch(/const DEFAULT_DRAFT[\s\S]*?photoProof: false/);
    // 공부·운동에서는 사진 인증 스위치를 아예 보여 주지 않는다
    expect(builder).toContain("draft.kind === 'other' && (");
    expect(builder).toContain('photoProofEnabled: draft.kind === \'other\' && draft.photoProof');
  });

  it('자녀 미션용 화면에 내 약속(변경 제안 · 자랑하기/사진 보내기)이 있고 사후 이의제기 UI 는 없다', () => {
    const mission = read('src/pages/ChildMissionPage.tsx');
    expect(mission).toContain('<ChildPromisesCard />');
    const card = read('src/components/ChildPromisesCard.tsx');
    expect(card).toContain('변경 제안');
    expect(card).toContain('제안 보내기');
    expect(card).toContain('자랑하기 / 사진 보내기');
    expect(card).toContain("promise.kind === 'other' && promise.photo_proof_enabled");
    // 사후 판정 시비(이의제기) UI 금지 — 화면 코드에 그런 버튼·문구가 없다
    for (const f of [...sourceFiles('src/pages'), ...sourceFiles('src/components')]) {
      expect(stripComments(read(f)), f).not.toContain('이의제기');
      expect(stripComments(read(f)), f).not.toContain('이의 제기');
      expect(stripComments(read(f)), f).not.toContain('이의 신청');
    }
  });

  it('부모 정산서 화면에 변경 제안 [승인]/[거절] 1탭과 사진 썸네일→확대 모달→[승인]/[거절]이 있다', () => {
    const review = read('src/pages/ParentReviewPage.tsx');
    expect(review).toContain('ParentPromisesPanel');
    expect(review).toContain('QuoteBanner');
    expect(review).toContain('audience="parent"');
    const panel = read('src/components/ParentPromisesPanel.tsx');
    expect(panel).toContain('approvePromiseChangeAction');
    expect(panel).toContain('rejectPromiseChangeAction');
    expect(panel).toContain('change-approve-');
    expect(panel).toContain('change-reject-');
    expect(panel).toContain('chore-proof-thumb-');
    expect(panel).toContain('data-testid="chore-proof-modal"');
    expect(panel).toContain('data-testid="chore-proof-approve"');
    expect(panel).toContain('data-testid="chore-proof-reject"');
    expect(panel).toContain('approveChoreProofAction');
    expect(panel).toContain('rejectChoreProofAction');
    expect(panel).toContain('purgeExpiredChoreProofs');
  });

  it('글귀 배너: 공부 홈(아이)과 정산서(부모)에 있고, ❤️ 좋아요 버튼(aria-label="좋아요")과 다음 글귀가 있다', () => {
    const study = read('src/pages/ChildStudyPage.tsx');
    expect(study).toContain('QuoteBanner');
    expect(study).toContain('audience="child"');
    expect(study).toContain('ownerId={activeChild.id}');
    const banner = read('src/components/QuoteBanner.tsx');
    expect(banner).toContain('aria-label="좋아요"');
    expect(banner).toContain('aria-label="다음 글귀"');
    expect(banner).toContain('toggleQuoteLike');
    expect(banner).toContain('#E11D48');
    expect(banner).toContain('advanceQuote');
    // 컴포넌트에 글귀 문장을 직접 적지 않는다 — 런타임에 quotes.json 을 읽는다
    expect(banner).toContain('ensureQuotesLoaded');
    expect(banner).toContain('formatQuoteAttribution');
    expect(banner).toContain('data-testid="quote-author"');
    expect(banner).not.toContain('완벽 말고 완료');
  });

  it('마이(자녀·부모)에 "좋아요한 글귀" 메뉴 → /child/quotes · /parent/quotes 모아보기, 빈 목록 문구와 해제 버튼', () => {
    expect(read('src/pages/ChildMyPage.tsx')).toContain('좋아요한 글귀');
    expect(read('src/pages/ChildMyPage.tsx')).toContain("to: '/child/quotes'");
    expect(read('src/pages/ParentMyPage.tsx')).toContain('좋아요한 글귀');
    expect(read('src/pages/ParentMyPage.tsx')).toContain("to: '/parent/quotes'");
    const app = read('src/App.tsx');
    expect(app).toContain('path="quotes" element={<LikedQuotesPage role="child" />}');
    expect(app).toContain('path="quotes" element={<LikedQuotesPage role="parent" />}');
    const page = read('src/pages/LikedQuotesPage.tsx');
    expect(page).toContain('좋아요한 글귀');
    expect(page).toContain('아직 찜한 글귀가 없어요. 마음에 드는 한 줄에 ❤️를 눌러 보세요');
    expect(page).toContain('aria-label="좋아요 해제"');
    expect(page).toContain('unlikeQuote');
    expect(page).toContain('listLikedQuotes');
    expect(page).toContain('formatQuoteAttribution');
    expect(page).toContain('data-testid="liked-quote-author"');
    // 마이 탭 활성 표시
    expect(read('src/lib/onboarding.ts')).toContain("path === '/child/quotes'");
    expect(read('src/lib/onboarding.ts')).toContain("path === '/parent/quotes'");
  });

  it('서비스 워커 프리캐시에 quotes.json 이 포함되고 캐시는 v2.0.24', () => {
    const sw = read('public/sw.js');
    expect(sw).toContain("study-allowance-shell-v2.0.24");
    expect(sw).toContain("new URL('quotes.json', BASE_URL)");
  });
});
