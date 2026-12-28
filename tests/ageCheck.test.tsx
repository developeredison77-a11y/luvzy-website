import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/app/App';
import { ApiRequestError, customerApi, VERIFICATION_PENDING_EVENT, type Customer } from '../src/services/customerApi';
import { useDemoStore } from '../src/stores/demoStore';
import type { AgeCheck } from '../src/types/models';
import { coinPackages, resetAppState, signInWithStubs, wallet } from './helpers';

function Address() {
  const location = useLocation();
  return <output data-testid="address">{location.pathname}</output>;
}
const renderAt = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /><Address /></MemoryRouter>);
const address = () => screen.getByTestId('address').textContent;

const customer = (ageCheck: AgeCheck, overrides: Partial<Customer> = {}): Customer => ({
  id: 7, name: 'Test Member', email: null, profile_type: 'boy', date_of_birth: null, city: 'Kochi', notifications_enabled: true, age_check: ageCheck, ...overrides,
});

function signInAged(ageCheck: AgeCheck, role: 'boy' | 'girl' = 'boy') {
  signInWithStubs({ role });
  useDemoStore.getState().signIn({ id: 7, name: 'Test Member', role, ageCheck });
  const me = vi.spyOn(customerApi, 'me').mockResolvedValue({ user: customer(ageCheck, { profile_type: role }) });
  vi.spyOn(customerApi, 'home').mockRejectedValue(new ApiRequestError('stub', {}, 500));
  vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: 0 });
  vi.spyOn(customerApi, 'logout').mockResolvedValue({ message: 'ok' });
  return { me };
}
const memberApis = () => [customerApi.home, customerApi.chatUnreadCount, customerApi.inbox, customerApi.incomingCall, customerApi.wallet] as unknown as ReturnType<typeof vi.fn>[];

const dateInput = () => screen.getByLabelText(/date of birth/i, { selector: 'input' });
const confirmButton = () => screen.getByRole('button', { name: 'Confirm date of birth' });

beforeEach(() => { resetAppState(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe.each([
  { check: 'required' as const, path: '/confirm-date-of-birth', heading: 'Confirm your date of birth' },
  { check: 'restricted' as const, path: '/age-restricted', heading: 'LUVZY is for adults 18+ only' },
])('age check $check', ({ check, path, heading }) => {
  it.each(['/home', '/host-plans', '/safety', '/verification-pending'])('sends the member from %s to its page and calls no member API', async (from) => {
    signInAged(check);
    renderAt(from);
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
    expect(address()).toBe(path);
    expect(memberApis().map((api) => api.mock.calls.length)).toEqual([0, 0, 0, 0, 0]);
    expect(screen.getByRole('link', { name: /^Delete account/ })).toHaveAttribute('href', '/delete-account');
    expect(screen.getAllByRole('link', { name: /contact support/i })[0]).toHaveAttribute('href', '/contact-us');
    expect(screen.getAllByRole('button', { name: /sign out/i }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('navigation', { name: 'Mobile app navigation' })).not.toBeInTheDocument();
  });

  it.each(['/delete-account', '/terms', '/privacy-policy'])('keeps %s reachable', async (page) => {
    signInAged(check);
    renderAt(page);
    await waitFor(() => expect(document.querySelector('.standalone-page')).toBeInTheDocument());
    expect(address()).toBe(page);
  });

  it('lets a boy open his wallet; a refused purchase does not loop', async () => {
    const { me } = signInAged(check);
    vi.spyOn(customerApi, 'walletPackages').mockResolvedValue({ data: coinPackages });
    vi.spyOn(customerApi, 'walletTransactions').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } } as unknown as Awaited<ReturnType<typeof customerApi.walletTransactions>>);
    vi.spyOn(customerApi, 'walletOrders').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } } as unknown as Awaited<ReturnType<typeof customerApi.walletOrders>>);
    vi.mocked(customerApi.wallet).mockResolvedValue(wallet(500, true, true));
    const buy = vi.spyOn(customerApi, 'createDemoWalletPurchase').mockRejectedValue(new ApiRequestError('Purchases are paused.', {}, 403, { code: 'date_of_birth_required' }));
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderAt(path);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('link', { name: /^Wallet/ }));
    await waitFor(() => expect(address()).toBe('/wallet'));
    await user.click((await screen.findAllByRole('button', { name: /110/ }))[0]!);
    expect((await screen.findAllByText('Purchases are paused.')).length).toBeGreaterThan(0);
    expect(buy).toHaveBeenCalledTimes(1);
    expect(address()).toBe('/wallet');
    expect(me.mock.calls.length).toBeLessThan(3);
  });

  it('lets a host open her earnings', async () => {
    signInAged(check, 'girl');
    const overview = vi.spyOn(customerApi, 'hostEarningsOverview').mockRejectedValue(new ApiRequestError('stub', {}, 500));
    for (const name of ['hostEarningsStatistics', 'hostEarningsChart', 'hostWithdrawalEligibility', 'hostWithdrawals', 'hostPayoutAccount'] as const) vi.spyOn(customerApi, name).mockRejectedValue(new ApiRequestError('stub', {}, 500));
    renderAt(path);
    expect(screen.queryByRole('link', { name: /^Wallet/ })).not.toBeInTheDocument();
    await userEvent.setup().click(await screen.findByRole('link', { name: /^Earnings and withdrawals/ }));
    await waitFor(() => expect(overview).toHaveBeenCalled());
    expect(address()).toBe('/earnings');
  });

  it('signs out', async () => {
    signInAged(check);
    renderAt(path);
    await userEvent.setup().click((await screen.findAllByRole('button', { name: /sign out/i }))[0]!);
    await waitFor(() => expect(useDemoStore.getState().signedIn).toBe(false));
  });
});

