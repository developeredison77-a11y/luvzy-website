import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDemoStore } from '../src/stores/demoStore';
import { ApiRequestError, customerApi } from '../src/services/customerApi';
import { renderApp, resetAppState } from './helpers';

const hostApis = ['hostEarningsOverview', 'hostEarningsStatistics', 'hostEarningsChart', 'hostWithdrawalEligibility', 'hostWithdrawals', 'hostPayoutAccount'] as const;

function signIn(role: 'boy' | 'girl') {
  vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { id: 7, name: 'Earner', email: null, profile_type: role, date_of_birth: '2001-01-01', city: 'Mysuru', notifications_enabled: false } });
  vi.spyOn(customerApi, 'wallet').mockResolvedValue({ data: { balance: 500, unit: 'COIN', payments: { enabled: true, provider: 'razorpay', mode: 'test' } } });
  vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: null });
  useDemoStore.getState().signIn({ name: 'Earner', role });
}

function spyHostApis() {
  return {
    overview: vi.spyOn(customerApi, 'hostEarningsOverview').mockResolvedValue({ data: { currency: 'INR', withdrawable_balance: '1250.75', reserved_withdrawals: null, earnings_data_available: false } } as unknown as Awaited<ReturnType<typeof customerApi.hostEarningsOverview>>),
    statistics: vi.spyOn(customerApi, 'hostEarningsStatistics').mockResolvedValue({ data: {} } as unknown as Awaited<ReturnType<typeof customerApi.hostEarningsStatistics>>),
    chart: vi.spyOn(customerApi, 'hostEarningsChart').mockResolvedValue({ data: { period: '7d', currency: 'INR', granularity: 'day', earnings_data_available: false, total_earnings: null, points: [] } } as unknown as Awaited<ReturnType<typeof customerApi.hostEarningsChart>>),
    eligibility: vi.spyOn(customerApi, 'hostWithdrawalEligibility').mockResolvedValue({ data: { currency: 'INR', is_eligible: false, checks: [] } } as unknown as Awaited<ReturnType<typeof customerApi.hostWithdrawalEligibility>>),
    withdrawals: vi.spyOn(customerApi, 'hostWithdrawals').mockResolvedValue({ data: { data: [], current_page: 1, last_page: 1, total: 0 } } as unknown as Awaited<ReturnType<typeof customerApi.hostWithdrawals>>),
    payout: vi.spyOn(customerApi, 'hostPayoutAccount').mockResolvedValue({ data: { payout_account: null } } as unknown as Awaited<ReturnType<typeof customerApi.hostPayoutAccount>>),
  };
}

describe('Earnings page and the host-only earnings endpoints', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('redirects a boy account away from host earnings without calling host-only endpoints', async () => {
    signIn('boy');
    const spies = spyHostApis();
    renderApp('/earnings');

    await waitFor(() => expect(screen.getAllByRole('link', { name: 'Home', exact: true }).some((link) => link.classList.contains('active'))).toBe(true));
    expect(screen.queryByRole('heading', { name: 'Earnings', exact: true })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Payout Account' })).not.toBeInTheDocument();
    for (const name of hostApis) expect(customerApi[name]).not.toHaveBeenCalled();
    expect(Object.values(spies)).toHaveLength(hostApis.length);
  });

  it('still loads balances, chart, eligibility, withdrawals and the payout account for a host', async () => {
    signIn('girl');
    spyHostApis();
    renderApp('/earnings');

    await waitFor(() => expect(customerApi.hostEarningsOverview).toHaveBeenCalledTimes(1));
    for (const name of hostApis) await waitFor(() => expect(customerApi[name]).toHaveBeenCalled());
    expect(await screen.findByText('₹1,250.75')).toBeInTheDocument();
  });

  it('lets the host show and hide the account number while adding a payout account', async () => {
    signIn('girl');
    spyHostApis();
    renderApp('/earnings');

    fireEvent.click(await screen.findByRole('button', { name: 'Payout Account' }));
    const input = await screen.findByLabelText('Account number');
    expect(input).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'Show account number' }));
    expect(input).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Hide account number' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Hide account number' }));
    expect(input).toHaveAttribute('type', 'password');
  });

  it('shows the server payout errors under each field, without browser popups, and clears one when edited', async () => {
    signIn('girl');
    spyHostApis();
    const save = vi.spyOn(customerApi, 'saveHostPayoutAccount').mockRejectedValue(new ApiRequestError('Invalid.', {
      account_number: ['Enter a valid account number (9 to 18 digits).'],
      ifsc_code: ['Enter a valid 11-character IFSC code, like ABCD0123456.'],
    }, 422));
    renderApp('/earnings');

    fireEvent.click(await screen.findByRole('button', { name: 'Payout Account' }));
    const form = (await screen.findByRole('button', { name: 'Save Payout Account' })).closest('form')!;
    expect(form).toHaveAttribute('novalidate');
    fireEvent.submit(form);

    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Enter a valid account number (9 to 18 digits).')).toBeInTheDocument();
    const number = screen.getByLabelText('Account number');
    const ifsc = screen.getByLabelText('IFSC code');
    expect(number).toHaveAttribute('aria-invalid', 'true');
    expect(ifsc).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText('The request could not be completed.')).not.toBeInTheDocument();

    fireEvent.input(number, { target: { value: '123456789' } });
    expect(screen.queryByText('Enter a valid account number (9 to 18 digits).')).not.toBeInTheDocument();
    expect(number).not.toHaveAttribute('aria-invalid');
    expect(screen.getByText('Enter a valid 11-character IFSC code, like ABCD0123456.')).toBeInTheDocument();
  });
});
