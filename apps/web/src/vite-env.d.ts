/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ADMIN_ORIGIN?: string;
  readonly VITE_LOYALTY_POLL_MS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
