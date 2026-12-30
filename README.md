# 공부하면 용돈줌 — v1.8 Phase 1 PWA

가족 10팀 검증용 **Phase 1 단일 웹 PWA**입니다. 부모와 자녀가 **하나의 웹앱**을 쓰지만, 라우트·권한·화면이 역할별로 분리되어 있습니다.

- 스택: **Vite + React 18 + TypeScript + Tailwind CSS + PWA manifest** · **Supabase 마이그레이션 SQL**
- Supabase env(`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`)가 없으면 앱 전체가 **로컬 mock store**(`localStorage`)로 동작합니다.
- GitHub 저장소(`kimsh81-sys/study-allowance-pwa`)에 푸시되어 있으며, 빌드 결과물을 담은 `gh-pages` 브랜치로 GitHub Pages(https://kimsh81-sys.github.io/study-allowance-pwa/)에 배포되어 있습니다. Supabase 연결은 아직 미연결 상태입니다.

---

## 1. 로컬 실행법

```bash
cd study-allowance-pwa
npm install        # Node 20+ 권장 (Node 22 LTS 확인)
npm run dev        # http://localhost:5173/start
npm run build      # tsc --noEmit && vite build → dist/
npm run preview    # 프로덕션 빌드 미리보기 (http://localhost:4173)
npm test           # vitest: src/lib/points.ts 순수 로직 검증
```

### mock 체험 안내
- 시작 화면: 첫 방문 `/start` 는 **공부용 시작 흐름**(스플래시 → 간편 로그인 → 역할 선택 → 온보딩 카드: 자녀 3장 / 부모 4장). 온보딩을 마치면 역할별 홈으로 이동하고, 재방문 시에는 기존 시작 화면(초대코드 · 역할 전환)이 보입니다.
- 기존 시작 화면(양방향 초대 · 1회용 초대코드 · 부모 PIN 재인증)은 `/start/account` 또는 재방문 `/start` 에서 열립니다.
- 간편 로그인 버튼(Google · 네이버 · 카카오)은 기본적으로 역할 선택 단계로 이어집니다. Supabase 대시보드에서 Google·카카오 provider 를 켜고 redirect URL 화이트리스트에 배포 주소를 추가한 뒤에만 `VITE_SUPABASE_OAUTH=1` 로 빌드하면 Supabase OAuth 로 리다이렉트합니다(플래그가 꺼져 있으면 `signInWithOAuth` 를 호출하지 않음).
- **부모 재인증 PIN(체험용)**: `1234` (공용 기기 전환 슬롯. `규칙·동의`에서 변경 가능)
- 쓸 수 있는 체험 초대코드: `C-9B3T-6M4R`(학생), `P-4M8D-2X7N`(부모님) — `C-7Q2F-9H3K`는 이미 사용된 코드 예시
- 시드 데이터: 우리 가족(부모 ‘엄마’ · 자녀 ‘지우’), 규칙 `1시간=3,000원 / 주 15,000원 / 월 50,000원 / weekly / 저화질 스냅샷 기본 ON / 7일 보관`, 지난 2주 세션 6건(확정·확인 대기·송금 완료 포함)
- `체험 데이터 초기화` 로 처음 상태로 되돌릴 수 있습니다.

### 라우팅
| 경로 | 화면 | 설명 |
|---|---|---|
| `/start` | `WelcomeFlowPage` / `StartPage` | 첫 방문: 공부용 시작 흐름(스플래시 · 간편 로그인 · 역할 선택 · 온보딩 카드) → 역할별 홈 / 재방문: `StartPage`(아래) |
| `/start/account` | `StartPage` | 양방향 초대(`부모님이에요` / `학생이에요`), 1회용 초대코드, 부모 PIN 재인증, 온보딩 다시 보기 |
| `/child` | `ChildHomePage` | **홈** 탭: 자녀 홈 요약 (문맥 광고) |
| `/child/study` | `ChildStudyPage` + `ChildProofModal` | **공부용** 탭: 타이머 5모드 · 잠깐 쉬기 · PC 인강 모드 · 종료 시 10초 결과 인증 (광고 없음) |
| `/child/records` | `ChildRecordsPage` | **내 기록**: 세션 카드 · 신뢰도 배지 · 증거 삭제 · 스냅샷 수집 중단 · 문맥 광고 |
| `/child/wallet` | `ChildWalletPage` | **내 용돈**: 확정/확인 대기 잔액 · 송금 완료 현황 · append-only 원장 · 규칙 변경 이력 · 문맥 광고 |
| `/child/my` | `ChildMyPage` | **마이** 탭: 프로필 · 내 기록 · 내 용돈 · 역할 전환/초대코드 |
| `/parent/payouts` | `ParentReviewPage` | **홈** 탭: 확인 필요 승인/차감 · 송금 주기별 묶음 · `송금 완료 체크` |
| `/parent/ledger` | `ParentLedgerPage` | **공부용** 탭(부모): 원장 전체 · 상한 사용량 · 지표 |
| `/parent/rules` | `ParentRulesPage` | **규칙**: 단가/주·월 상한/송금 주기/인강 모드/저화질 스냅샷(기본 ON)/보관 기간 · 동의 · 광고 경계 |
| `/parent/my` | `ParentMyPage` | **마이** 탭(부모): 프로필 · 규칙 · 공부 원장 · 역할 전환/초대코드 |

> 하단 탭은 자녀·부모 모두 **`홈 · 공부용 · 운동용(곧 오픈) · 마이`** 이고, `운동용`은 부모-자녀 운동 계약(스쿼트 하루 50개 · 달리기 하루 5km 등) 예고 시트만 띄웁니다(Phase 1 범위 유지).
> `/parent/*` 는 `ParentReauthGate`로 감싸져 있어 부모 PIN 재인증 전에는 열리지 않습니다.

---

## 2. 디렉토리 구조

```
study-allowance-pwa/
├── index.html
├── package.json · vite.config.ts · tsconfig.json · tailwind.config.js · postcss.config.js
├── .env.example
├── public/
│   ├── manifest.webmanifest          # PWA manifest (start_url=/start, standalone)
│   ├── sw.js                         # 프로덕션 전용 최소 서비스 워커
│   └── icons/ (192, 512, maskable, apple-touch)
├── src/
│   ├── main.tsx · App.tsx · index.css · vite-env.d.ts
│   ├── types/v18.ts                  # 도메인 타입 (SQL과 1:1 대응)
│   ├── lib/
│   │   ├── points.ts                 # 순수 로직: 상한·자동 적립·송금 주기 묶기
│   │   ├── ads.ts                    # 자녀 문맥 광고(추적 없음) · 타이머 중 비노출 규칙
│   │   ├── onboarding.ts             # 공부용 온보딩 문구 · 금지 문구 · 진행 상태(localStorage) · 하단 탭 정의
│   │   ├── format.ts                 # 원화/시간/날짜 포맷
│   │   └── supabaseClient.ts         # env 미설정 시 mock fallback
│   ├── data/mockStore.ts             # 로컬 mock state/store (localStorage)
│   ├── components/
│   │   ├── GongbuyongMascot.tsx      # 공부용 아기 공룡 인라인 SVG(변형 7종) + 아바타
│   │   ├── RoleAvatar.tsx            # 역할 선택 카드용 부모/학생 아바타
│   │   ├── BottomNav.tsx             # 하단 탭(홈 · 공부용 · 운동용 곧 오픈 · 마이) + 운동용 예고 시트
│   │   ├── ConfidenceBadge.tsx       # good(양호) / needs_review(확인 필요)
│   │   ├── BalanceThreeTier.tsx      # 확정 / 확인 대기
│   │   ├── TransferHelperCard.tsx    # 금액·계좌 복사, 토스 딥링크, 송금 완료 체크
│   │   ├── AdSlot.tsx                # 부모 비개인맞춤 광고 자리 + 자녀 학습 문맥 광고
│   │   ├── SessionCard.tsx           # 세션 카드 + 신뢰도 배지 + 결과 인증
│   │   ├── RuleHistoryList.tsx       # 규칙 변경 이력 (양쪽 노출)
│   │   └── RoleLayout.tsx            # 자녀/부모 레이아웃 + 부모 재인증 게이트
│   └── pages/
│       ├── WelcomeFlowPage.tsx       # 스플래시 · 간편 로그인 · 역할 선택 · 온보딩 카드(자녀 3 / 부모 4)
│       ├── StartPage.tsx             # 기존 시작 화면(초대코드 · 역할 전환 · 체험 PIN)
│       ├── ChildHomePage.tsx · ChildStudyPage.tsx · ChildProofModal.tsx
│       ├── ChildRecordsPage.tsx · ChildWalletPage.tsx · ChildMyPage.tsx
│       ├── ParentReviewPage.tsx · ParentLedgerPage.tsx · ParentRulesPage.tsx · ParentMyPage.tsx
├── supabase/migrations/001_init_v1_8.sql
└── tests/logic.test.ts · tests/onboarding.test.ts   # vitest: 로직 · 문맥 광고 · 스냅샷 기본값 · 온보딩 문구/금지 문구/하단 탭/진행 상태
```

---

## 3. Supabase 연결법

1. Supabase 프로젝트를 만들고 SQL Editor 또는 CLI로 마이그레이션을 적용합니다.
   ```bash
   supabase db push          # 또는 대시보드 SQL Editor에 001_init_v1_8.sql 붙여넣기
   ```
   마이그레이션은 **멱등이 아닌 1회용**입니다(제약·정책·트리거 생성). 새 프로젝트에 한 번 적용합니다.
2. `.env.example` 을 `.env.local` 로 복사하고 값을 채웁니다.
   ```bash
   VITE_SUPABASE_URL=https://<project-ref>.supabase.co
   VITE_SUPABASE_ANON_KEY=<anon key>
   ```
   값이 있으면 시작 화면 배지가 `Supabase 연결됨`으로 바뀝니다. (현재 UI 데이터는 mock store를 사용하며, Supabase 연동 어댑터는 다음 단계입니다 — 아래 “남은 연동” 참고)
3. Storage: 비공개 버킷 `study-proofs`(결과 인증 사진) / 선택 시 `study-snapshots` 를 만들고, SQL 파일 하단 **11. Storage 메모**의 정책을 적용합니다. 경로 규칙은 `{family_id}/{child_id}/{session_id}/{filename}`.
4. Auth: Supabase Auth(이메일 OTP 등)로 로그인한 뒤 `auth.uid()` 가 `family_members.user_id` 와 연결됩니다.

### DB가 강제하는 v1.8 규칙 (RPC)
| RPC | 호출자 | 하는 일 |
|---|---|---|
| `create_family(name, display_name)` | 부모 | families + parent member + 기본 rules 생성 |
| `redeem_family_invite(code, display_name, birth_date)` | 초대받은 사람 | 1회용·만료·역할 검사 후 구성원 등록 |
| `finish_study_session(...)` | 자녀 | 세션 저장 + 주/월 상한 적용 + **포인트 자동 적립**(`auto_credited=true`) |
| `submit_study_proof(...)` | 자녀 | 결과 인증 저장 — `child_confirmed_at` 필수, `expires_at` 자동 계산 |
| `approve_pending_credit(session_id, deduct, memo)` | 부모 | 확인 필요 세션 승인/차감 |
| `resolve_study_dispute` | — | 제거됨 (이의신청 없음) |
| `mark_payout_sent(payout_request_id, transfer_ref)` | 부모 | **송금 완료 체크** — confirmed → paid_out 원장 기입 + `marked_sent` |

- `point_ledger` 는 **append-only**: `UPDATE/DELETE/TRUNCATE` 트리거가 예외를 던집니다. 상태 변화는 반대 기입 행(같은 `transfer_group_id`)으로만 기록합니다.
- 버킷: `pending`(확인 대기) / `confirmed`(확정) / `paid_out`(송금 완료).
- 전 테이블 **RLS 활성화**. 조회는 가족 구성원 전체(양쪽 동일 데이터 공개), 쓰기는 부모/자녀 역할별로 분리되어 있습니다.
  - `consent_records`: `guardian_under14`는 부모만, `child_notice_self`·`child_collection_pause`는 자녀 본인만 수정.
  - `study_proofs` / `optional_snapshots`: 자녀 본인만 업로드·삭제, 부모는 조회만.

---

## 4. v1.8 핵심 설계 원칙 (코드·SQL 1:1 반영)

1. **역할 분리 라우팅**
   - `/start` 첫 방문: 공부용 시작 흐름(스플래시 · 간편 로그인 · 역할 선택 · 온보딩 카드 — 자녀 3장 / 부모 4장, 건너뛰기 가능). 크림 톤(`#FAF7F2`) + 민트 포인트 + Pretendard
   - `/start/account` (및 재방문 `/start`): 양방향 초대(부모→자녀 / 자녀→부모), 1회용 코드(24시간 만료)
   - `/child/*` 하단 4탭: 홈 · 공부용 · 운동용(곧 오픈) · 마이(내 기록 · 내 용돈으로 연결)
   - `/parent/*` 하단 4탭: 홈(승인·송금) · 공부용(원장) · 운동용(곧 오픈) · 마이(규칙 · 전환)
   - 공용 기기 전환 시 **부모 PIN 재인증 슬롯** (`RoleLayout.tsx` `ParentReauthGate`, `StartPage.tsx`)
   - 온보딩 완료 여부는 `localStorage`(`study-allowance-v1.8-gongbuyong-onboarding`)에 저장되어 재방문 사용자는 기존 시작 화면으로 바로 이어짐
2. **포인트 자동 적립 & 송금 주기**
   - 기본 단가 `rate_per_hour = 3000` (1시간 = 3,000원), 10원 단위 내림
   - **주/월 상한 공동 설정** → `rules` + `rule_change_history`(변경 이력 양쪽 노출: `RuleHistoryList` — `/child/wallet`, `/parent/rules`, `/child` 홈)
   - 세션 종료 시 **자동 적립** (`auto_credited=true`) — `points.ts buildAutoCreditEntry` / SQL `finish_study_session`
   - 실제 송금은 부모가 토스/은행 앱에서 직접 → **`송금 완료 체크`** (`TransferHelperCard`: 금액 복사 · 계좌 복사 · 토스 딥링크(휴대폰) · 확인 단계 · `mark_payout_sent`)
   - 송금 주기 기본 **`weekly`**(주 1회 묶음), 선택 **`daily`**(매일 묶음) — `buildPayoutBuckets`
3. **AI·센서 역할 (심판관 X → 신뢰도 배지)**
   - 타이머 5모드 `25_5 / 50_10 / 90_20 / custom / free` + **잠깐 쉬기**(일시정지)
   - **PC 인강 모드(안 A)** — 선택적 `getDisplayMedia` 화면 공유는 **기본 OFF**
   - **세션 신뢰도 배지** `good`(양호) / `needs_review`(확인 필요) — `ConfidenceBadge`, `evaluateSessionConfidence`
   - **이의신청 없음** — 흐름은 `공부 완료 → 포인트 자동 적립 → 부모 확인/직접 송금 체크`로 단순하다
4. **증거 중심**
   - 종료 시 10초 **`오늘 공부 결과 인증`** (`ChildProofModal`): 푼 문제 사진 1장 **또는** 1줄 핵심 요약
   - **업로드 전 자녀 본인 확인 체크** 필수(`child_confirmed_at`)
   - **보관 기간·삭제 예정일 명시**(`expires_at`), 자녀가 ‘기록’에서 직접 삭제 가능
   - 10초 안에 인증을 시작하지 않으면 인증 없이 종료 → `needs_review` → 확인 대기(pending)
   - **저화질 스냅샷(순공 60분당 랜덤 최대 3장, 촬영 후 7일 자동 삭제)은 기본 ON** — 자녀가 ‘기록’에서 수집 중단 가능
5. **수익 모델 & 법규 경계**
   - 구독 9,900원 폐기 → **무료 기본** + 향후 별도 **‘정산·기록 서비스 이용료’ 슬롯**. **용돈 송금액에서 차감 절대 금지**(원장에 이용료 차감 타입 없음, `payout_requests.amount` = 송금액 그대로)
   - 광고는 **부모 화면 비개인맞춤 자리** + **자녀 홈·기록·용돈 하단 학습 문맥 광고(개인 추적 없음, 목업)**. 공부 탭(`/child/study`)에는 광고가 없고, 공부 타이머 진행/일시정지 중에는 자녀 광고를 렌더링하지 않는다 (`src/lib/ads.ts`)
   - 만 14세 미만 **법정대리인 동의** + **자녀 본인 고지·동의·중단 수단 분리** (`consent_records`, `ParentRulesPage`, `ChildRecordsPage`)
   - **양쪽 동일 데이터 공개 원칙** — 모든 기록 SELECT RLS가 가족 구성원 전체에 열려 있고, 아이 화면에서도 부모와 같은 원장·기록을 봅니다
6. **성공 지표 계측 준비**
   - 이벤트 로그 `phase1_metrics_events` (invite_created/redeemed, session_completed, proof_submitted, review_approved/deducted, cap_reached, payout_marked_sent)
   - 뷰 `phase1_weekly_metrics` (가족 × 주), `phase1_kpi_summary` (지표 3종 요약)

### 화면 인증 지속성 집계 — confirmed / pending 재계산용 payload

250ms 샘플 루프가 세션 동안 숫자만 세고, 종료 시 두 비율로만 `confirmed` / `pending` 을 가른다(자녀에게 추가 확인·입력 없음, 미달은 차감·반려가 아니라 확인 대기).

- 기본 임계값 (`src/lib/focusPose.ts`): `MIN_COVERAGE_RATIO = 0.50`, `MIN_FOCUS_RATIO = 0.70`, `MIN_FOCUS_SAMPLES = 4`
- `coverageRatio = sampledMs / focusDurationMs` — 집중 시간 중 카메라가 실제 얼굴 샘플을 잡은 비율
- `focusRatio = focusSamples / totalSamples` — 얼굴 없음·경고도 분모에 포함
- `evaluateFocusVerification(agg, thresholds?)` → `{ verified, bucket: 'confirmed' | 'pending', reason, coverageRatio, focusRatio }`
- 사유 문구 예: `화면 인증 82% · 커버리지 76%` / `화면 인증 커버리지 부족 (12%)` / `화면 인증 순공 비율 낮음 (45%)` / `화면 인증 샘플 부족 (3개)`

Supabase 후속 마이그레이션에서 종료 RPC가 클라이언트의 `p_confidence_level` 을 그대로 믿지 않고 같은 카운터로 버킷을 다시 계산하도록 아래 필드를 받으면 된다.

| `FocusAggregation` 필드 | 제안 컬럼 | 의미 |
|---|---|---|
| `totalSamples` | `focus_total_samples` | 집중 중 판정 루프 전체 샘플 수 (얼굴 없음 포함) |
| `focusSamples` | `focus_focus_samples` | 순공 판정 샘플 수 |
| `noFaceSamples` | `focus_no_face_samples` | 얼굴 없음 샘플 수 |
| `warningSamples` | `focus_warning_samples` | 경고 판정 샘플 수 |
| `awayCount` | `focus_away_count` | 앱 이탈(`visibilitychange` hidden) 횟수 |
| `sampledMs` | `focus_sampled_ms` | 카메라 얼굴 샘플 누적 시간(ms) |
| `focusDurationMs` | `focus_duration_ms` | 집중 phase 순공 시간(ms) |
| `coverageRatio` | `coverage_ratio` | `sampledMs / focusDurationMs` (0~1) |
| `focusRatio` | `focus_ratio` | `focusSamples / totalSamples` (0~1) |

종료 시 세션에 `focus_metrics`(위 객체 전체)가 남고, `session_completed` 이벤트 payload에도 `focus_ratio`·`coverage_ratio`·`total_samples`·`focus_samples`·`no_face_samples` 가 기록된다. 영상·랜드마크는 저장·전송하지 않는다.

---

## 5. Phase 1 검증 지표 3종

목표: **가족 10팀** 2주 검증.

| 지표 | 정의 | SQL에서 보는 곳 |
|---|---|---|
| ① **2주차 승인→실제 송금 완료 가족 비율** | 가입 후 2번째 주에 적립(승인)이 있었던 가족 중, 그 주에 실제 `송금 완료 체크`까지 간 가족 비율 | `phase1_kpi_summary.week2_approved_to_sent_family_rate` (`phase1_weekly_metrics.approved_to_sent`) |
| ② **상한 소진 후 복귀율** | 상한으로 금액이 잘린 가족-주 중, 다음 7일 안에 다시 공부 세션을 완료한 비율 | `phase1_kpi_summary.cap_return_rate` (`cap_exhausted`, `returned_after_cap`) |
| ③ **확인 필요 비율** | 전체 세션 중 `확인 필요(needs_review)` 세션 비율 | `phase1_kpi_summary.needs_review_rate` (`needs_review_rate`) |

```sql
-- 전체 요약
select * from public.phase1_kpi_summary;

-- 가족 × 주 상세
select family_id, week_start, family_week_no, sessions_completed, needs_review_sessions,
       needs_review_rate, credited_amount, payout_sent_amount,
       approved_to_sent, cap_exhausted, returned_after_cap
from public.phase1_weekly_metrics
order by family_id, week_start;

-- 2주차 승인→송금 완료 가족 목록
with fw as (select family_id, min(week_start) as w1 from public.phase1_weekly_metrics group by family_id)
select m.family_id, m.week_start, m.credited_amount, m.payout_sent_amount, m.approved_to_sent
from public.phase1_weekly_metrics m
join fw on fw.family_id = m.family_id and m.week_start = fw.w1 + 7
where m.credited_amount > 0;
```

앱의 `/parent/ledger` 하단에서도 같은 이벤트의 **로컬 미리보기**(완료 세션 · 확인 필요 · 상한 도달 · 송금 체크)를 볼 수 있습니다.

---

## 6. 디자인 시스템

- 라이트 테마, 모바일 우선 + PC 반응형(최대 폭 `max-w-3xl`/`max-w-5xl`)
- 웹폰트: **Pretendard Variable**(dynamic subset) — jsDelivr CDN 로드 (`index.html`), `tailwind.config.js` `fontFamily.sans` 최우선 적용
- 토큰: 배경 `#F8FAFC` · 브랜드 그린 `#16A34A` · 주의 앰버 `#D97706` · 위험 레드 `#DC2626` · 정보 블루 `#2563EB` · 테두리 `#E2E8F0`
- 모든 금액·시간·개수 숫자에 **`tabular-nums`** (`num` 클래스)
- 하단 3탭 내비게이션(모바일), 상단 헤더에 `기기 전환` 버튼

---

## 7. 검증 상태 · 남은 연동

### 이 저장소에서 확인한 것
- `npm install` → `npm run build`(TypeScript 타입 검사 + Vite 프로덕션 빌드) 통과
- `npm test` (vitest) 통과: 주/월 상한 계산 · 포인트 자동 적립 · 확인 후 승인/차감 · 송금 주기 묶기(weekly/daily) · 송금 완료 체크 · 자녀 문맥 광고 선택/타이머 중 비노출 · 저화질 스냅샷 기본 ON (24개 테스트)
- 프로덕션 빌드(`vite preview`)·GitHub Pages 라이브에서 주요 흐름을 확인: `/start` → 학생 진입 → 공부 타이머 → 10초 결과 인증 → 자동 적립 → 기록/용돈 → 부모 PIN → 확인 필요 승인/차감 → 송금 완료 체크 → 원장 → 규칙 저장. 자녀 홈·기록·용돈 하단 문맥 광고 노출, 공부 탭 및 타이머 진행 중 비노출, 저화질 스냅샷 기본 ON 확인
- `supabase/migrations/001_init_v1_8.sql` 은 PostgreSQL 파서(pglast)로 구문 검증(136개 문장), **실제 Supabase/PostgreSQL 인스턴스에는 미적용**

### 아직 확인·연동하지 않은 것
- **실제 Supabase 프로젝트 URL / ANON KEY** — 없음. `.env.local` 에 넣고 마이그레이션을 적용한 뒤, `src/data/mockStore.ts` 의 데이터 접근을 `supabase.rpc(...)` / 테이블 쿼리 어댑터로 교체하는 작업이 남아 있습니다(UI·타입·SQL 시그니처는 맞춰 두었습니다).
- **Supabase Auth 로그인 UI**(이메일 OTP 등) — 미구현. 현재는 mock 역할 전환 + 부모 PIN 재인증만 있습니다.
- **MediaPipe 실카메라 기기 테스트** — 미연동. 앱에는 `PC 인강 모드(안 A)` 토글과 신뢰도 판정 휴리스틱(타이머·잠깐 쉬기·결과 인증 기반)만 있고, 카메라 착석 감지/yaw·pitch 감지는 Phase 1.5 연결 예정입니다. 화면 공유(`getDisplayMedia`)는 선택 버튼으로 실제 브라우저 API를 호출합니다.
- **토스 딥링크 실기기 동작** — `supertoss://send?amount=...&bank=...&account=...` 링크는 휴대폰에서만 시도되며, 토스 앱 버전에 따라 파라미터가 무시될 수 있어 금액·계좌 원클릭 복사를 함께 제공합니다. 실기기 검증 필요.
- **Storage 버킷/정책** — SQL 하단 메모만 있고 실제 버킷은 만들지 않았습니다. mock 에서는 사진을 `data URL` 로 미리보기만 합니다.
- **보관 기간 만료 자동 삭제 배치** — `expires_at` 필드와 UI 문구만 있고 스케줄러(Edge Function/cron)는 미구현입니다.
- 프로덕션 배포·도메인·HTTPS(서비스 워커/PWA 설치 조건)는 이번 범위 밖입니다.
