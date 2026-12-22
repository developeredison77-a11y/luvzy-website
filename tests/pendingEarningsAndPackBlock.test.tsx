import { cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { customerApi, type ChatConversation } from '../src/services/customerApi';
import { useDemoStore } from '../src/stores/demoStore';
import { chatConversation, renderApp, resetAppState, signInWithStubs, wallet } from './helpers';

const emptyPage = { data: [], has_more: false, next_before_id: null, next_after_id: null };

function setupChat(conversation: ChatConversation) {
  signInWithStubs({ role: 'boy' });
  vi.spyOn(customerApi, 'chatConversations').mockResolvedValue({ data: [conversation], current_page: 1, last_page: 1, total: 1 });
  vi.spyOn(customerApi, 'chatConversation').mockResolvedValue({ data: conversation });
  vi.spyOn(customerApi, 'chatMessages').mockResolvedValue(emptyPage);
  vi.spyOn(customerApi, 'chatUnreadCount').mockResolvedValue({ unread_count: 0 });
}

describe('chat when a new pack cannot start', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('shows the paused note and disables sending', async () => {
    setupChat(chatConversation({ remaining: 0, limit_reached: false, pack_start_blocked: true }));
    renderApp('/chats/3');
    expect(await screen.findByText('Coin spending is paused on your account.')).toBeInTheDocument();
    expect(screen.getByTestId('chat-charge-note')).toHaveTextContent('Coin spending is paused');
    expect(screen.getByRole('textbox', { name: 'Type a message' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Send message' })).toBeDisabled();
  });

  it('keeps the composer open when the flag is false', async () => {
    setupChat(chatConversation({ remaining: 5, pack_start_blocked: false }));
    renderApp('/chats/3');
    await screen.findByRole('textbox', { name: 'Type a message' });
    expect(screen.getByRole('textbox', { name: 'Type a message' })).toBeEnabled();
    expect(screen.queryByTestId('chat-charge-note')).not.toBeInTheDocument();
  });
});

describe('pending earnings and withdrawal statuses', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  function setup(withdrawals: Array<Record<string, unknown>>, eligibilityExtra: Record<string, unknown> = {}) {
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { id: 7, name: 'Earner', email: null, profile_type: 'girl', date_of_birth: '2001-01-01', city: 'Mysuru', notifications_enabled: false } });
    vi.spyOn(customerApi, 'wallet').mockResolvedValue(wallet(10));
    vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: null });
    useDemoStore.getState().signIn({ name: 'Earner', role: 'girl' });
    type Resp<K extends keyof typeof customerApi> = Awaited<ReturnType<(typeof customerApi)[K]>>;
    vi.spyOn(customerApi, 'hostEarningsOverview').mockResolvedValue({ data: { currency: 'INR', withdrawable_balance: '800.00', available_balance: '800.00', pending_earnings: '150.50', pending_next_release_at: '2026-12-20T00:00:00+00:00', earnings_hold_days: 7, reserved_withdrawals: null, earnings_data_available: true } } as unknown as Resp<'hostEarningsOverview'>);
    vi.spyOn(customerApi, 'hostEarningsStatistics').mockResolvedValue({ data: {} } as unknown as Resp<'hostEarningsStatistics'>);
    vi.spyOn(customerApi, 'hostEarningsChart').mockResolvedValue({ data: { period: '7d', currency: 'INR', granularity: 'day', earnings_data_available: false, total_earnings: null, points: [] } } as unknown as Resp<'hostEarningsChart'>);
    vi.spyOn(customerApi, 'hostWithdrawalEligibility').mockResolvedValue({ data: { currency: 'INR', is_eligible: false, pending_balance: '150.50', pending_next_release_at: '2026-12-20T00:00:00+00:00', earnings_hold_days: 7, checks: [], ...eligibilityExtra } } as unknown as Resp<'hostWithdrawalEligibility'>);
    vi.spyOn(customerApi, 'hostWithdrawals').mockResolvedValue({ data: { data: withdrawals, current_page: 1, last_page: 1, total: withdrawals.length } } as unknown as Resp<'hostWithdrawals'>);
    vi.spyOn(customerApi, 'hostPayoutAccount').mockResolvedValue({ data: { payout_account: null } } as unknown as Resp<'hostPayoutAccount'>);
  }

  it('shows pending apart from the withdrawable balance, without claiming a hold', async () => {
    setup([]);
    renderApp('/earnings');
    const pending = await screen.findByTestId('earnings-pending');
    expect(pending).toHaveTextContent('Pending: ₹150.50');
    expect(pending).not.toHaveTextContent('next release');
    expect(pending).not.toHaveTextContent('held 7 days');
    expect(await screen.findByText('₹800.00')).toBeInTheDocument();
    expect(await screen.findByTestId('eligibility-pending')).toHaveTextContent('₹150.50 is still pending');
  });

  it('shows the amount under referral or payment review only when it is above zero', async () => {
    setup([], { referral_review_balance: '30.00' });
    renderApp('/earnings');
    expect(await screen.findByTestId('earnings-under-review')).toHaveTextContent('₹30.00 of your earnings is under review and cannot be withdrawn yet.');
    cleanup();
    vi.restoreAllMocks();
    resetAppState();
    setup([], { referral_review_balance: '0.00' });
    renderApp('/earnings');
    await screen.findByTestId('earnings-pending');
    expect(screen.queryByTestId('earnings-under-review')).not.toBeInTheDocument();
  });

  it('labels a failed payout as returned funds and shows the settlement reference of a completed one', async () => {
    const base = { currency: 'INR', requested_at: '2026-12-01T10:00:00+00:00', processed_at: null, payout_method: null, rejection_reason: null };
    setup([
      { ...base, id: 1, reference: 'W1', amount: '100.00', status: 'failed', completed_at: null, settlement_reference: null },
      { ...base, id: 2, reference: 'W2', amount: '200.00', status: 'completed', completed_at: '2026-12-03T10:00:00+00:00', settlement_reference: 'UTR123' },
    ]);
    renderApp('/earnings');
    await waitFor(() => expect(screen.getByText('Payout failed — the amount is back in your available balance.')).toBeInTheDocument());
    expect(screen.getByText('Completed')).toBeInTheDocument();
    expect(screen.getByText('Failed')).toBeInTheDocument();
    expect(screen.getByText(/Ref UTR123/)).toBeInTheDocument();
  });
});
