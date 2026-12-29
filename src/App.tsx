import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useAppState } from './data/mockStore';
import { ChildLayout, ParentLayout, ParentReauthGate } from './components/RoleLayout';
import { StartPage } from './pages/StartPage';
import { ChildHomePage } from './pages/ChildHomePage';
import { ChildStudyPage } from './pages/ChildStudyPage';
import { ChildRecordsPage } from './pages/ChildRecordsPage';
import { ChildWalletPage } from './pages/ChildWalletPage';
import { ParentReviewPage } from './pages/ParentReviewPage';
import { ParentLedgerPage } from './pages/ParentLedgerPage';
import { ParentRulesPage } from './pages/ParentRulesPage';

function LandingRedirect() {
  const state = useAppState();
  if (state.currentRole === 'parent' && state.parentUnlockedAt) {
    return <Navigate to="/parent/payouts" replace />;
  }
  if (state.currentRole === 'child') return <Navigate to="/child/study" replace />;
  return <Navigate to="/start" replace />;
}

/**
 * 역할 분리 라우팅:
 *  /start          — 양방향 초대(부모님이에요 / 학생이에요), 1회용 초대코드
 *  /child/*        — 공부 · 기록 · 용돈 3탭 (공부 탭은 광고 없음, 나머지는 학습 문맥 광고)
 *  /parent/*       — 송금 · 원장 · 규칙 3탭 (부모 재인증 게이트 + 광고 슬롯)
 */
export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Routes>
        <Route path="/" element={<LandingRedirect />} />
        <Route path="/start" element={<StartPage />} />

        <Route path="/child" element={<ChildLayout />}>
          <Route index element={<ChildHomePage />} />
          <Route path="study" element={<ChildStudyPage />} />
          <Route path="records" element={<ChildRecordsPage />} />
          <Route path="wallet" element={<ChildWalletPage />} />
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
        </Route>

        <Route path="*" element={<Navigate to="/start" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
