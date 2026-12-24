import { useEffect } from 'react';
import { isPlayStoreUrl, useAppStatusStore } from '../services/appStatus';
import './app-status.css';

const DEFAULT_TEXT = 'LUVZY is better on the app.';
const DEFAULT_BUTTON = 'Get the app';

/** Sticky strip above the header, controlled by the admin App Settings. Renders only for an https Google Play link. */
export default function PlayStoreBanner() {
  const { enabled, text, buttonText, storeUrl } = useAppStatusStore((state) => state.playBanner);
  const show = enabled && isPlayStoreUrl(storeUrl);
  // The header sticks below the banner and anchor links scroll clear of both (see app-status.css).
  useEffect(() => {
    if (!show) return;
    document.documentElement.dataset.playBanner = 'on';
    return () => { delete document.documentElement.dataset.playBanner; };
  }, [show]);
  if (!show) return null;
  return <aside className="luvzy-play-banner" aria-label="Get the LUVZY app">
    <span className="luvzy-play-banner-text">{text ?? DEFAULT_TEXT}</span>
    <a className="luvzy-play-banner-btn" href={storeUrl} target="_blank" rel="noopener noreferrer">{buttonText ?? DEFAULT_BUTTON}</a>
  </aside>;
}
