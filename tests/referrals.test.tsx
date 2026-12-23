import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiRequestError, customerApi, type ReferralsSummary } from '../src/services/customerApi';
import { renderApp, resetAppState, signInWithStubs } from './helpers';

const summary = (overrides: Partial<ReferralsSummary> = {}): ReferralsSummary => ({
  code: '7K3M9QXD',
  share_url: 'https://luvzy.example/register?ref=7K3M9QXD',
  qr: { size: 3, rows: ['101', '010', '101'] },
  program: { threshold_minor: 50000, reward_coins: 500, currency: 'INR' },
  totals: { invited: 3, qualified: 1, coins_earned: 500 },
  referrals: { data: [
    { id: 12, name: 'Arjun K.', joined_at: '2026-12-01T10:00:00+00:00', spent_minor: 20000, progress_percent: 40, status: 'in_progress' },
    { id: 13, name: 'Rahul M.', joined_at: '2026-12-02T10:00:00+00:00', spent_minor: 50000, progress_percent: 100, status: 'reward_earned' },
    { id: 14, name: 'Sam P.', joined_at: '2026-12-03T10:00:00+00:00', spent_minor: 50000, progress_percent: 100, status: 'under_review' },
  ], current_page: 1, last_page: 2, per_page: 20, total: 3 },
  rewards: [{ id: 5, referral_id: 13, name: 'Rahul M.', coins: 500, status: 'credited', at: '2026-12-02T11:00:00+00:00' }],
  ...overrides,
});

