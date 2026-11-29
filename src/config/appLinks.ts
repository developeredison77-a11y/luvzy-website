const DEFAULT_PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.luvzy.luvzy_app';
const PACKAGE_PATTERN = /^[a-zA-Z]\w*(\.[a-zA-Z]\w*)+$/;

function httpsUrlOrDefault(value: string | undefined): string {
  if (!value) return DEFAULT_PLAY_STORE_URL;
  try {
    return new URL(value).protocol === 'https:' ? value : DEFAULT_PLAY_STORE_URL;
  } catch {
    return DEFAULT_PLAY_STORE_URL;
  }
}

// Placeholder until the real Google Play listing exists. A release APK cannot use the default com.luvzy.luvzy_app:
// VITE_PLAY_STORE_URL (its ?id=) and VITE_ANDROID_APP_PACKAGE must both use the same id as LUVZY_ANDROID_APPLICATION_ID.
export const PLAY_STORE_URL: string = httpsUrlOrDefault(import.meta.env.VITE_PLAY_STORE_URL);

/** The Android application id, or null when unset or malformed (the intent then resolves by the luvzy:// scheme only). */
export const ANDROID_APP_PACKAGE: string | null = (() => {
  const value = import.meta.env.VITE_ANDROID_APP_PACKAGE;
  return value && PACKAGE_PATTERN.test(value) ? value : null;
})();

/** Chrome on Android opens the installed app through this URL, or falls back to the Play Store listing. */
export function androidAppIntentUrl(): string {
  const pkg = ANDROID_APP_PACKAGE ? `package=${ANDROID_APP_PACKAGE};` : '';
  return `intent://open#Intent;scheme=luvzy;${pkg}S.browser_fallback_url=${encodeURIComponent(PLAY_STORE_URL)};end`;
}

/** Android browsers only: an in-app WebView cannot follow intent:// links, so it gets the Play link alone. */
export function isAndroid(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /android/i.test(ua) && !/[; ]wv\)/i.test(ua);
}
