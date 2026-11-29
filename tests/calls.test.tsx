import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { customerApi } from '../src/services/customerApi';
import { chatConversation, renderApp, resetAppState, signInWithStubs } from './helpers';

const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.luvzy.luvzy_app';
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36';

function stubChat() {
  const conversation = chatConversation();
  vi.spyOn(customerApi, 'chatConversations').mockResolvedValue({ data: [conversation], current_page: 1, last_page: 1, total: 1 });
  vi.spyOn(customerApi, 'openChatConversation').mockResolvedValue({ data: conversation });
  vi.spyOn(customerApi, 'chatConversation').mockResolvedValue({ data: conversation });
  vi.spyOn(customerApi, 'chatMessages').mockResolvedValue({ data: [], has_more: false, next_before_id: null, next_after_id: null });
  vi.spyOn(customerApi, 'markChatRead').mockResolvedValue({ read_count: 0 });
}

function stubHome() {
  vi.spyOn(customerApi, 'activeProfiles').mockResolvedValue({ data: [], online_count: 0 });
  vi.spyOn(customerApi, 'likesReceived').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } });
  vi.spyOn(customerApi, 'spotlightCurrent').mockResolvedValue({ data: null });
  vi.spyOn(customerApi, 'spotlightBookings').mockResolvedValue({ data: [] });
  vi.spyOn(customerApi, 'spotlightSettings').mockRejectedValue(new Error('off'));
  vi.spyOn(customerApi, 'homeStorySettings').mockResolvedValue({ enabled: false, comments_enabled: false, reactions_enabled: false });
  vi.spyOn(customerApi, 'myHomeStories').mockResolvedValue({ data: [] });
  vi.spyOn(customerApi, 'walletPackages').mockResolvedValue({ data: [] });
  vi.spyOn(customerApi, 'walletTransactions').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } });
}

