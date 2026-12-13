import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/app/App';
import { ApiRequestError, customerApi, VERIFICATION_PENDING_EVENT, type Customer } from '../src/services/customerApi';
import { useDemoStore } from '../src/stores/demoStore';
import { resetAppState, signInWithStubs } from './helpers';

function Address() {
  const location = useLocation();
  return <output data-testid="address">{location.pathname}</output>;
}
const renderAt = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /><Address /></MemoryRouter>);
const address = () => screen.getByTestId('address').textContent;

const customer = (status: 'pending' | 'verified' | undefined, overrides: Partial<Customer> = {}): Customer => ({
  id: 7, name: 'Meera Nair', email: null, profile_type: 'girl', date_of_birth: '2000-01-01', city: 'Kochi', notifications_enabled: true,
  ...(status ? { verification_status: status } : {}), ...overrides,
});

/** Signs a girl in (waiting for verification or verified) and stubs every member API so calls can be counted. */
function signInGirl(pending: boolean) {
  signInWithStubs({ role: 'girl' });
  useDemoStore.getState().signIn({ id: 7, name: 'Meera Nair', role: 'girl', verificationPending: pending });
  const me = vi.spyOn(customerApi, 'me').mockResolvedValue({ user: customer(pending ? 'pending' : 'verified') });
  const home = vi.spyOn(customerApi, 'home').mockRejectedValue(new ApiRequestError('stub', {}, 500));
  const unread = vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: 0 });
  const logout = vi.spyOn(customerApi, 'logout').mockResolvedValue({ message: 'ok' });
  return { me, home, unread, logout };
}
const memberApis = () => [customerApi.home, customerApi.chatUnreadCount, customerApi.inbox, customerApi.incomingCall, customerApi.wallet] as unknown as ReturnType<typeof vi.fn>[];

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('verification pending (girl waiting for the admin)', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

  describe('gate', () => {
    it.each(['/home', '/explore', '/chats', '/wallet'])('sends a pending girl from %s to the waiting page and calls no member API', async (path) => {
      signInGirl(true);
      renderAt(path);
      expect(await screen.findByRole('heading', { name: 'Your profile is being verified' })).toBeInTheDocument();
      expect(address()).toBe('/verification-pending');
      expect(screen.getByText('Waiting for verification')).toBeInTheDocument();
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
      expect(memberApis().map((api) => api.mock.calls.length)).toEqual([0, 0, 0, 0, 0]);
      // Realtime may fetch its csrf cookie for her own channel; no member API request goes out.
      expect((fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(([url]) => String(url).includes('/api/v1'))).toEqual([]);
    });

    it('shows a plain header: pill and Sign out, no main navigation or bottom bar', async () => {
      signInGirl(true);
      renderAt('/verification-pending');
      await screen.findByRole('heading', { name: 'Your profile is being verified' });
      expect(screen.getByText('Verification pending')).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: /sign out/i }).length).toBeGreaterThan(0);
      expect(screen.queryByRole('navigation', { name: 'Main navigation' })).not.toBeInTheDocument();
      expect(screen.queryByRole('navigation', { name: 'Mobile app navigation' })).not.toBeInTheDocument();
    });

    it('signs out from the header: logout is called and she is signed out and leaves the waiting page', async () => {
      const { logout } = signInGirl(true);
      const user = userEvent.setup();
      renderAt('/verification-pending');
      await screen.findByRole('heading', { name: 'Your profile is being verified' });
      await user.click(document.querySelector('.nc-verify-header-signout') as HTMLElement);
      await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(useDemoStore.getState().signedIn).toBe(false));
      // Same as signing out from any protected page today: the route guard may send a signed-out visitor to /login before the navigate('/') lands.
      await waitFor(() => expect(['/', '/login']).toContain(address()));
      expect(screen.queryByText('Verification pending')).not.toBeInTheDocument();
    });

    it('links to support, guidelines and help, and /contact-us stays reachable while pending', async () => {
      signInGirl(true);
      vi.spyOn(customerApi, 'supportRequests').mockResolvedValue({ data: [] });
      const user = userEvent.setup();
      renderAt('/verification-pending');
      await screen.findByRole('heading', { name: 'Your profile is being verified' });
      expect(screen.getByRole('link', { name: /Contact support/ })).toHaveAttribute('href', '/contact-us');
      expect(screen.getByRole('link', { name: /Community Guidelines/ })).toHaveAttribute('href', '/community-guidelines');
      expect(screen.getByRole('link', { name: /Help & FAQ/ })).toHaveAttribute('href', '/help');
      await user.click(screen.getByRole('link', { name: /Contact support/ }));
      await waitFor(() => expect(address()).toBe('/contact-us'));
    });

    it('opens /contact-us directly while pending without being redirected', async () => {
      signInGirl(true);
      vi.spyOn(customerApi, 'supportRequests').mockResolvedValue({ data: [] });
      renderAt('/contact-us');
      await waitFor(() => expect(customerApi.supportRequests).toHaveBeenCalled());
      expect(address()).toBe('/contact-us');
    });

    it('sends a verified member from /verification-pending to /home, and a signed-out visitor to /login', async () => {
      signInGirl(false);
      renderAt('/verification-pending');
      await waitFor(() => expect(address()).toBe('/home'));
      cleanup();
      resetAppState();
      useDemoStore.setState({ authStatus: 'anonymous' });
      vi.spyOn(customerApi, 'me').mockRejectedValue(new ApiRequestError('Unauthenticated.', {}, 401));
      renderAt('/verification-pending');
      await waitFor(() => expect(address()).toBe('/login'));
    });

    it('treats a missing verification_status (older API) as verified', async () => {
      useDemoStore.setState({ authStatus: 'checking' });
      vi.spyOn(customerApi, 'me').mockResolvedValue({ user: customer(undefined) });
      vi.spyOn(customerApi, 'home').mockRejectedValue(new ApiRequestError('stub', {}, 500));
      renderAt('/verification-pending');
      await waitFor(() => expect(address()).toBe('/home'));
    });

    it('maps verification_status pending from the first session check to the waiting page', async () => {
      useDemoStore.setState({ authStatus: 'checking' });
      vi.spyOn(customerApi, 'me').mockResolvedValue({ user: customer('pending') });
      renderAt('/home');
      expect(await screen.findByRole('heading', { name: 'Your profile is being verified' })).toBeInTheDocument();
      expect(address()).toBe('/verification-pending');
    });
  });

  describe('going live', () => {
    it('Check now re-reads the account and opens Home once she is verified, without a toast', async () => {
      const { me } = signInGirl(true);
      const user = userEvent.setup();
      renderAt('/verification-pending');
      await screen.findByRole('heading', { name: 'Your profile is being verified' });
      // Still pending: stays on the page and no toast.
      await user.click(screen.getByRole('button', { name: 'Check now' }));
      await waitFor(() => expect(me).toHaveBeenCalled());
      expect(address()).toBe('/verification-pending');
      expect(screen.queryByText('You’re verified!')).not.toBeInTheDocument();
      me.mockResolvedValue({ user: customer('verified') });
      await waitFor(() => expect(screen.getByRole('button', { name: 'Check now' })).toBeEnabled());
      await user.click(screen.getByRole('button', { name: 'Check now' }));
      await waitFor(() => expect(address()).toBe('/home'));
      // An admin verified her: admin changes never toast the member.
      expect(screen.queryByText('You’re verified!')).not.toBeInTheDocument();
      expect(useDemoStore.getState().profile.verificationPending).toBe(false);
    });

    it('a realtime account event opens Home without a toast; other resources do not re-check', async () => {
      const { me } = signInGirl(true);
      renderAt('/verification-pending');
      await screen.findByRole('heading', { name: 'Your profile is being verified' });
      const callsBefore = me.mock.calls.length;
      act(() => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['wallet', 'chat'] } })); });
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
      expect(me.mock.calls.length).toBe(callsBefore);
      me.mockResolvedValue({ user: customer('verified') });
      act(() => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['account'] } })); });
      await waitFor(() => expect(address()).toBe('/home'));
      expect(screen.queryByText('You’re verified!')).not.toBeInTheDocument();
    });

    it('a signal that arrives during a running check is not lost: the check runs once more afterwards', async () => {
      const { me } = signInGirl(true);
      renderAt('/verification-pending');
      await screen.findByRole('heading', { name: 'Your profile is being verified' });
      let finishStale: (value: { user: Customer }) => void = () => undefined;
      me.mockImplementationOnce(() => new Promise((resolve) => { finishStale = resolve; }));
      me.mockResolvedValue({ user: customer('verified') });
      const before = me.mock.calls.length;
      // A check starts (Check now), then the approval signal arrives while it is still running.
      act(() => { window.dispatchEvent(new Event('luvzy:account-check')); });
      act(() => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['account'] } })); });
      expect(me.mock.calls.length).toBe(before + 1);
      // The first check answers from before the approval…
      await act(async () => { finishStale({ user: customer('pending') }); });
      // …and the queued one picks the approval up.
      await waitFor(() => expect(address()).toBe('/home'));
      expect(me.mock.calls.length).toBe(before + 2);
    });

    it('a wildcard realtime event also re-checks the account', async () => {
      const { me } = signInGirl(true);
      renderAt('/verification-pending');
      await screen.findByRole('heading', { name: 'Your profile is being verified' });
      me.mockResolvedValue({ user: customer('verified') });
      act(() => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['*'] } })); });
      await waitFor(() => expect(address()).toBe('/home'));
    });

    it('does not refresh the wallet on realtime events while pending', async () => {
      const { me } = signInGirl(true);
      renderAt('/verification-pending');
      await screen.findByRole('heading', { name: 'Your profile is being verified' });
      const callsBefore = me.mock.calls.length;
      act(() => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['wallet', 'notifications'] } })); });
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
      expect(customerApi.wallet).not.toHaveBeenCalled();
      expect(customerApi.inbox).not.toHaveBeenCalled();
      expect(me.mock.calls.length).toBe(callsBefore);
    });
  });

  describe('a verified member who becomes pending', () => {
    it('a 403 verification_pending from a real request re-checks the account, sends her to the waiting page and shows no action toast', async () => {
      const me = signInGirl(false).me;
      const toasts: string[] = [];
      const onToast = (event: Event) => toasts.push((event as CustomEvent<{ title: string }>).detail.title);
      window.addEventListener('luvzy:toast', onToast);
      try {
        vi.spyOn(customerApi, 'home').mockRestore();
        renderAt('/home');
        await waitFor(() => expect(address()).toBe('/home'));
        me.mockResolvedValue({ user: customer('pending') });
        // The real request path: the fetch for /favorites answers 403 verification_pending (with a server toast that must be ignored).
        vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse({ message: 'Your profile is waiting for verification.', code: 'verification_pending', toast: { type: 'warning', title: 'Blocked', message: 'Nope' } }, 403))));
        await act(async () => { await expect(customerApi.favorites()).rejects.toBeInstanceOf(ApiRequestError); });
        await waitFor(() => expect(address()).toBe('/verification-pending'));
        expect(await screen.findByRole('heading', { name: 'Your profile is being verified' })).toBeInTheDocument();
        expect(toasts).not.toContain('Blocked');
        expect(screen.queryByText('Nope')).not.toBeInTheDocument();
        // The admin removed her verification: the waiting page explains it, with no toast.
        expect(toasts).toHaveLength(0);
        expect(screen.queryByText('Verification needed')).not.toBeInTheDocument();
      } finally {
        window.removeEventListener('luvzy:toast', onToast);
      }
    });

    it('stays on her page when the account check says she is still verified (no flicker, no toast)', async () => {
      const { me } = signInGirl(false);
      renderAt('/explore');
      await waitFor(() => expect(address()).toBe('/explore'));
      act(() => { window.dispatchEvent(new Event(VERIFICATION_PENDING_EVENT)); });
      await waitFor(() => expect(me).toHaveBeenCalled());
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
      expect(address()).toBe('/explore');
      expect(screen.queryByText('Verification needed')).not.toBeInTheDocument();
    });

    it('a failing account check changes nothing', async () => {
      const { me } = signInGirl(true);
      renderAt('/verification-pending');
      await screen.findByRole('heading', { name: 'Your profile is being verified' });
      me.mockRejectedValue(new ApiRequestError('Server error', {}, 500));
      act(() => { window.dispatchEvent(new Event('luvzy:account-check')); });
      await waitFor(() => expect(me).toHaveBeenCalled());
      expect(address()).toBe('/verification-pending');
      expect(useDemoStore.getState().signedIn).toBe(true);
    });
  });

  describe('fallback polling on the waiting page', () => {
    const setVisibility = (state: 'visible' | 'hidden') => Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    afterEach(() => { Reflect.deleteProperty(document, 'visibilityState'); });

    it('re-checks the account every 15 s while realtime is disconnected and the tab is visible', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const { me } = signInGirl(true);
      setVisibility('visible');
      renderAt('/verification-pending');
      await screen.findByRole('heading', { name: 'Your profile is being verified' });
      const before = me.mock.calls.length;
      await act(async () => { await vi.advanceTimersByTimeAsync(14_000); });
      expect(me.mock.calls.length).toBe(before);
      await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
      expect(me.mock.calls.length).toBe(before + 1);
      await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
      expect(me.mock.calls.length).toBe(before + 2);
    });

    it('does not re-check while the tab is hidden', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const { me } = signInGirl(true);
      setVisibility('hidden');
      renderAt('/verification-pending');
      await screen.findByRole('heading', { name: 'Your profile is being verified' });
      const before = me.mock.calls.length;
      await act(async () => { await vi.advanceTimersByTimeAsync(46_000); });
      expect(me.mock.calls.length).toBe(before);
    });

    it('re-checks when the tab becomes visible again', async () => {
      const { me } = signInGirl(true);
      setVisibility('visible');
      renderAt('/verification-pending');
      await screen.findByRole('heading', { name: 'Your profile is being verified' });
      const before = me.mock.calls.length;
      act(() => { document.dispatchEvent(new Event('visibilitychange')); });
      await waitFor(() => expect(me.mock.calls.length).toBe(before + 1));
    });
  });
});
