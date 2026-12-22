import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError, customerApi } from '../src/services/customerApi';
import { useDemoStore } from '../src/stores/demoStore';
import { renderApp, resetAppState, wallet } from './helpers';

type Resp<K extends keyof typeof customerApi> = Awaited<ReturnType<(typeof customerApi)[K]>>;

const base = { currency: 'INR', requested_at: '2026-12-01T10:00:00+00:00', processed_at: null, completed_at: null, cancelled_at: null, settlement_reference: null, payout_method: null, host_message: null, rejection_reason: null, can_cancel: false };
const row = (overrides: Record<string, unknown>) => ({ ...base, reference: `W${overrides.id}`, amount: '100.00', ...overrides });

const overviewData = (overrides: Record<string, unknown> = {}) => ({ data: { currency: 'INR', withdrawable_balance: '300.00', available_balance: '300.00', pending_earnings: '0.00', reserved_withdrawals: '200.00', total_withdrawn: '500.00', earnings_data_available: true, ...overrides } }) as unknown as Resp<'hostEarningsOverview'>;

function setup(withdrawals: Array<Record<string, unknown>>, overview = overviewData()) {
  vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { id: 7, name: 'Earner', email: null, profile_type: 'girl', date_of_birth: '2001-01-01', city: 'Mysuru', notifications_enabled: false } });
  vi.spyOn(customerApi, 'wallet').mockResolvedValue(wallet(10));
  vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: null });
  useDemoStore.getState().signIn({ name: 'Earner', role: 'girl' });
  const overviewSpy = vi.spyOn(customerApi, 'hostEarningsOverview').mockResolvedValue(overview);
  vi.spyOn(customerApi, 'hostEarningsStatistics').mockResolvedValue({ data: {} } as unknown as Resp<'hostEarningsStatistics'>);
  vi.spyOn(customerApi, 'hostEarningsChart').mockResolvedValue({ data: { period: '7d', currency: 'INR', granularity: 'day', earnings_data_available: false, total_earnings: null, points: [] } } as unknown as Resp<'hostEarningsChart'>);
  vi.spyOn(customerApi, 'hostWithdrawalEligibility').mockResolvedValue({ data: { currency: 'INR', is_eligible: false, checks: [] } } as unknown as Resp<'hostWithdrawalEligibility'>);
  const listSpy = vi.spyOn(customerApi, 'hostWithdrawals').mockResolvedValue({ data: { data: withdrawals, current_page: 1, last_page: 1, total: withdrawals.length } } as unknown as Resp<'hostWithdrawals'>);
  vi.spyOn(customerApi, 'hostPayoutAccount').mockResolvedValue({ data: { payout_account: null } } as unknown as Resp<'hostPayoutAccount'>);
  return { overviewSpy, listSpy };
}

async function openAll() {
  fireEvent.click(await screen.findByRole('link', { name: 'View All' }));
}