describe('calls are handed off to the mobile app', () => {
  beforeEach(() => {
    resetAppState();
    signInWithStubs({ balance: 500 });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });

  it('opens the app handoff with a Play Store link from a chat-header video call button', async () => {
    const user = userEvent.setup();
    stubChat();
    const startCall = vi.spyOn(customerApi, 'startCall');
    renderApp('/chats/3');
    await user.click(await screen.findByRole('button', { name: /view video call details/i }));
    const dialog = await screen.findByRole('dialog', { name: /video calls are in the luvzy app/i });
    expect(within(dialog).getByText(/open the app to call/i)).toBeInTheDocument();
    expect(dialog).toHaveAccessibleDescription(/calls happen in the luvzy mobile app/i);
    expect(dialog.getAttribute('aria-describedby')).toBeTruthy();
    const link = within(dialog).getByRole('link', { name: /get it on google play/i });
    expect(link).toHaveAttribute('href', PLAY_URL);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(within(dialog).getByText(/available for android phones/i)).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /open luvzy app/i })).not.toBeInTheDocument();
    expect(startCall).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: /^close$/i }));
    expect(screen.queryByRole('dialog', { name: /calls are in the luvzy app/i })).not.toBeInTheDocument();
  });

  it('says audio for an audio call button', async () => {
    const user = userEvent.setup();
    stubChat();
    renderApp('/chats/3');
    await user.click(await screen.findByRole('button', { name: /view audio call details/i }));
    expect(await screen.findByRole('dialog', { name: /audio calls are in the luvzy app/i })).toBeInTheDocument();
  });

  it('opens the installed app through an intent URL on Android', async () => {
    const user = userEvent.setup();
    vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(ANDROID_UA);
    const assigned = vi.fn();
    const realLocation = window.location;
    const fakeLocation = Object.create(realLocation) as Location;
    Object.defineProperty(fakeLocation, 'href', { configurable: true, get: () => realLocation.href, set: (value: string) => assigned(value) });
    vi.stubGlobal('location', fakeLocation);
    try {
      stubChat();
      renderApp('/chats/3');
      await user.click(await screen.findByRole('button', { name: /view video call details/i }));
      const dialog = await screen.findByRole('dialog', { name: /video calls are in the luvzy app/i });
      expect(within(dialog).getByRole('link', { name: /get it on google play/i })).toHaveAttribute('href', PLAY_URL);
      await user.click(within(dialog).getByRole('button', { name: /open luvzy app/i }));
      expect(assigned).toHaveBeenCalledTimes(1);
      const url = String(assigned.mock.calls[0][0]);
      expect(url).toMatch(/^intent:\/\/open#Intent;scheme=luvzy;/);
      expect(url).not.toContain('package=');
      expect(url).toContain(`S.browser_fallback_url=${encodeURIComponent(PLAY_URL)}`);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('opens the handoff from the random call button instead of the shuffle flow', async () => {
    const user = userEvent.setup();
    stubHome();
    const randomProfiles = vi.spyOn(customerApi, 'randomCallProfiles');
    renderApp('/home');
    await user.click((await screen.findAllByRole('button', { name: /start random call/i }))[0]);
    const dialog = await screen.findByRole('dialog', { name: /calls are in the luvzy app/i });
    expect(within(dialog).getByRole('link', { name: /get it on google play/i })).toHaveAttribute('href', PLAY_URL);
    expect(randomProfiles).not.toHaveBeenCalled();
  });

  it('never polls for or shows an incoming call on the website', async () => {
    stubHome();
    const incoming = vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: null });
    renderApp('/home');
    await screen.findAllByRole('button', { name: /start random call/i });
    expect(incoming).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /accept/i })).not.toBeInTheDocument();
  });

  async function loadLinks(env: Record<string, string>) {
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
    vi.resetModules();
    return import('../src/config/appLinks');
  }

  it('reads the Play Store URL and a valid package from the build environment', async () => {
    const links = await loadLinks({ VITE_PLAY_STORE_URL: 'https://play.google.com/store/apps/details?id=in.example.live', VITE_ANDROID_APP_PACKAGE: 'in.example.live' });
    expect(links.PLAY_STORE_URL).toBe('https://play.google.com/store/apps/details?id=in.example.live');
    expect(links.androidAppIntentUrl()).toBe(`intent://open#Intent;scheme=luvzy;package=in.example.live;S.browser_fallback_url=${encodeURIComponent('https://play.google.com/store/apps/details?id=in.example.live')};end`);
  });

  it('omits the package from the intent when the env is unset', async () => {
    const links = await loadLinks({ VITE_ANDROID_APP_PACKAGE: '' });
    expect(links.ANDROID_APP_PACKAGE).toBeNull();
    expect(links.androidAppIntentUrl()).toBe(`intent://open#Intent;scheme=luvzy;S.browser_fallback_url=${encodeURIComponent(PLAY_URL)};end`);
  });

  it('ignores an invalid package', async () => {
    for (const bad of ['nodots', 'com.bad;end', '1com.example', 'com..example']) {
      const links = await loadLinks({ VITE_ANDROID_APP_PACKAGE: bad });
      expect(links.androidAppIntentUrl()).not.toContain('package=');
    }
  });

  it('ignores a Play Store URL that is not https', async () => {
    for (const bad of ['http://play.google.com/store/apps/details?id=x.y', 'javascript:alert(1)', 'not a url']) {
      const links = await loadLinks({ VITE_PLAY_STORE_URL: bad });
      expect(links.PLAY_STORE_URL).toBe(PLAY_URL);
    }
  });

  it('treats an Android WebView as not Android and Chrome as Android', async () => {
    const links = await loadLinks({});
    const ua = vi.spyOn(window.navigator, 'userAgent', 'get');
    ua.mockReturnValue('Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 Version/4.0 Chrome/120.0 Mobile Safari/537.36');
    expect(links.isAndroid()).toBe(false);
    ua.mockReturnValue('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36');
    expect(links.isAndroid()).toBe(true);
    ua.mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15');
    expect(links.isAndroid()).toBe(false);
  });
});
