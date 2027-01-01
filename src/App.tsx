import { useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ChildLayout, ParentLayout, ParentReauthGate } from './components/RoleLayout';
import { SplashScreen } from './components/SplashScreen';
import { hasCompletedOnboarding, resetOnboardingState } from './lib/onboarding';
import { parseInviteQuery } from './lib/family';
import { StartPage } from './pages/StartPage';
import { WelcomeFlowPage } from './pages/WelcomeFlowPage';
import { InviteJoinPage } from './pages/InviteJoinPage';
import { FamilyManagePage } from './pages/FamilyManagePage';
import { ChildStudyPage } from './pages/ChildStudyPage';
import { ChildRecordsPage } from './pages/ChildRecordsPage';
import { ChildWalletPage } from './pages/ChildWalletPage';
import { ChildMyPage } from './pages/ChildMyPage';
import { ChildMissionPage } from './pages/ChildMissionPage';
import { LikedQuotesPage } from './pages/LikedQuotesPage';
import { ParentReviewPage } from './pages/ParentReviewPage';
import { ParentLedgerPage } from './pages/ParentLedgerPage';
import { ParentRulesPage } from './pages/ParentRulesPage';
import { ParentMissionPage } from './pages/ParentMissionPage';
import { ParentMyPage } from './pages/ParentMyPage';

function LandingRedirect() {
  // v2.0.19 — 앱을 켰을 때는 저장된 역할·진행 중 타이머와 무관하게 항상 첫 화면(/start)부터 보여 준다.
  // (예전에는 currentRole='child' 이면 /child → /child/study 로 곧장 보내, 진행 중 타이머가 있으면
  //  카메라(얼굴) 화면이 앱을 켜자마자 열렸다)
  return <Navigate to="/start" replace />;
}

/**
 * /start — 첫 방문에는 공부용 시작 흐름(스플래시 → 간편 로그인 → 역할 선택 → 온보딩 카드 → 가족 초대 → 가족 구성),
 * 온보딩을 마친 재방문 사용자에게는 기존 시작 화면(역할 전환·초대코드·체험 초기화)을 보여준다.
 * v2.0.21 — `?invite=<token>&role=<child|parent>` 초대 링크로 들어오면 온보딩 여부와 무관하게
 * 홍보 슬라이드 → (역할 선택 없이) 지정된 역할 합류 화면으로 보낸다.
 */
function StartRoute() {
  const location = useLocation();
  const invite = parseInviteQuery(location.search);
  const [onboardingDone, setOnboardingDone] = useState(() => hasCompletedOnboarding());
  if (invite) {
    return <InviteJoinPage key={`${invite.code}:${invite.role}`} code={invite.code} role={invite.role} />;
  }
  if (onboardingDone) {
    return (
      <StartPage
        onReplayOnboarding={() => {
          resetOnboardingState();
          setOnboardingDone(false);
        }}
      />
    );
  }
  return <WelcomeFlowPage />;
}

/**
 * 역할 분리 라우팅:
 *  /start          — 공부용 시작(스플래시·로그인·역할 선택·온보딩) / 재방문 시 시작 화면
 *  /start/account  — 기존 시작 화면(초대코드·역할 전환·체험 PIN)
 *  /child/*        — 공부용 · 미션용 · 기록 · 용돈 · 마이 (v2.0.7 홈 탭 제거: /child 는 /child/study 로 이어진다)
 *  /parent/*       — 정산서 · 규칙 · 미션용 · 용돈 내역 · 설정 (부모 재인증 게이트 + 비개인맞춤 광고 슬롯)
 */
export default function App() {
  return (
    <>
      {/* v2.0.18 — 가입 전 첫 화면 영상(라이트/다크 자동) · 세션당 1회, ?splash=1 강제 재생 */}
      <SplashScreen />
      <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Routes>
        <Route path="/" element={<LandingRedirect />} />
        <Route path="/start" element={<StartRoute />} />
        <Route path="/start/account" element={<StartPage />} />
        <Route path="/family" element={<FamilyManagePage />} />

        <Route path="/child" element={<ChildLayout />}>
          <Route index element={<Navigate to="/child/study" replace />} />
          <Route path="study" element={<ChildStudyPage />} />
          <Route path="mission" element={<ChildMissionPage />} />
          <Route path="exercise" element={<Navigate to="/child/mission" replace />} />
          <Route path="records" element={<ChildRecordsPage />} />
          <Route path="wallet" element={<ChildWalletPage />} />
          <Route path="my" element={<ChildMyPage />} />
          <Route path="quotes" element={<LikedQuotesPage role="child" />} />
        </Route>

        <Route
          path="/parent"
          element={
            <ParentReauthGate>
              <ParentLayout />
            </ParentReauthGate>
          }
        >
          <Route index element={<Navigate to="/parent/payouts" replace />} />
          <Route path="payouts" element={<ParentReviewPage />} />
          <Route path="ledger" element={<ParentLedgerPage />} />
          <Route path="rules" element={<ParentRulesPage />} />
          <Route path="mission" element={<ParentMissionPage />} />
          <Route path="my" element={<ParentMyPage />} />
          <Route path="quotes" element={<LikedQuotesPage role="parent" />} />
        </Route>

        <Route path="*" element={<Navigate to="/start" replace />} />
      </Routes>
      </BrowserRouter>
    </>
  );
}