describe('withdrawal transparency on the earnings page', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('shows available, reserved and total withdrawn separately, with the reserved note', async () => {
    setup([]);
    renderApp('/earnings');
    expect(await screen.findByText('₹300.00')).toBeInTheDocument();
    expect(screen.getByTestId('earnings-reserved')).toHaveTextContent('Reserved for withdrawal requests: ₹200.00');
    expect(screen.getByTestId('earnings-total-withdrawn')).toHaveTextContent('Total withdrawn: ₹500.00');
    expect(screen.getByTestId('earnings-reserved-note')).toHaveTextContent('cannot be withdrawn again');
  });

  it('hides the reserved note at zero', async () => {
    setup([], overviewData({ reserved_withdrawals: '0.00' }));
    renderApp('/earnings');
    expect(await screen.findByTestId('earnings-reserved')).toHaveTextContent('Reserved for withdrawal requests: ₹0.00');
    expect(screen.queryByTestId('earnings-reserved-note')).not.toBeInTheDocument();
  });

  it('falls back to the data-availability line when the figures are missing', async () => {
    setup([], overviewData({ reserved_withdrawals: null, total_withdrawn: null }));
    renderApp('/earnings');
    await waitFor(() => expect(screen.getByText('Finalized earnings data available')).toBeInTheDocument());
    expect(screen.queryByTestId('earnings-reserved')).not.toBeInTheDocument();
    expect(screen.queryByTestId('earnings-total-withdrawn')).not.toBeInTheDocument();
  });

  it('labels every status with its date and info line, preferring the host message', async () => {
    setup([
      row({ id: 1, status: 'pending', can_cancel: true }),
      row({ id: 2, status: 'approved' }),
      row({ id: 3, status: 'completed', completed_at: '2026-12-03T10:00:00+00:00', settlement_reference: 'UTR123' }),
      row({ id: 4, status: 'rejected', host_message: 'Name mismatch', rejection_reason: 'Name mismatch' }),
      row({ id: 5, status: 'rejected' }),
      row({ id: 6, status: 'failed', host_message: 'Bank closed the account' }),
      row({ id: 7, status: 'failed' }),
      row({ id: 8, status: 'cancelled', cancelled_at: '2026-12-04T10:00:00+00:00' }),
    ]);
    renderApp('/earnings');
    await openAll();
    for (const label of ['Pending', 'Approved', 'Completed', 'Rejected', 'Failed', 'Cancelled']) {
      expect((await screen.findAllByText(label)).length).toBeGreaterThan(0);
    }
    expect(screen.getAllByText(/Requested|Dec/).length).toBeGreaterThan(0);
    expect(screen.getByText('Waiting for review. You can cancel it until it is reviewed.')).toBeInTheDocument();
    expect(screen.getByText('Approved — bank transfer not yet made.')).toBeInTheDocument();
    expect(screen.getByText(/^Paid .*· Ref UTR123$/)).toBeInTheDocument();
    expect(screen.getByText('Name mismatch')).toBeInTheDocument();
    expect(screen.getByText('The amount is back in your available balance.')).toBeInTheDocument();
    expect(screen.getByText('Bank closed the account')).toBeInTheDocument();
    expect(screen.getByText('Payout failed — the amount is back in your available balance.')).toBeInTheDocument();
    expect(screen.getByText(/^Cancelled .* · the amount is back in your available balance\.$/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Cancel request' })).toHaveLength(1);
  });

  it('cancels after confirm: one call, row shows Cancelled, overview reloads', async () => {
    const { overviewSpy, listSpy } = setup([row({ id: 1, status: 'pending', can_cancel: true, amount: '200.00' })]);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const cancelled = row({ id: 1, status: 'cancelled', can_cancel: false, amount: '200.00', cancelled_at: '2026-12-05T10:00:00+00:00' });
    const cancel = vi.spyOn(customerApi, 'cancelHostWithdrawal').mockResolvedValue({ data: cancelled } as unknown as Resp<'cancelHostWithdrawal'>);
    renderApp('/earnings');
    const initialOverviewCalls = (await screen.findByRole('button', { name: 'Cancel request' }), overviewSpy.mock.calls.length);
    listSpy.mockResolvedValue({ data: { data: [cancelled], current_page: 1, last_page: 1, total: 1 } } as unknown as Resp<'hostWithdrawals'>);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel request' }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Cancelled')).toBeInTheDocument();
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledWith(1);
    await waitFor(() => expect(overviewSpy.mock.calls.length).toBeGreaterThan(initialOverviewCalls));
    expect(screen.queryByRole('button', { name: 'Cancel request' })).not.toBeInTheDocument();
  });

  it('does nothing when the confirmation is declined', async () => {
    setup([row({ id: 1, status: 'pending', can_cancel: true })]);
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const cancel = vi.spyOn(customerApi, 'cancelHostWithdrawal');
    renderApp('/earnings');
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel request' }));
    expect(cancel).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Cancel request' })).toBeEnabled();
  });

  it('shows the server error and keeps the row pending when the cancel is refused', async () => {
    const { listSpy } = setup([row({ id: 1, status: 'pending', can_cancel: true })]);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.spyOn(customerApi, 'cancelHostWithdrawal').mockRejectedValue(new ApiRequestError('Refused.', { withdrawal: ['This withdrawal request can no longer be cancelled.'] }, 422));
    renderApp('/earnings');
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel request' }));
    expect(await screen.findByText('This withdrawal request can no longer be cancelled.')).toBeInTheDocument();
    // Shown once, inside the Recent Withdrawals card beside the button, not at the foot of the page.
    expect(screen.getAllByText('This withdrawal request can no longer be cancelled.')).toHaveLength(1);
    expect(document.getElementById('recent-withdrawals')).toContainElement(screen.getByText('This withdrawal request can no longer be cancelled.'));
    expect(screen.getByText('Pending')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel request' })).toBeEnabled());
    // The server answered, so the list is reloaded to show the request's real status.
    await waitFor(() => expect(listSpy.mock.calls.length).toBeGreaterThanOrEqual(2));
  });

  it('shows no cancel button unless can_cancel is exactly true', async () => {
    const { can_cancel: _omit, ...legacy } = row({ id: 1, status: 'pending' });
    setup([legacy, row({ id: 2, status: 'approved', can_cancel: false }), row({ id: 3, status: 'pending', can_cancel: false })]);
    renderApp('/earnings');
    await screen.findAllByText('Pending');
    expect(screen.queryByRole('button', { name: 'Cancel request' })).not.toBeInTheDocument();
  });
});

