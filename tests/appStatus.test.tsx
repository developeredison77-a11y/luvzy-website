import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAINTENANCE_POLL_INTERVAL_MS, POLL_INTERVAL_MS, useAppStatusStore } from '../src/services/appStatus';
import { useCallSessionStore } from '../src/services/callSession';
import { APP_STATUS_CHECK_EVENT, ApiRequestError, customerApi, type AppStatusResponse } from '../src/services/customerApi';
import { useDemoStore } from '../src/stores/demoStore';
import { renderApp, resetAppState, signInWithStubs } from './helpers';
import { stubLegalApi, legalBody, miniFaq } from './legalDocs';

const status = (website: NonNullable<AppStatusResponse['data']['website']>): AppStatusResponse => ({ data: { website } });
const maintenanceOn = (extra: Record<string, unknown> = {}) => status({ maintenance: { enabled: true, title: 'Back soon', description: 'We are upgrading.', restore_message: 'Around 6 PM.', ...extra }, play_banner: { enabled: false } });
const PLAY = 'https://play.google.com/store/apps/details?id=in.luvzy.app';
const bannerOn = (extra: Record<string, unknown> = {}) => status({ maintenance: { enabled: false }, play_banner: { enabled: true, text: 'Use the app', button_text: 'Install now', store_url: PLAY, ...extra } });

let appStatus: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  resetAppState();
  vi.spyOn(customerApi, 'me').mockRejectedValue(new ApiRequestError('Unauthenticated.', {}, 401));
  appStatus = vi.spyOn(customerApi, 'appStatus');
  appStatus.mockResolvedValue(status({ maintenance: { enabled: false }, play_banner: { enabled: false } }));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); delete document.documentElement.dataset.playBanner; });

