import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/app/App';
import { ApiRequestError, customerApi, type CurrentHostPlan, type HostPlan } from '../src/services/customerApi';
import { resetAppState, signInWithStubs } from './helpers';

const plan = (id: number, name: string, coins: [number, number, number], earn: [number, number, number], extra: Partial<HostPlan> = {}): HostPlan => ({
  id, name, slug: name.toLowerCase(), description: `${name} plan.`, chat_message_limit: 20,
  chat_coins_per_package: coins[0], audio_coins_per_minute: coins[1], video_coins_per_minute: coins[2], commission_percentage: '30.00',
  earnings_paise: { chat_package: earn[0], audio_minute: earn[1], video_minute: earn[2] }, ...extra,
});
const plans = [plan(1, 'Friendly', [10, 20, 40], [60, 120, 240], { is_default: true }), plan(2, 'Standard', [15, 30, 60], [90, 180, 360]), plan(3, 'Premium', [20, 40, 80], [120, 240, 480])];
const current = (selected: HostPlan, overrides: Partial<CurrentHostPlan> = {}): { data: CurrentHostPlan } => ({ data: { plan: selected, selected_at: null, change_interval_days: 7, next_change_at: null, ...overrides } });

function Address() { return <output data-testid="address">{useLocation().pathname}</output>; }
const renderAt = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /><Address /></MemoryRouter>);