describe('minimum withdrawal progress and suggested payout date', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  const withMinimum = (withdrawable: string, minimum: string | null) => overviewData({ withdrawable_balance: withdrawable, withdrawal: { minimum_amount: minimum, currency: 'INR', is_eligible: true } });

  it('shows progress and the remaining amount below the minimum', async () => {
    setup([], withMinimum('33.00', '100.00'));
    renderApp('/earnings');
    const block = await screen.findByTestId('earnings-minimum-progress');
    expect(block).toHaveTextContent('Minimum withdrawal: ₹100.00');
    expect(block).toHaveTextContent('₹67.00 more to reach the minimum');
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuemin', '0');
    expect(bar).toHaveAttribute('aria-valuemax', '100');
    expect(bar).toHaveAttribute('aria-valuenow', '33');
  });

  it('says the minimum is reached at and above it', async () => {
    // Reached but not eligible (no verified payout account): no "you can request" promise.
    setup([], withMinimum('100.00', '100.00'));
    renderApp('/earnings');
    expect(await screen.findByTestId('earnings-minimum-progress')).toHaveTextContent("You've reached the minimum.");
    expect(screen.getByTestId('earnings-minimum-progress')).not.toHaveTextContent('You can request a withdrawal');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    cleanup(); vi.restoreAllMocks();
    // Reached and every check passes: she is told she can request now.
    setup([], withMinimum('100.00', '100.00'));
    vi.spyOn(customerApi, 'hostWithdrawalEligibility').mockResolvedValue({ data: { currency: 'INR', is_eligible: true, checks: [] } } as unknown as Resp<'hostWithdrawalEligibility'>);
    vi.spyOn(customerApi, 'hostPayoutAccount').mockResolvedValue({ data: { payout_account: { id: 1, bank_name: 'Bank', account_holder_name: 'Earner', masked_account_number: '••••1234', ifsc_code: 'ABCD0123456', verification_status: 'verified' } } } as unknown as Resp<'hostPayoutAccount'>);
    renderApp('/earnings');
    expect(await screen.findByText(/You can request a withdrawal\./)).toBeInTheDocument();
    cleanup(); vi.restoreAllMocks();
    setup([], withMinimum('450.00', '100.00'));
    renderApp('/earnings');
    expect(await screen.findByTestId('earnings-minimum-progress')).toHaveTextContent("You've reached the minimum");
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  });

  it('hides the block when the minimum is unknown or zero', async () => {
    setup([], withMinimum('50.00', null));
    renderApp('/earnings');
    await screen.findByText('₹50.00');
    expect(screen.queryByTestId('earnings-minimum-progress')).not.toBeInTheDocument();
    cleanup(); vi.restoreAllMocks();
    setup([], withMinimum('50.00', '0.00'));
    renderApp('/earnings');
    await screen.findByText('₹50.00');
    expect(screen.queryByTestId('earnings-minimum-progress')).not.toBeInTheDocument();
  });

  it('appends the suggested payout date to pending and approved info lines only when present', async () => {
    setup([
      row({ id: 1, status: 'pending', suggested_payout_at: '2026-12-08T10:00:00+00:00' }),
      row({ id: 2, status: 'approved', suggested_payout_at: '2026-12-09T10:00:00+00:00' }),
      row({ id: 3, status: 'pending', suggested_payout_at: null }),
    ]);
    renderApp('/earnings');
    await openAll();
    const infos = (await screen.findAllByText(/Waiting for review|Approved/)).map((el) => el.textContent ?? '');
    expect(infos.filter((text) => text.includes('usually paid by'))).toHaveLength(2);
    expect(infos).toContain('Waiting for review. You can cancel it until it is reviewed.');
  });
});
