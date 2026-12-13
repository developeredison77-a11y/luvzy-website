/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_REVERB_APP_KEY?: string;
  readonly VITE_REVERB_HOST?: string;
  readonly VITE_REVERB_PORT?: string;
  readonly VITE_REVERB_SCHEME?: string;
  readonly VITE_PLAY_STORE_URL?: string;
  readonly VITE_ANDROID_APP_PACKAGE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
