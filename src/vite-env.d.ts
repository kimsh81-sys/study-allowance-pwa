/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  /** '1'일 때만 간편 로그인 버튼이 Supabase OAuth 로 리다이렉트한다 (기본 off → 역할 선택으로 진행) */
  readonly VITE_SUPABASE_OAUTH?: string;
  /** 'true'일 때만 확정 전 개인정보 초안 안내(보유 기간·저장 리전·요청 경로)를 부모 규칙 화면에 노출한다 (기본 off) */
  readonly VITE_SHOW_PRIVACY_DRAFT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
