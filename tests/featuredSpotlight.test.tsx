import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { customerApi, type SpotlightBooking, type SpotlightQuote } from '../src/services/customerApi';
import { renderApp, resetAppState, signInWithStubs } from './helpers';

const settings = {
  enabled: true, visible: true, pricing: { one_day: 150, three_day: 400, seven_day: 850, custom_per_day: 120 },
  minimum_days: 1, maximum_days: 2, advance_days: 90, timezone: 'UTC', cancellation_policy: 'Admin cancellation refunds the original coin charge once.',
};

const addDays = (days: number) => {
  const value = new Date();
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};

const quoteFor = (dates: string[], overrides: Partial<SpotlightQuote> = {}): SpotlightQuote => ({
  dates, day_count: dates.length, package: 'one_day', coins: 150 * dates.length, daily_rate: 150, discount_coins: 0,
  balance: 500, missing_coins: 0, remaining_balance: 500 - 150 * dates.length, pricing_snapshot: {}, ...overrides,
});

const booking = (dates: string[], overrides: Partial<SpotlightBooking> = {}): SpotlightBooking => ({
  reference: 'SPT-1', gender_category: 'boy', dates, day_count: dates.length, package: 'one_day', coins_charged: 450,
  pricing_snapshot: {}, status: 'confirmed', payment_status: 'paid', created_at: null, ...overrides,
});

function stubSpotlight(options: { quote?: (dates: string[]) => SpotlightQuote; bookings?: SpotlightBooking[] } = {}) {
  vi.spyOn(customerApi, 'spotlightCurrent').mockResolvedValue({ data: null });
  vi.spyOn(customerApi, 'spotlightSettings').mockResolvedValue(settings);
  vi.spyOn(customerApi, 'spotlightBookings').mockResolvedValue({ data: options.bookings ?? [] });
  vi.spyOn(customerApi, 'home').mockResolvedValue({ profile: { id: 1, name: 'Asha', age: 25, city: 'Pune', bio: '', photo: null }, wallet_coins: 500 } as unknown as Awaited<ReturnType<typeof customerApi.home>>);
  vi.spyOn(customerApi, 'spotlightAvailability').mockResolvedValue({ gender_category: 'boy', data: Array.from({ length: 91 }, (_, index) => ({ date: addDays(index), status: 'available' as const })) });
  vi.spyOn(customerApi, 'spotlightQuote').mockImplementation((dates) => Promise.resolve((options.quote ?? quoteFor)(dates)));
}

const tiles = () => Array.from(document.querySelectorAll<HTMLButtonElement>('.spotlight-date-grid button:not(:disabled)'));

