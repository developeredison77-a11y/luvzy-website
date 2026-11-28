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
