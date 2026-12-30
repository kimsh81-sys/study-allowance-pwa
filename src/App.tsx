import { useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useAppState } from './data/mockStore';
import { ChildLayout, ParentLayout, ParentReauthGate } from './components/RoleLayout';
import { hasCompletedOnboarding, resetOnboardingState } from './lib/onboarding';
import { StartPage } from './pages/StartPage';
import { WelcomeFlowPage } from './pages/WelcomeFlowPage';
import { ChildHomePage } from './pages/ChildHomePage';
import { ChildStudyPage } from './pages/ChildStudyPage';
import { ChildRecordsPage } from './pages/ChildRecordsPage';
import { ChildWalletPage } from './pages/ChildWalletPage';
import { ChildMyPage } from './pages/ChildMyPage';
import { ChildMissionPage } from './pages/ChildMissionPage';
import { ParentReviewPage } from './pages/ParentReviewPage';
import { ParentLedgerPage } from './pages/ParentLedgerPage';
import { ParentRulesPage } from './pages/ParentRulesPage';
import { ParentMissionPage } from './pages/ParentMissionPage';
import { ParentMyPage } from './pages/ParentMyPage';

function LandingRedirect() {
  const state = useAppState();
  if (state.currentRole === 'parent' && state.parentUnlockedAt) {
    return <Navigate to="/parent/payouts" replace />;
  }
  if (state.currentRole === 'child') return <Navigate to="/child" replace />;
  return <Navigate to="/start" replace />;
}

/**
 * /start — 첫 방문에는 공부용 시작 흐름(스플래시 → 간편 로그인 → 역할 선택 → 온보딩 카드),
 * 온보딩을 마친 재방문 사용자에게는 기존 시작 화면(역할 전환·초대코드·체험 초기화)을 보여준다.
 */
function StartRoute() {
  const [onboardingDone, setOnboardingDone] = useState(() => hasCompletedOnboarding());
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
 *  /child/*        — 홈 · 공부용 · 미션용 · 기록 · 용돈 · 마이 (공부 탭은 광고 없음, 나머지는 학습 문맥 광고)
 *  /parent/*       — 정산서 · 규칙 · 미션용 · 영수증 · 설정 (부모 재인증 게이트 + 비개인맞춤 광고 슬롯)
 */
export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Routes>
        <Route path="/" element={<LandingRedirect />} />
        <Route path="/start" element={<StartRoute />} />
        <Route path="/start/account" element={<StartPage />} />

        <Route path="/child" element={<ChildLayout />}>
          <Route index element={<ChildHomePage />} />
          <Route path="study" element={<ChildStudyPage />} />
          <Route path="mission" element={<ChildMissionPage />} />
          <Route path="exercise" element={<Navigate to="/child/mission" replace />} />
          <Route path="records" element={<ChildRecordsPage />} />
          <Route path="wallet" element={<ChildWalletPage />} />
          <Route path="my" element={<ChildMyPage />} />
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
        </Route>

        <Route path="*" element={<Navigate to="/start" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