describe('Featured Spotlight page', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('shows pricing and the day limits before any date is picked', async () => {
    signInWithStubs();
    stubSpotlight();
    renderApp('/featured-spotlight');

    const pricing = await screen.findByRole('group', { name: 'Pricing' });
    expect(within(pricing).getByText('150 coins')).toBeInTheDocument();
    expect(within(pricing).getByText('120 coins/day')).toBeInTheDocument();
    expect(within(pricing).getByText(/Book 1 to 2 days/)).toBeInTheDocument();
  });

  it('asks in an in-page dialog: Cancel keeps the selection, Activate books it', async () => {
    const user = userEvent.setup();
    signInWithStubs();
    stubSpotlight();
    const confirm = vi.spyOn(window, 'confirm');
    const book = vi.spyOn(customerApi, 'spotlightBook').mockResolvedValue({ message: 'ok', data: booking([addDays(0)], { coins_charged: 150 }), wallet_balance: 350 });
    renderApp('/featured-spotlight');
    await screen.findByRole('group', { name: 'Pricing' });

    await user.click(tiles()[0]);
    const activate = screen.getByRole('button', { name: 'Activate Spotlight' });
    await waitFor(() => expect(activate).toBeEnabled());
    await user.click(activate);

    let dialog = await screen.findByRole('dialog', { name: 'Activate Spotlight?' });
    expect(within(dialog).getByText('150 coins')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(tiles()[0]).toHaveAttribute('aria-pressed', 'true');
    expect(book).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Activate Spotlight' }));
    dialog = await screen.findByRole('dialog', { name: 'Activate Spotlight?' });
    await user.click(within(dialog).getByRole('button', { name: 'Activate' }));

    await waitFor(() => expect(book).toHaveBeenCalledTimes(1));
    expect(book).toHaveBeenCalledWith([addDays(0)], expect.any(String));
    expect(confirm).not.toHaveBeenCalled();
    expect(await screen.findByText('Active today')).toBeInTheDocument();
  });

  it('removes one selected date, clears all, and explains the max-days limit', async () => {
    const user = userEvent.setup();
    signInWithStubs();
    stubSpotlight();
    renderApp('/featured-spotlight');
    await screen.findByRole('group', { name: 'Pricing' });

    await user.click(tiles()[0]);
    await user.click(tiles()[1]);
    expect(screen.getByText('2 dates selected')).toBeInTheDocument();
    await user.click(tiles()[2]);
    expect(await screen.findByText('You can select up to 2 days. Remove a date to pick another.')).toBeInTheDocument();
    expect(screen.getByText('2 dates selected')).toBeInTheDocument();

    await user.click(screen.getAllByRole('button', { name: /^Remove / })[0]);
    expect(screen.getByText('1 date selected')).toBeInTheDocument();
    expect(screen.queryByText(/You can select up to/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(screen.queryByText(/dates? selected/)).not.toBeInTheDocument();
    expect(tiles().every((tile) => tile.getAttribute('aria-pressed') === 'false')).toBe(true);
  });

  it('shows the package as a human label, never the raw code', async () => {
    const user = userEvent.setup();
    signInWithStubs();
    stubSpotlight({ quote: (dates) => quoteFor(dates, { package: dates.length === 1 ? 'three_day' : 'custom' }) });
    renderApp('/featured-spotlight');
    await screen.findByRole('group', { name: 'Pricing' });

    await user.click(tiles()[0]);
    expect(await screen.findByText('3 days', { selector: '.spotlight-summary-line strong' })).toBeInTheDocument();
    await user.click(tiles()[1]);
    expect(await screen.findByText('Custom', { selector: '.spotlight-summary-line strong' })).toBeInTheDocument();
    expect(screen.queryByText(/custom$|_/)).not.toBeInTheDocument();
  });

  it('links to the wallet when coins are short and payments are enabled', async () => {
    const user = userEvent.setup();
    signInWithStubs({ paymentsEnabled: true });
    stubSpotlight({ quote: (dates) => quoteFor(dates, { balance: 50, missing_coins: 100, remaining_balance: 0 }) });
    renderApp('/featured-spotlight');
    await screen.findByRole('group', { name: 'Pricing' });

    await user.click(tiles()[0]);
    const link = await screen.findByRole('link', { name: 'Get coins' });
    expect(link).toHaveAttribute('href', '/wallet');
    expect(screen.queryByText('Coin top-up is not available in this account yet.')).not.toBeInTheDocument();
    expect(screen.getByText('Not enough coins', { selector: '.spotlight-buy-reason' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Activate Spotlight' })).toBeDisabled();
    const remaining = screen.getByText('Remaining after purchase').parentElement as HTMLElement;
    expect(within(remaining).getByText('—')).toBeInTheDocument();
  });

  it('keeps the top-up notice when payments are disabled', async () => {
    const user = userEvent.setup();
    signInWithStubs({ paymentsEnabled: false });
    stubSpotlight({ quote: (dates) => quoteFor(dates, { balance: 50, missing_coins: 100, remaining_balance: 0 }) });
    renderApp('/featured-spotlight');
    await screen.findByRole('group', { name: 'Pricing' });

    await user.click(tiles()[0]);
    expect(await screen.findByText('Coin top-up is not available in this account yet.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Get coins' })).not.toBeInTheDocument();
  });

  it('does not crash when a booking arrives without a payment status', async () => {
    signInWithStubs();
    stubSpotlight({ bookings: [booking(['2099-12-01'], { payment_status: null as unknown as SpotlightBooking['payment_status'] })] });
    renderApp('/featured-spotlight');

    expect(await screen.findByText('1 Dec 2099')).toBeInTheDocument();
    expect(screen.getByText('Scheduled')).toHaveClass('spotlight-status');
  });

  it('formats history dates, status pill and charge', async () => {
    signInWithStubs();
    stubSpotlight({ bookings: [booking(['2099-12-01']), booking(['2026-01-01'], { reference: 'SPT-2', status: 'cancelled', payment_status: 'refunded' })] });
    renderApp('/featured-spotlight');

    expect(await screen.findByText('1 Dec 2099')).toBeInTheDocument();
    expect(screen.getByText('Scheduled')).toHaveClass('spotlight-status');
    expect(screen.getByText('450 coins · Paid')).toBeInTheDocument();
    expect(screen.getByText('Cancelled')).toHaveClass('spotlight-status');
    expect(screen.getByText('450 coins · Refunded')).toBeInTheDocument();
  });

  it('shows a girl the team-picks card, her read-only history, and makes no quote or booking calls', async () => {
    signInWithStubs({ role: 'girl' });
    stubSpotlight({ bookings: [booking(['2099-12-01'], { gender_category: 'girl' })] });
    renderApp('/featured-spotlight');

    expect(await screen.findByText(/chosen by the LUVZY team/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Home' })).toHaveAttribute('href', '/home');
    expect(await screen.findByText('1 Dec 2099')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Pricing' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Activate Spotlight' })).not.toBeInTheDocument();
    expect(document.querySelector('.spotlight-date-grid')).toBeNull();
    expect(customerApi.spotlightQuote).not.toHaveBeenCalled();
    expect(customerApi.spotlightAvailability).not.toHaveBeenCalled();
  });

  it('still shows a boy the full booking page', async () => {
    signInWithStubs({ role: 'boy' });
    stubSpotlight();
    renderApp('/featured-spotlight');

    expect(await screen.findByRole('group', { name: 'Pricing' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Activate Spotlight' })).toBeInTheDocument();
    expect(screen.queryByText(/chosen by the LUVZY team/)).not.toBeInTheDocument();
  });

  it('shows a girl a load error with Retry, and loads again on Retry', async () => {
    const user = userEvent.setup();
    signInWithStubs({ role: 'girl' });
    stubSpotlight();
    vi.mocked(customerApi.spotlightBookings).mockRejectedValueOnce(new Error('Server down'));
    renderApp('/featured-spotlight');

    expect(await screen.findByRole('alert')).toHaveTextContent('Server down');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(customerApi.spotlightBookings).toHaveBeenCalledTimes(2);
  });

  it('shows a complimentary booking as chosen by LUVZY, not as a coin charge', async () => {
    signInWithStubs({ role: 'girl' });
    stubSpotlight({ bookings: [booking(['2099-12-01'], { gender_category: 'girl', coins_charged: 0, payment_status: 'complimentary' })] });
    renderApp('/featured-spotlight');

    expect(await screen.findByText('Chosen by LUVZY · Free')).toBeInTheDocument();
    expect(screen.queryByText(/coins ·/)).not.toBeInTheDocument();
  });
});
