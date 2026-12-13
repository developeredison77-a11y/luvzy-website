import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/app/App';
import { ApiRequestError, customerApi, SESSION_ENDED_EVENT, type Customer } from '../src/services/customerApi';
import { useDemoStore } from '../src/stores/demoStore';
import type { AccountLock } from '../src/types/models';
import { resetAppState, signInWithStubs } from './helpers';

function Address() {
  const location = useLocation();
  return <output data-testid="address">{location.pathname}</output>;
}
const renderAt = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /><Address /></MemoryRouter>);
const address = () => screen.getByTestId('address').textContent;

const customer = (lock: AccountLock | null, overrides: Partial<Customer> = {}): Customer => ({
  id: 7, name: 'Meera Nair', email: null, profile_type: 'girl', date_of_birth: '2000-01-01', city: 'Kochi', notifications_enabled: true,
  verification_status: 'verified', account_lock: lock, ...overrides,
});

/** Signs a member in with an account lock and stubs the member APIs so calls can be counted. */
function signInLocked(lock: AccountLock | null, role: 'boy' | 'girl' = 'girl') {
  signInWithStubs({ role });
  useDemoStore.getState().signIn({ id: 7, name: 'Meera Nair', role, accountLock: lock });
  const me = vi.spyOn(customerApi, 'me').mockResolvedValue({ user: customer(lock, { profile_type: role }) });
  const home = vi.spyOn(customerApi, 'home').mockRejectedValue(new ApiRequestError('stub', {}, 500));
  const unread = vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: 0 });
  const logout = vi.spyOn(customerApi, 'logout').mockResolvedValue({ message: 'ok' });
  return { me, home, unread, logout };
}
const memberApis = () => [customerApi.home, customerApi.chatUnreadCount, customerApi.inbox, customerApi.incomingCall, customerApi.wallet] as unknown as ReturnType<typeof vi.fn>[];

const PAGES = [
  { lock: 'deactivated', path: '/account-deactivated', heading: 'Your account has been deactivated', pill: 'Account deactivated', title: 'Account deactivated · LUVZY' },
  { lock: 'unverified', path: '/account-unverified', heading: 'Your account is no longer verified', pill: 'Account unverified', title: 'Account unverified · LUVZY' },
] as const;

