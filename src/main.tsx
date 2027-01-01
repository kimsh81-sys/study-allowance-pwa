import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { purgeLegacySquatSnapshots } from './lib/purgeLegacySquatSnapshots';
import './index.css';

// 부팅 시 1회 — v2.0.5에서 제거된 레거시 스쿼트 사진 localStorage 키만 선별 삭제한다.
// 삭제할 키가 없거나 localStorage 접근이 실패(프라이빗 모드 등)해도 예외를 던지지 않는다.
purgeLegacySquatSnapshots();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// PWA 서비스 워커 — 프로덕션 빌드에서만 등록
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const base = import.meta.env.BASE_URL;
    navigator.serviceWorker.register(`${base}sw.js`, { scope: base }).catch((err) => {
      console.warn('[PWA] 서비스 워커 등록 실패:', err);
    });
  });
}
