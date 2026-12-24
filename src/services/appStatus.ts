import { useEffect } from 'react';
import { create } from 'zustand';
import { APP_STATUS_CHECK_EVENT, customerApi, type AppStatusResponse } from './customerApi';

export type WebsiteMaintenance = { enabled: boolean; title: string | null; description: string | null; restoreMessage: string | null };
export type PlayBanner = { enabled: boolean; text: string | null; buttonText: string | null; storeUrl: string | null };

type AppStatusStore = {
  maintenance: WebsiteMaintenance;
  playBanner: PlayBanner;
  /** Re-reads the status; concurrent calls share one request (a call made meanwhile triggers one more read afterwards). A failure keeps the last known state. */
  refresh: () => Promise<void>;
  reset: () => void;
};

const OFF_MAINTENANCE: WebsiteMaintenance = { enabled: false, title: null, description: null, restoreMessage: null };
const OFF_BANNER: PlayBanner = { enabled: false, text: null, buttonText: null, storeUrl: null };
const text = (value: unknown) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null);

/** Only an https Google Play link is ever shown or opened. */
export function isPlayStoreUrl(value: string | null): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'play.google.com';
  } catch {
    return false;
  }
}

function parse(body: AppStatusResponse) {
  const website = body?.data?.website;
  const m = website?.maintenance;
  const b = website?.play_banner;
  return {
    maintenance: { enabled: m?.enabled === true, title: text(m?.title), description: text(m?.description), restoreMessage: text(m?.restore_message) },
    playBanner: { enabled: b?.enabled === true, text: text(b?.text), buttonText: text(b?.button_text), storeUrl: text(b?.store_url) },
  };
}

let epoch = 0;
let pending: Promise<void> | null = null;
let again = false;

export const useAppStatusStore = create<AppStatusStore>()((set, get) => ({
  maintenance: OFF_MAINTENANCE,
  playBanner: OFF_BANNER,
  refresh: () => {
    if (pending) { again = true; return pending; }
    const startedEpoch = epoch;
    const promise: Promise<void> = customerApi.appStatus()
      .then((body) => { if (epoch === startedEpoch) set(parse(body)); })
      .catch(() => undefined)
      .finally(() => {
        if (pending === promise) pending = null;
        if (again) { again = false; void get().refresh(); }
      });
    pending = promise;
    return promise;
  },
  reset: () => { epoch += 1; pending = null; again = false; set({ maintenance: OFF_MAINTENANCE, playBanner: OFF_BANNER }); },
}));

export const VISIBILITY_REFRESH_MIN_MS = 30_000;
export const POLL_INTERVAL_MS = 5 * 60_000;
/** Poll faster while the maintenance page is up, so visitors get the site back soon after it ends. */
export const MAINTENANCE_POLL_INTERVAL_MS = 60_000;

/**
 * Keeps the app status fresh: on load, when the tab becomes visible again (at most every 30 s), on a realtime
 * `app_status` update, after a 503 `website_maintenance` (ignored while maintenance is already showing), and while the tab is visible
 * every 5 minutes, or every minute during website maintenance.
 */
export function useAppStatusSync() {
  useEffect(() => {
    let last = 0;
    const refresh = () => { last = Date.now(); void useAppStatusStore.getState().refresh(); };
    const visible = () => document.visibilityState !== 'hidden';
    const onVisibility = () => { if (visible() && Date.now() - last >= VISIBILITY_REFRESH_MIN_MS) refresh(); };
    const onRealtime = (event: Event) => {
      const resources = (event as CustomEvent<{ resources?: string[] }>).detail?.resources ?? [];
      if (resources.includes('*') || resources.includes('app_status')) refresh();
    };
    refresh();
    const arm = () => window.setInterval(() => { if (visible()) refresh(); }, useAppStatusStore.getState().maintenance.enabled ? MAINTENANCE_POLL_INTERVAL_MS : POLL_INTERVAL_MS);
    const onHint = () => { if (!useAppStatusStore.getState().maintenance.enabled) refresh(); };
    let timer = arm();
    let wasMaintenance = useAppStatusStore.getState().maintenance.enabled;
    const unsubscribe = useAppStatusStore.subscribe((state) => {
      if (state.maintenance.enabled === wasMaintenance) return;
      wasMaintenance = state.maintenance.enabled;
      window.clearInterval(timer);
      timer = arm();
    });
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('luvzy:realtime', onRealtime);
    window.addEventListener(APP_STATUS_CHECK_EVENT, onHint);
    return () => {
      window.clearInterval(timer);
      unsubscribe();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('luvzy:realtime', onRealtime);
      window.removeEventListener(APP_STATUS_CHECK_EVENT, onHint);
    };
  }, []);
}
