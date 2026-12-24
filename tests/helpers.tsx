import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import App from '../src/app/App';
import { customerApi, setAccountClosing, takeHeldSessionEnd, type CallPayload, type ReceivedLikeProfile, type ChatConversation, type CoinPackage, type WalletSummary } from '../src/services/customerApi';
import { resetCallSession } from '../src/services/callSession';
import { resetStoriesVisibilityMemory } from '../src/app/storiesVisibility';
import { useDemoStore } from '../src/stores/demoStore';
import { useRegistrationStore } from '../src/stores/registrationStore';
import { useAppStatusStore } from '../src/services/appStatus';
import { useWalletStore } from '../src/stores/walletStore';

export function renderApp(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
}

export const wallet = (balance: number, enabled = true, dummyEnabled = false): { data: WalletSummary } => ({
  data: { balance, unit: 'COIN', payments: { enabled, provider: dummyEnabled ? 'demo' : enabled ? 'razorpay' : null, mode: enabled && !dummyEnabled ? 'test' : null, dummy_enabled: dummyEnabled } },
});

export const coinPackages: CoinPackage[] = [
  { id: 1, code: 'STARTER', name: 'Starter', coins: 100, bonus_coins: 10, total_coins: 110, price_minor: 2000, price: '20.00', currency: 'INR', label: 'Starter' },
  { id: 2, code: 'POPULAR', name: 'Popular', coins: 300, bonus_coins: 0, total_coins: 300, price_minor: 5000, price: '50.00', currency: 'INR', label: 'Most popular' },
];

export const callPayload = (overrides: Partial<CallPayload> = {}): CallPayload => ({
  id: 5, type: 'video', mode: 'direct', status: 'ringing', direction: 'outgoing',
  peer: { id: 3, name: 'Chat Partner', age: 25, photo: null, role: 'girl' },
  rate_coins_per_minute: 24, is_billable: true, billed_minutes: 0, coins_charged: 0,
  created_at: '2026-11-19T10:00:00+00:00', ring_expires_at: '2026-11-19T10:00:45+00:00', answered_at: null, ended_at: null,
  duration_seconds: 0, end_reason: null,
  billing: { balance: 476, funded_until: null, seconds_remaining: null, low_balance: false }, earnings: null,
  ...overrides,
});

export const rtcPayload = { app_id: 'agora-app', channel: 'lvz_5_abc', uid: 7, token: 'token-1', expires_at: '2026-11-19T11:00:00+00:00' };

export const chatConversation = (overrides: Partial<ChatConversation['messaging']> = {}): ChatConversation => ({
  id: 44,
  participant: { id: 3, name: 'Chat Partner', role: 'girl', age: 25, photo: null, audio_call_enabled: true, video_call_enabled: true, audio_coins_per_minute: 12, video_coins_per_minute: 24 },
  latest_message: null, unread_count: 0, updated_at: new Date().toISOString(), read_through_id: null, read_through_at: null,
  messaging: { unlimited: false, remaining: 5, limit_reached: false, warning_threshold: 3, extension: null, package: null, wallet_balance: 500, ...overrides },
});

/** A member who liked me / showed interest, as `GET /home/likes-received` returns them. */
export const receivedLike = (id: number, name: string, overrides: Partial<ReceivedLikeProfile> = {}): ReceivedLikeProfile => ({
  id, name, age: 25, city: 'Mysuru', bio: '', work: '', interests: [], photo: null, role: 'girl', online: false, verified: true,
  liked_you: true, interested_in_you: false, received_at: new Date(Date.now() - 3_600_000).toISOString(), liked_back: false, ...overrides,
});
export const likesPage = (data: ReceivedLikeProfile[], meta: Partial<{ current_page: number; last_page: number; total: number }> = {}) => ({
  data, meta: { current_page: 1, last_page: 1, total: data.length, ...meta },
});

/** Signs a boy member in locally and stubs the shared background requests every signed-in page makes. */
export function signInWithStubs(options: { balance?: number; paymentsEnabled?: boolean; paymentsDummyEnabled?: boolean; role?: 'boy' | 'girl' } = {}) {
  useDemoStore.getState().signIn({ name: 'Wallet Member', role: options.role ?? 'boy' });
  vi.spyOn(customerApi, 'wallet').mockResolvedValue(wallet(options.balance ?? 500, options.paymentsEnabled ?? true, options.paymentsDummyEnabled ?? false));
  vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: null });
  vi.spyOn(customerApi, 'inbox').mockResolvedValue({ data: [], meta: { unread_count: 0, current_page: 1, last_page: 1 } });
}

export function resetAppState() {
  localStorage.clear();
  useDemoStore.getState().reset();
  useWalletStore.getState().reset();
  useRegistrationStore.getState().clear();
  useRegistrationStore.getState().clearReferral();
  resetCallSession();
  useAppStatusStore.getState().reset();
  setAccountClosing(false);
  takeHeldSessionEnd();
  resetStoriesVisibilityMemory();
}
