/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ADMIN_ORIGIN?: string;
  readonly VITE_LOYALTY_POLL_MS?: string;
  readonly VITE_TEMPLATE_PREVIEW?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