describe('restricted page', () => {
  const note = /Your recorded earnings are kept\. Withdrawals are on hold/;
  it.each([['girl', 1], ['boy', 0]] as const)('shows the earnings hold note to a %s: %i', async (role, count) => {
    signInAged('restricted', role);
    renderAt('/age-restricted');
    await screen.findByRole('heading', { level: 1, name: 'LUVZY is for adults 18+ only' });
    expect(screen.queryAllByText(note)).toHaveLength(count);
  });
});

describe('age check from the server', () => {
  it.each([['date_of_birth_required', 'required', '/confirm-date-of-birth'], ['age_restricted', 'restricted', '/age-restricted']] as const)('re-checks the account on 403 %s', async (code, check, path) => {
    signInAged(null);
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: customer(check) });
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => new Response(JSON.stringify({ code }), { status: 403 })));
    renderAt('/settings');
    const listener = vi.fn();
    window.addEventListener(VERIFICATION_PENDING_EVENT, listener);
    await expect(customerApi.notificationsPage()).rejects.toMatchObject({ code });
    window.removeEventListener(VERIFICATION_PENDING_EVENT, listener);
    expect(listener).toHaveBeenCalled();
    await waitFor(() => expect(address()).toBe(path));
    vi.unstubAllGlobals();
  });
});

describe('confirm date of birth form', () => {
  const open = async () => {
    const { me } = signInAged('required');
    const confirm = vi.spyOn(customerApi, 'confirmDateOfBirth');
    renderAt('/confirm-date-of-birth');
    await screen.findByRole('heading', { level: 1, name: 'Confirm your date of birth' });
    return { me, confirm };
  };

  it('blocks an empty or under-18 date without sending it', async () => {
    const { confirm } = await open();
    const user = userEvent.setup();
    await user.click(confirmButton());
    expect(screen.getByText('Please select your date of birth.')).toBeInTheDocument();
    fireEvent.change(dateInput(), { target: { value: `${new Date().getFullYear() - 10}-01-01` } });
    await user.click(confirmButton());
    expect(screen.getByText('You must be at least 18 years old to join.')).toBeInTheDocument();
    expect(confirm).not.toHaveBeenCalled();
  });

  it('shows the server field error', async () => {
    const { confirm } = await open();
    confirm.mockRejectedValue(new ApiRequestError('Invalid.', { date_of_birth: ['Server says no.'] }, 422));
    fireEvent.change(dateInput(), { target: { value: '1995-06-15' } });
    await userEvent.setup().click(confirmButton());
    expect(await screen.findByText('Server says no.')).toBeInTheDocument();
    expect(address()).toBe('/confirm-date-of-birth');
  });

  it('continues to home after a successful save', async () => {
    const { me, confirm } = await open();
    confirm.mockImplementation(async () => {
      me.mockResolvedValue({ user: customer(null, { date_of_birth: '1995-06-15' }) });
      return { age_check: null, date_of_birth: '1995-06-15' };
    });
    fireEvent.change(dateInput(), { target: { value: '1995-06-15' } });
    await userEvent.setup().click(confirmButton());
    expect(confirm).toHaveBeenCalledWith('1995-06-15');
    await waitFor(() => expect(address()).toBe('/home'));
  });

  it('hides the form while the date is under review', async () => {
    const { confirm } = await open();
    confirm.mockRejectedValue(new ApiRequestError('Your date of birth is being reviewed by our team.', {}, 409, { code: 'date_of_birth_under_review' }));
    fireEvent.change(dateInput(), { target: { value: '1995-06-15' } });
    await userEvent.setup().click(confirmButton());
    expect(await screen.findByText('Your date of birth is being reviewed by our team.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirm date of birth' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /sign out/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /contact support/i })[0]).toHaveAttribute('href', '/contact-us');
    expect(screen.getByRole('link', { name: /^Delete account/ })).toHaveAttribute('href', '/delete-account');
    expect(address()).toBe('/confirm-date-of-birth');
  });

  it('moves on when the date was already confirmed elsewhere', async () => {
    const { me, confirm } = await open();
    confirm.mockImplementation(async () => {
      me.mockResolvedValue({ user: customer(null) });
      throw new ApiRequestError('Set.', {}, 409, { code: 'date_of_birth_already_set' });
    });
    fireEvent.change(dateInput(), { target: { value: '1995-06-15' } });
    await userEvent.setup().click(confirmButton());
    await waitFor(() => expect(address()).toBe('/home'));
  });
});