describe('website maintenance page', () => {
  it.each(['/', '/login', '/register'])('replaces %s', async (path) => {
    appStatus.mockResolvedValue(maintenanceOn());
    renderApp(path);
    expect(await screen.findByRole('heading', { name: 'Back soon' })).toBeInTheDocument();
    expect(screen.getByText('We are upgrading.')).toBeInTheDocument();
    expect(screen.getByText('Around 6 PM.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /LUVZY home/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /log out/i })).not.toBeInTheDocument();
  });

  it('uses defaults when the texts are null', async () => {
    appStatus.mockResolvedValue(maintenanceOn({ title: null, description: null, restore_message: null }));
    renderApp('/');
    expect(await screen.findByRole('heading', { name: /be right back/i })).toBeInTheDocument();
  });

  it.each([['/privacy', 'privacy-policy'], ['/privacy/', 'privacy-policy'], ['/terms/', 'terms-of-service']])('keeps the legal alias %s reachable', async (path, document) => {
    appStatus.mockResolvedValue(maintenanceOn());
    const sections = [{ id: 'first', title: 'First section', paragraphs: ['Text.'] }];
    stubLegalApi({ [document]: () => legalBody(document, document === 'privacy-policy' ? { meta: { lastUpdated: '1 Jan 2026' }, sections } : { lastUpdated: '1 Jan 2026', sections }) });
    // Maintenance already known (a poll or another request found it), so the first render takes the maintenance branch.
    useAppStatusStore.setState({ maintenance: { enabled: true, title: 'Back soon', description: null, restoreMessage: null } });
    renderApp(path);
    expect(await screen.findByRole('heading', { level: 2, name: 'First section' })).toBeInTheDocument();
    await waitFor(() => expect(useAppStatusStore.getState().maintenance.enabled).toBe(true));
    expect(screen.queryByRole('heading', { name: 'Back soon' })).not.toBeInTheDocument();
  });

  it('keeps the legal pages and account deletion reachable', async () => {
    appStatus.mockResolvedValue(maintenanceOn());
    stubLegalApi({ 'terms-of-service': () => legalBody('terms-of-service', { lastUpdated: '1 Jan 2026', sections: [{ id: 'agreement', title: 'Agreement', paragraphs: ['You agree.'] }] }), faq: () => legalBody('faq', miniFaq()) });
    renderApp('/terms');
    expect(await screen.findByRole('heading', { level: 2, name: 'Agreement' })).toBeInTheDocument();
    await waitFor(() => expect(useAppStatusStore.getState().maintenance.enabled).toBe(true));
    expect(screen.queryByRole('heading', { name: 'Back soon' })).not.toBeInTheDocument();
    cleanup();
    vi.unstubAllGlobals();
    renderApp('/delete-account');
    expect(await screen.findByRole('tab', { name: /can't sign in/i })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Back soon' })).not.toBeInTheDocument();
  });

  it('offers log out to a signed-in member', async () => {
    signInWithStubs();
    const logout = vi.spyOn(customerApi, 'logout').mockResolvedValue({ message: 'ok' });
    appStatus.mockResolvedValue(maintenanceOn());
    const user = userEvent.setup();
    renderApp('/home');
    await user.click(await screen.findByRole('button', { name: /log out/i }));
    expect(logout).toHaveBeenCalled();
    await waitFor(() => expect(useDemoStore.getState().signedIn).toBe(false));
  });

  it('waits for the call to end, then shows; switching off restores the site', async () => {
    signInWithStubs();
    useCallSessionStore.setState({ phase: 'ongoing' });
    appStatus.mockResolvedValue(maintenanceOn());
    renderApp('/home');
    await waitFor(() => expect(useAppStatusStore.getState().maintenance.enabled).toBe(true));
    expect(screen.queryByRole('heading', { name: 'Back soon' })).not.toBeInTheDocument();
    act(() => { useCallSessionStore.setState({ phase: 'idle' }); });
    expect(await screen.findByRole('heading', { name: 'Back soon' })).toBeInTheDocument();
    appStatus.mockResolvedValue(status({ maintenance: { enabled: false }, play_banner: { enabled: false } }));
    await act(async () => { await useAppStatusStore.getState().refresh(); });
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Back soon' })).not.toBeInTheDocument());
    expect(screen.getAllByRole('link', { name: /LUVZY home/i }).length).toBeGreaterThan(0);
  });

  it('shows the page on a 503 website_maintenance from another request, without a toast', async () => {
    renderApp('/');
    await waitFor(() => expect(appStatus).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('heading', { name: 'Back soon' })).not.toBeInTheDocument();
    appStatus.mockResolvedValue(maintenanceOn());
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ code: 'website_maintenance', message: 'Down for maintenance', toast: { type: 'warning', title: 'Oops', message: 'Down for maintenance' } }), { status: 503, headers: { 'Content-Type': 'application/json' } }))));
    await expect(customerApi.wallet()).rejects.toBeInstanceOf(ApiRequestError);
    expect(await screen.findByRole('heading', { name: 'Back soon' })).toBeInTheDocument();
    expect(screen.queryByText('Oops')).not.toBeInTheDocument();
  });
});

describe('Play Store banner', () => {
  it('is hidden when disabled', async () => {
    renderApp('/');
    await waitFor(() => expect(appStatus).toHaveBeenCalled());
    expect(screen.queryByRole('complementary', { name: /get the luvzy app/i })).not.toBeInTheDocument();
  });

  it.each(['http://play.google.com/store/apps/details?id=x', 'https://example.com/store', 'javascript:alert(1)', 'not a url', null])('is hidden for the link %s', async (url) => {
    appStatus.mockResolvedValue(bannerOn({ store_url: url }));
    renderApp('/');
    await waitFor(() => expect(appStatus).toHaveBeenCalled());
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByRole('complementary', { name: /get the luvzy app/i })).not.toBeInTheDocument();
  });

  it('shows text and a safe new-tab link when enabled', async () => {
    appStatus.mockResolvedValue(bannerOn());
    renderApp('/');
    expect(await screen.findByText('Use the app')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Install now' });
    expect(link).toHaveAttribute('href', PLAY);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(document.documentElement.dataset.playBanner).toBe('on');
  });

  it('defaults the button text', async () => {
    appStatus.mockResolvedValue(bannerOn({ button_text: null }));
    renderApp('/');
    expect(await screen.findByRole('link', { name: 'Get the app' })).toBeInTheDocument();
  });
});