describe('account lock pages (deactivated / unverified)', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

  describe.each(PAGES)('$lock', ({ lock, path, heading, pill, title }) => {
    it.each(['/home', '/explore', '/chats', '/wallet', '/earnings'])('sends a locked member from %s to the lock page and calls no member API', async (from) => {
      signInLocked(lock);
      renderAt(from);
      expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument();
      expect(address()).toBe(path);
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
      expect(memberApis().map((api) => api.mock.calls.length)).toEqual([0, 0, 0, 0, 0]);
      expect((fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(([url]) => String(url).includes('/api/v1'))).toEqual([]);
    });

    it('shows the plain header with its pill, the page title and no member navigation', async () => {
      signInLocked(lock);
      renderAt(path);
      await screen.findByRole('heading', { name: heading });
      expect(document.querySelector('.nc-verify-header-pill')).toHaveTextContent(pill);
      expect(document.title).toBe(title);
      expect(screen.getAllByRole('button', { name: /sign out/i }).length).toBeGreaterThan(0);
      expect(screen.queryByRole('navigation', { name: 'Main navigation' })).not.toBeInTheDocument();
      expect(screen.queryByRole('navigation', { name: 'Mobile app navigation' })).not.toBeInTheDocument();
    });

    it('reuses the waiting page layout classes (hero, status, steps, link tiles)', async () => {
      signInLocked(lock);
      const { container } = renderAt(path);
      await screen.findByRole('heading', { name: heading });
      expect(container.querySelector('.nc-verify-page .nc-verify-hero .nc-verify-art .nc-verify-badge')).not.toBeNull();
      expect(container.querySelector('.nc-verify-eyebrow')).not.toBeNull();
      expect(container.querySelector('.nc-verify-status')).not.toBeNull();
      expect(container.querySelectorAll('.nc-verify-steps li')).toHaveLength(3);
      expect(container.querySelectorAll('.nc-verify-links a')).toHaveLength(3);
      expect(container.querySelector('.nc-verify-actions a.nc-verify-primary')).toHaveTextContent('Contact us');
      expect(container.querySelector('.nc-verify-actions button.nc-verify-secondary')).toHaveTextContent('Sign out');
    });

    it('Contact us opens /contact-us with the subject prefilled', async () => {
      signInLocked(lock);
      vi.spyOn(customerApi, 'supportRequests').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } } as never);
      const user = userEvent.setup();
      renderAt(path);
      await screen.findByRole('heading', { name: heading });
      await user.click(screen.getByRole('link', { name: 'Contact us' }));
      await waitFor(() => expect(address()).toBe('/contact-us'));
      const subject = await screen.findByDisplayValue(lock === 'deactivated' ? 'Please reactivate my account' : 'Question about my account verification');
      expect(subject).toBeInTheDocument();
    });

    it('signs out from the page: logout is called and the member is signed out', async () => {
      const { logout } = signInLocked(lock);
      const user = userEvent.setup();
      renderAt(path);
      await screen.findByRole('heading', { name: heading });
      await user.click(screen.getAllByRole('button', { name: 'Sign out' })[0]);
      await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(useDemoStore.getState().signedIn).toBe(false));
    });

    it('moves to Home without a toast when the account check says the lock is gone (realtime account hint)', async () => {
      const { me } = signInLocked(lock);
      renderAt(path);
      await screen.findByRole('heading', { name: heading });
      // Other resources do not re-check.
      const before = me.mock.calls.length;
      act(() => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['wallet'] } })); });
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
      expect(me.mock.calls.length).toBe(before);
      me.mockResolvedValue({ user: customer(null) });
      act(() => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['account'] } })); });
      await waitFor(() => expect(address()).toBe('/home'));
      expect(useDemoStore.getState().profile.accountLock).toBeNull();
      expect(document.querySelector('.toast.show')).toBeNull();
    });

    it('a signed-out visitor goes to /login and a member without the lock goes Home', async () => {
      renderAt(path);
      await waitFor(() => expect(address()).toBe('/login'));
      cleanup();
      resetAppState();
      signInLocked(null);
      renderAt(path);
      await waitFor(() => expect(address()).toBe('/home'));
    });
  });

  describe('sign-in lands on the right page', () => {
    it('first session check with account_lock deactivated opens the Deactivated page', async () => {
      useDemoStore.setState({ authStatus: 'checking' });
      vi.spyOn(customerApi, 'me').mockResolvedValue({ user: customer('deactivated') });
      renderAt('/home');
      expect(await screen.findByRole('heading', { name: 'Your account has been deactivated' })).toBeInTheDocument();
      expect(address()).toBe('/account-deactivated');
    });

    it('first session check with account_lock unverified opens the Unverified page', async () => {
      useDemoStore.setState({ authStatus: 'checking' });
      vi.spyOn(customerApi, 'me').mockResolvedValue({ user: customer('unverified', { profile_type: 'boy' }) });
      renderAt('/home');
      expect(await screen.findByRole('heading', { name: 'Your account is no longer verified' })).toBeInTheDocument();
      expect(address()).toBe('/account-unverified');
    });

    it('a locked member never sees the waiting page, and a pending girl without a lock still does', async () => {
      signInLocked('deactivated');
      renderAt('/verification-pending');
      expect(await screen.findByRole('heading', { name: 'Your account has been deactivated' })).toBeInTheDocument();
      expect(address()).toBe('/account-deactivated');
      cleanup();
      resetAppState();
      signInWithStubs({ role: 'girl' });
      useDemoStore.getState().signIn({ id: 7, name: 'Meera Nair', role: 'girl', verificationPending: true });
      vi.spyOn(customerApi, 'me').mockResolvedValue({ user: customer(null, { verification_status: 'pending' }) });
      renderAt('/account-unverified');
      expect(await screen.findByRole('heading', { name: 'Your profile is being verified' })).toBeInTheDocument();
      expect(address()).toBe('/verification-pending');
    });

    it('a locked member on the other lock page is sent to her own', async () => {
      signInLocked('unverified');
      renderAt('/account-deactivated');
      expect(await screen.findByRole('heading', { name: 'Your account is no longer verified' })).toBeInTheDocument();
      expect(address()).toBe('/account-unverified');
    });
  });

  describe('lock transitions', () => {
    it('a 403 account_deactivated from a request moves an active member to the Deactivated page, with no toast', async () => {
      const { me } = signInLocked(null);
      const fetchMock = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ message: 'Your account has been deactivated.', code: 'account_deactivated', toast: { type: 'warning', title: 'Blocked', message: 'Nope' } }), { status: 403, headers: { 'Content-Type': 'application/json' } })));
      vi.stubGlobal('fetch', fetchMock);
      renderAt('/home');
      await waitFor(() => expect(address()).toBe('/home'));
      me.mockResolvedValue({ user: customer('deactivated') });
      await expect(customerApi.favorites()).rejects.toMatchObject({ status: 403 });
      await waitFor(() => expect(address()).toBe('/account-deactivated'));
      expect(document.querySelector('.toast.show')).toBeNull();
      vi.unstubAllGlobals();
    });

    it('a 403 account_unverified re-checks the account and opens the Unverified page', async () => {
      const { me } = signInLocked(null);
      vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ message: 'Not verified.', code: 'account_unverified' }), { status: 403, headers: { 'Content-Type': 'application/json' } }))));
      renderAt('/home');
      await waitFor(() => expect(address()).toBe('/home'));
      me.mockResolvedValue({ user: customer('unverified') });
      await expect(customerApi.favorites()).rejects.toMatchObject({ status: 403 });
      await waitFor(() => expect(address()).toBe('/account-unverified'));
      vi.unstubAllGlobals();
    });

    it('a re-check that moves one lock to the other changes the page, and the status line never shows a toast', async () => {
      const { me } = signInLocked('deactivated');
      renderAt('/account-deactivated');
      await screen.findByRole('heading', { name: 'Your account has been deactivated' });
      me.mockResolvedValue({ user: customer('unverified') });
      act(() => { window.dispatchEvent(new Event('luvzy:account-check')); });
      await waitFor(() => expect(address()).toBe('/account-unverified'));
      expect(document.querySelector('.toast.show')).toBeNull();
    });

    it('a 401 session end (admin sign-out) still signs the member out with no toast', async () => {
      signInLocked(null, 'boy');
      renderAt('/home');
      await waitFor(() => expect(address()).toBe('/home'));
      act(() => { window.dispatchEvent(new CustomEvent(SESSION_ENDED_EVENT, { detail: { code: 'account_inactive', message: 'Account inactive.' } })); });
      await waitFor(() => expect(useDemoStore.getState().signedIn).toBe(false));
      expect(document.querySelector('.toast.show')).toBeNull();
    });
  });

  describe('fallback polling', () => {
    const setVisibility = (state: 'visible' | 'hidden') => Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    afterEach(() => { Reflect.deleteProperty(document, 'visibilityState'); });

    it('re-checks the account every 15 s while realtime is disconnected and the tab is visible, then opens Home', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const { me } = signInLocked('deactivated');
      setVisibility('visible');
      renderAt('/account-deactivated');
      await screen.findByRole('heading', { name: 'Your account has been deactivated' });
      const before = me.mock.calls.length;
      await act(async () => { await vi.advanceTimersByTimeAsync(14_000); });
      expect(me.mock.calls.length).toBe(before);
      me.mockResolvedValue({ user: customer(null) });
      await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
      expect(me.mock.calls.length).toBe(before + 1);
      await waitFor(() => expect(address()).toBe('/home'));
    });

    it('does not re-check while the tab is hidden, and re-checks when it becomes visible again', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const { me } = signInLocked('unverified');
      setVisibility('hidden');
      renderAt('/account-unverified');
      await screen.findByRole('heading', { name: 'Your account is no longer verified' });
      const before = me.mock.calls.length;
      await act(async () => { await vi.advanceTimersByTimeAsync(46_000); });
      expect(me.mock.calls.length).toBe(before);
      setVisibility('visible');
      act(() => { document.dispatchEvent(new Event('visibilitychange')); });
      await waitFor(() => expect(me.mock.calls.length).toBe(before + 1));
    });
  });

  describe('Host Terms on the Unverified page', () => {
    const terms = { status: 'required' as const, current_version: 'v2', accepted_version: null, accepted_at: null };

    it('shows the consent form when the Host Terms are required, and not on the Deactivated page', async () => {
      signInLocked('unverified');
      useDemoStore.getState().updateProfile({ ...useDemoStore.getState().profile, hostTerms: { status: 'required', currentVersion: 'v2', acceptedVersion: null, acceptedAt: null } });
      vi.spyOn(customerApi, 'me').mockResolvedValue({ user: customer('unverified', { host_terms: terms }) });
      const accept = vi.spyOn(customerApi, 'acceptHostTerms').mockResolvedValue({ host_terms: { status: 'accepted', current_version: 'v2', accepted_version: 'v2', accepted_at: '2026-12-11T10:00:00+00:00' } });
      const user = userEvent.setup();
      renderAt('/account-unverified');
      await screen.findByRole('heading', { name: 'Your account is no longer verified' });
      const submit = screen.getByRole('button', { name: 'Accept Host Terms' });
      expect(submit).toBeDisabled();
      await user.click(screen.getByRole('checkbox'));
      await user.click(submit);
      await waitFor(() => expect(accept).toHaveBeenCalledWith('v2'));
      // Still locked: accepting the terms does not lift the lock.
      expect(address()).toBe('/account-unverified');
      cleanup();
      resetAppState();
      signInLocked('deactivated');
      useDemoStore.getState().updateProfile({ ...useDemoStore.getState().profile, hostTerms: { status: 'required', currentVersion: 'v2', acceptedVersion: null, acceptedAt: null } });
      renderAt('/account-deactivated');
      await screen.findByRole('heading', { name: 'Your account has been deactivated' });
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    });
  });
});
