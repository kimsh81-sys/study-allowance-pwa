/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  /** '1'일 때만 간편 로그인 버튼이 Supabase OAuth 로 리다이렉트한다 (기본 off → 역할 선택으로 진행) */
  readonly VITE_SUPABASE_OAUTH?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