describe('app status refresh', () => {
  it('re-reads on a realtime app_status update and ignores other resources', async () => {
    renderApp('/');
    await waitFor(() => expect(appStatus).toHaveBeenCalledTimes(1));
    act(() => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['wallet'] } })); });
    expect(appStatus).toHaveBeenCalledTimes(1);
    appStatus.mockResolvedValue(bannerOn());
    act(() => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['app_status'] } })); });
    expect(await screen.findByRole('link', { name: 'Install now' })).toBeInTheDocument();
    expect(appStatus).toHaveBeenCalledTimes(2);
  });

  it('keeps the last known state when a read fails', async () => {
    appStatus.mockResolvedValue(bannerOn());
    renderApp('/');
    await screen.findByRole('link', { name: 'Install now' });
    appStatus.mockRejectedValue(new TypeError('offline'));
    await act(async () => { await useAppStatusStore.getState().refresh(); });
    expect(screen.getByRole('link', { name: 'Install now' })).toBeInTheDocument();
  });

  it('refreshes when the tab becomes visible again, at most every 30 seconds', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    renderApp('/');
    await waitFor(() => expect(appStatus).toHaveBeenCalledTimes(1));
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(appStatus).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 31_000);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await waitFor(() => expect(appStatus).toHaveBeenCalledTimes(2));
  });
  it('polls every 5 minutes normally and every minute during maintenance, re-arming on a flip', async () => {
    vi.useFakeTimers();
    renderApp('/');
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(appStatus).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(MAINTENANCE_POLL_INTERVAL_MS); });
    expect(appStatus).toHaveBeenCalledTimes(1);
    appStatus.mockResolvedValue(maintenanceOn());
    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS - MAINTENANCE_POLL_INTERVAL_MS); });
    expect(appStatus).toHaveBeenCalledTimes(2);
    expect(useAppStatusStore.getState().maintenance.enabled).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(MAINTENANCE_POLL_INTERVAL_MS * 2); });
    expect(appStatus).toHaveBeenCalledTimes(4);
    appStatus.mockResolvedValue(status({ maintenance: { enabled: false }, play_banner: { enabled: false } }));
    await act(async () => { await vi.advanceTimersByTimeAsync(MAINTENANCE_POLL_INTERVAL_MS); });
    expect(appStatus).toHaveBeenCalledTimes(5);
    expect(useAppStatusStore.getState().maintenance.enabled).toBe(false);
    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS - 1); });
    expect(appStatus).toHaveBeenCalledTimes(5);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(appStatus).toHaveBeenCalledTimes(6);
  });

  it('ignores 503 maintenance hints while maintenance already shows, but not the first one', async () => {
    renderApp('/');
    await waitFor(() => expect(appStatus).toHaveBeenCalledTimes(1));
    appStatus.mockResolvedValue(maintenanceOn());
    act(() => { window.dispatchEvent(new Event(APP_STATUS_CHECK_EVENT)); });
    await waitFor(() => expect(useAppStatusStore.getState().maintenance.enabled).toBe(true));
    expect(appStatus).toHaveBeenCalledTimes(2);
    act(() => { window.dispatchEvent(new Event(APP_STATUS_CHECK_EVENT)); });
    act(() => { window.dispatchEvent(new Event(APP_STATUS_CHECK_EVENT)); });
    await act(async () => { await Promise.resolve(); });
    expect(appStatus).toHaveBeenCalledTimes(2);
  });
});