describe('Host plans for girls', () => {
  const gated = (lifetime: number) => plans.map((item) => ({ ...item, minimum_lifetime_withdrawal_minor: [0, 2_000_000, 5_000_000][item.id - 1], eligible: lifetime >= [0, 2_000_000, 5_000_000][item.id - 1] }));

  it('explains the withdrawal rule, shows her total and disables plans she has not unlocked', async () => {
    signInWithStubs({ role: 'girl' });
    vi.spyOn(customerApi, 'hostPlans').mockResolvedValue({ data: gated(2_500_000), lifetime_withdrawn_minor: 2_500_000 });
    vi.spyOn(customerApi, 'currentHostPlan').mockResolvedValue(current(plans[0], { lifetime_withdrawn_minor: 2_500_000 }));
    const select = vi.spyOn(customerApi, 'selectHostPlan');
    renderAt('/host-plans');

    expect(await screen.findByText(/Friendly is open to everyone\. Standard unlocks after ₹20,000 and Premium unlocks after ₹50,000 in total successful withdrawals\./)).toBeInTheDocument();
    expect(screen.getByText(/You have withdrawn ₹25,000 so far\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /choose standard/i })).toBeEnabled();
    const premium = screen.getByRole('article', { name: 'Premium plan' });
    expect(within(premium).getByRole('button', { name: 'Premium is locked' })).toBeDisabled();
    expect(within(premium).getByText('Unlocks after ₹50,000 withdrawn')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /choose premium/i })).not.toBeInTheDocument();
    expect(select).not.toHaveBeenCalled();
  });

  it('shows the default tag only when her current plan is the default plan', async () => {
    signInWithStubs({ role: 'girl' });
    vi.spyOn(customerApi, 'hostPlans').mockResolvedValue({ data: gated(5_000_000), lifetime_withdrawn_minor: 5_000_000 });
    // After a system move-down selected_at is null although she is on Standard, which is not the default plan.
    vi.spyOn(customerApi, 'currentHostPlan').mockResolvedValue(current(plans[1]));
    renderAt('/host-plans');
    await screen.findByRole('article', { name: 'Standard plan, your current plan' });
    expect(screen.queryByText('default', { exact: true })).not.toBeInTheDocument();
    cleanup();

    vi.restoreAllMocks();
    vi.spyOn(customerApi, 'hostPlans').mockResolvedValue({ data: gated(5_000_000), lifetime_withdrawn_minor: 5_000_000 });
    vi.spyOn(customerApi, 'currentHostPlan').mockResolvedValue(current(plans[0]));
    renderAt('/host-plans');
    await screen.findByRole('article', { name: 'Friendly plan, your current plan' });
    expect(screen.getByText('default', { exact: true })).toBeInTheDocument();
  });

  it('shows the server reason when it refuses a plan the page believed was unlocked', async () => {
    signInWithStubs({ role: 'girl' });
    vi.spyOn(customerApi, 'hostPlans').mockResolvedValue({ data: gated(2_000_000), lifetime_withdrawn_minor: 2_000_000 });
    vi.spyOn(customerApi, 'currentHostPlan').mockResolvedValue(current(plans[0]));
    vi.spyOn(customerApi, 'selectHostPlan').mockRejectedValue(new ApiRequestError('The Standard plan unlocks after ₹20,000 in total successful withdrawals.', { plan_id: ['x'] }, 422));
    const user = userEvent.setup();
    renderAt('/host-plans');

    await user.click(await screen.findByRole('button', { name: /choose standard/i }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Switch to Standard' }));
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('unlocks after ₹20,000');
  });

  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('sends girls from the coin store to their host plans and shows what each plan earns', async () => {
    signInWithStubs({ role: 'girl' });
    vi.spyOn(customerApi, 'hostPlans').mockResolvedValue({ data: plans });
    vi.spyOn(customerApi, 'currentHostPlan').mockResolvedValue(current(plans[0]));
    const packages = vi.spyOn(customerApi, 'walletPackages');
    renderAt('/wallet');

    expect(await screen.findByRole('heading', { name: 'Host Plans', level: 1 })).toBeInTheDocument();
    expect(screen.getByTestId('address').textContent).toBe('/host-plans');
    expect(packages).not.toHaveBeenCalled();
    const friendly = await screen.findByRole('article', { name: 'Friendly plan, your current plan' });
    expect(within(friendly).getByText('You earn ₹2.40 / min')).toBeInTheDocument();
    expect(within(friendly).getByRole('button', { name: 'Current plan' })).toBeDisabled();
    const premium = screen.getByRole('article', { name: 'Premium plan' });
    expect(within(premium).getByText('80 coins / min')).toBeInTheDocument();
    expect(within(premium).getByText('You earn ₹4.80 / min')).toBeInTheDocument();
    expect(screen.getByText(/You can change your plan now/)).toBeInTheDocument();
  });

  it('switches plan after confirming, then shows when the next change is possible', async () => {
    signInWithStubs({ role: 'girl' });
    vi.spyOn(customerApi, 'hostPlans').mockResolvedValue({ data: plans });
    vi.spyOn(customerApi, 'currentHostPlan').mockResolvedValue(current(plans[0]));
    const select = vi.spyOn(customerApi, 'selectHostPlan').mockResolvedValue(current(plans[2], { selected_at: '2026-11-21T10:00:00Z', next_change_at: '2099-11-28T10:00:00Z' }));
    const user = userEvent.setup();
    renderAt('/host-plans');

    await user.click(await screen.findByRole('button', { name: /choose premium/i }));
    const dialog = screen.getByRole('dialog', { name: 'Switch to Premium?' });
    expect(dialog).toHaveTextContent('80 coins per video minute');
    expect(dialog).toHaveTextContent(/your next plan change is possible on .+ \(7 days\)/);
    await user.click(within(dialog).getByRole('button', { name: 'Switch to Premium' }));

    expect(select).toHaveBeenCalledWith(3);
    expect(await screen.findByText(/^You are now on the Premium plan\. You can change your plan again on 28 Nov 2099/)).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Premium plan, your current plan' })).toBeInTheDocument();
    expect(screen.getByText(/Your next plan change is possible on/)).toBeInTheDocument();

    // Trying to switch again before that date explains when, and offers Contact us with the request filled in.
    await user.click(screen.getByRole('button', { name: /choose friendly/i }));
    const wait = screen.getByRole('dialog', { name: /You can switch plans on 28 Nov 2099/ });
    expect(select).toHaveBeenCalledTimes(1);
    await user.click(within(wait).getByRole('link', { name: 'Contact us' }));

    await waitFor(() => expect(screen.getByTestId('address').textContent).toBe('/contact-us'));
    expect(await screen.findByLabelText(/Subject/)).toHaveValue('Request to change my host plan');
    expect((screen.getByLabelText(/Message/) as HTMLTextAreaElement).value).toMatch(/change my host plan from Premium to Friendly before my next change date \(28 Nov 2099/);
  });

  it('keeps the dialog open with the reason when the server refuses the change', async () => {
    signInWithStubs({ role: 'girl' });
    vi.spyOn(customerApi, 'hostPlans').mockResolvedValue({ data: plans });
    vi.spyOn(customerApi, 'currentHostPlan').mockResolvedValue(current(plans[0]));
    vi.spyOn(customerApi, 'selectHostPlan').mockRejectedValue(new ApiRequestError('You can change your plan after 28 Nov.', { plan_id: ['You can change your plan after 28 Nov.'] }, 422));
    const user = userEvent.setup();
    renderAt('/host-plans');

    await user.click(await screen.findByRole('button', { name: /choose standard/i }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Switch to Standard' }));

    const alert = await within(screen.getByRole('dialog')).findByRole('alert');
    expect(alert).toHaveTextContent('You can change your plan after 28 Nov.');
    expect(within(alert).getByRole('link', { name: 'Contact us' })).toHaveAttribute('href', '/contact-us');
  });

  it('tells a girl plainly when earning is not active on her account', async () => {
    signInWithStubs({ role: 'girl' });
    vi.spyOn(customerApi, 'hostPlans').mockRejectedValue(new ApiRequestError('Forbidden', {}, 403));
    vi.spyOn(customerApi, 'currentHostPlan').mockRejectedValue(new ApiRequestError('Forbidden', {}, 403));
    renderAt('/host-plans');

    expect(await screen.findByText('Earning is not active on your account')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument();
  });

  it('keeps coin packages for boys', async () => {
    signInWithStubs({ role: 'boy' });
    const hostPlans = vi.spyOn(customerApi, 'hostPlans');
    vi.spyOn(customerApi, 'walletPackages').mockResolvedValue({ data: [] } as never);
    renderAt('/host-plans');

    await waitFor(() => expect(screen.getByTestId('address').textContent).toBe('/wallet'));
    expect(await screen.findByRole('heading', { name: 'Coin Packages', level: 1 })).toBeInTheDocument();
    expect(hostPlans).not.toHaveBeenCalled();
  });
});