describe('Referrals page', () => {
  let load: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    resetAppState();
    signInWithStubs({ role: 'boy' });
    load = vi.spyOn(customerApi, 'referrals').mockResolvedValue(summary());
    vi.spyOn(customerApi, 'home').mockResolvedValue({ profile: { role: 'boy' }, people: [], liked_ids: [], stories: [], posts: [] } as never);
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('shows code, QR with quiet zone, progress, statuses and rewards without payment wording', async () => {
    renderApp('/referrals');
    expect(await screen.findByTestId('referral-code')).toHaveTextContent('7K3M9QXD');
    const qr = screen.getByRole('img', { name: /QR code for your referral link/i });
    expect(qr).toHaveAttribute('viewBox', '0 0 11 11');
    expect(qr.querySelector('path')?.getAttribute('d')).toBe('M4 4h1v1h-1zM6 4h1v1h-1zM5 5h1v1h-1zM4 6h1v1h-1zM6 6h1v1h-1z');
    expect(screen.getByText(/Spent ₹200 of ₹500/)).toBeInTheDocument();
    expect(screen.getByText('In progress')).toBeInTheDocument();
    expect(screen.getByText('Reward earned')).toBeInTheDocument();
    expect(screen.getByText('Under review')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: /Arjun K\./ })).toHaveAttribute('aria-valuenow', '40');
    const rewards = screen.getByRole('region', { name: 'Your rewards' });
    expect(within(rewards).getByText('500 coins')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/GST|\bhost|\bcall|UPI|Razorpay/i);
  });

  it('says the team approves rewards and shows a not approved reward generically', async () => {
    load.mockResolvedValue(summary({
      referrals: { data: [
        { id: 14, name: 'Sam P.', joined_at: '2026-12-03T10:00:00+00:00', spent_minor: 50000, progress_percent: 100, status: 'under_review' },
        { id: 15, name: 'Dev R.', joined_at: '2026-12-04T10:00:00+00:00', spent_minor: 50000, progress_percent: 100, status: 'not_eligible' },
      ], current_page: 1, last_page: 1, per_page: 20, total: 2 },
      rewards: [{ id: 6, referral_id: 15, name: 'Dev R.', coins: 500, status: 'voided', at: '2026-12-05T10:00:00+00:00' }],
    }));
    renderApp('/referrals');
    await screen.findByTestId('referral-code');
    expect(screen.getByText(/bonus coins after our team approves the reward\./)).toBeInTheDocument();
    expect(screen.getByText('Under review')).toBeInTheDocument();
    expect(screen.getAllByText('Not approved')).toHaveLength(2);
    expect(screen.getByText('Contact support if you have questions.')).toBeInTheDocument();
    expect(screen.queryByText('Not eligible')).not.toBeInTheDocument();
  });

  it('copies the code and link, and offers Share only when the browser supports it', async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    renderApp('/referrals');
    await screen.findByTestId('referral-code');
    expect(screen.queryByRole('button', { name: /share/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /copy code/i }));
    expect(writeText).toHaveBeenCalledWith('7K3M9QXD');
    await user.click(screen.getByRole('button', { name: /copy link/i }));
    expect(writeText).toHaveBeenLastCalledWith('https://luvzy.example/register?ref=7K3M9QXD');
    expect(await screen.findByText('Link copied')).toBeInTheDocument();
  });

  it('shows Share and calls navigator.share', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, share });
    const user = userEvent.setup();
    renderApp('/referrals');
    await user.click(await screen.findByRole('button', { name: /share/i }));
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://luvzy.example/register?ref=7K3M9QXD' }));
  });

  it('paginates the friends list', async () => {
    const user = userEvent.setup();
    renderApp('/referrals');
    await screen.findByTestId('referral-code');
    load.mockResolvedValue(summary({ referrals: { data: [], current_page: 2, last_page: 2, per_page: 20, total: 3 } }));
    await user.click(screen.getByRole('button', { name: /next/i }));
    await waitFor(() => expect(load).toHaveBeenLastCalledWith(2, expect.anything()));
    expect(await screen.findByText(/Page 2 of 2/)).toBeInTheDocument();
  });

  it('refreshes on a realtime referrals update', async () => {
    renderApp('/referrals');
    await screen.findByTestId('referral-code');
    const calls = load.mock.calls.length;
    act(() => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['referrals'] } })); });
    await waitFor(() => expect(load.mock.calls.length).toBe(calls + 1));
  });

  it('a realtime update during a page change reloads the new page, not the old one', async () => {
    const user = userEvent.setup();
    renderApp('/referrals');
    await screen.findByTestId('referral-code');
    let release: (value: ReferralsSummary) => void = () => {};
    load.mockImplementationOnce(() => new Promise<ReferralsSummary>((resolve) => { release = resolve; }));
    load.mockResolvedValue(summary({ referrals: { data: [], current_page: 2, last_page: 2, per_page: 20, total: 3 } }));
    await user.click(screen.getByRole('button', { name: /next/i }));
    await waitFor(() => expect(load).toHaveBeenLastCalledWith(2, expect.anything()));
    act(() => { window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['referrals'] } })); });
    await waitFor(() => expect(load.mock.calls.length).toBeGreaterThanOrEqual(3));
    expect(load).toHaveBeenLastCalledWith(2, expect.anything());
    act(() => { release(summary()); });
    expect(await screen.findByText(/Page 2 of 2/)).toBeInTheDocument();
  });

  it('shows an empty state and an error state with retry', async () => {
    load.mockResolvedValueOnce(summary({ referrals: { data: [], current_page: 1, last_page: 1, per_page: 20, total: 0 }, rewards: [] }));
    renderApp('/referrals');
    expect(await screen.findByText(/No friends yet/)).toBeInTheDocument();
    cleanup();
    load.mockRejectedValueOnce(new ApiRequestError('Boom happened.', {}, 500));
    renderApp('/referrals');
    expect(await screen.findByRole('alert')).toHaveTextContent('Boom happened.');
    await userEvent.setup().click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByTestId('referral-code')).toBeInTheDocument();
  });

  it('sends girls home and hides the link for them', async () => {
    resetAppState();
    cleanup();
    vi.restoreAllMocks();
    signInWithStubs({ role: 'girl' });
    const girlLoad = vi.spyOn(customerApi, 'referrals').mockResolvedValue(summary());
    renderApp('/referrals');
    await waitFor(() => expect(screen.queryByTestId('referral-code')).not.toBeInTheDocument());
    expect(girlLoad).not.toHaveBeenCalled();
  });
});
