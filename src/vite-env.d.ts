/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_PLAY_STORE_URL?: string;
  readonly VITE_ANDROID_APP_PACKAGE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
