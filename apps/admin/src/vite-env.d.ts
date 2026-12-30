/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_DEV_FIXED_OTP?: string;
  readonly VITE_LOYALTY_POLL_MS?: string;
  readonly VITE_PUBLIC_MENU_PORT?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
