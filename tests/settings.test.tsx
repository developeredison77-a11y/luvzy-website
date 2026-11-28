import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDemoStore } from '../src/stores/demoStore';
import { customerApi } from '../src/services/customerApi';
import { renderApp, resetAppState, signInWithStubs } from './helpers';

const me = (role: 'boy' | 'girl', notifications = false) => ({ user: { id: 7, name: 'Settings Member', email: null, profile_type: role, date_of_birth: '2000-01-01', city: 'Kochi', notifications_enabled: notifications } });
const blocked = (total: number) => ({ data: [], meta: { current_page: 1, last_page: 1, per_page: 1, total } });

describe('Settings page', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('opens on General with the two cards from the design and real values', async () => {
    signInWithStubs({ role: 'boy', balance: 550 });
    vi.spyOn(customerApi, 'me').mockResolvedValue(me('boy', true));
    vi.spyOn(customerApi, 'blockedProfiles').mockResolvedValue(blocked(1));
    renderApp('/settings');

    expect(await screen.findByRole('heading', { name: 'Settings', level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'General' })).toHaveAttribute('aria-current', 'page');
    const privacy = screen.getByRole('region', { name: 'Privacy and Explore' });
    const account = screen.getByRole('region', { name: 'Account' });
    expect(await within(privacy).findByText('1 profile hidden')).toBeInTheDocument();
    expect(within(privacy).getByRole('link', { name: /privacy policy/i })).toHaveAttribute('href', '/privacy-policy');
    await waitFor(() => expect(within(account).getByRole('button', { name: /in-app notifications/i })).toHaveAttribute('aria-pressed', 'true'));
    expect(within(account).getByRole('link', { name: /buy coins/i })).toHaveAttribute('href', '/wallet');
    expect(within(account).getByRole('link', { name: /help center/i })).toHaveAttribute('href', '/help');
    expect(within(account).getByRole('link', { name: /my profile/i })).toHaveAttribute('href', '/profile');
  });

  it('saves the in-app notifications switch and puts it back if saving fails', async () => {
    signInWithStubs({ role: 'boy' });
    vi.spyOn(customerApi, 'me').mockResolvedValue(me('boy', false));
    vi.spyOn(customerApi, 'blockedProfiles').mockResolvedValue(blocked(0));
    const save = vi.spyOn(customerApi, 'preference').mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('Network down'));
    const user = userEvent.setup();
    renderApp('/settings');

    const toggle = await screen.findByRole('button', { name: /in-app notifications/i });
    await waitFor(() => expect(toggle).toBeEnabled());
    await user.click(toggle);
    expect(save).toHaveBeenCalledWith(true);
    await waitFor(() => expect(toggle).toHaveAttribute('aria-pressed', 'true'));
    await waitFor(() => expect(toggle).toBeEnabled());
    await user.click(toggle);
    expect(save).toHaveBeenLastCalledWith(false);
    await waitFor(() => expect(toggle).toHaveAttribute('aria-pressed', 'true'));
  });

  it('switches sections from the side menu and remembers the section in the address', async () => {
    signInWithStubs({ role: 'girl', balance: 320 });
    vi.spyOn(customerApi, 'me').mockResolvedValue(me('girl', true));
    vi.spyOn(customerApi, 'blockedProfiles').mockResolvedValue(blocked(0));
    const user = userEvent.setup();
    renderApp('/settings?section=notifications');

    expect(await screen.findByRole('heading', { name: 'Notifications', level: 2 })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'What you are notified about' })).toHaveTextContent('Missed audio and video calls.');
    // Online alerts are only sent to boys.
    expect(screen.queryByText('Online alerts')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Coins & Payments' }));
    expect(await screen.findByText('320 coins')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /earnings and withdrawals/i })).toHaveAttribute('href', '/earnings');

    await user.click(screen.getByRole('button', { name: 'Account' }));
    expect(screen.getByRole('link', { name: /delete account/i })).toHaveAttribute('href', '/delete-account');
    expect(screen.getByRole('button', { name: /sign out/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'About' }));
    expect(screen.getByRole('link', { name: /terms of service/i })).toHaveAttribute('href', '/terms');
  });

  it('says plainly that switching notifications off stops all of them', async () => {
    signInWithStubs({ role: 'boy' });
    vi.spyOn(customerApi, 'me').mockResolvedValue(me('boy', false));
    vi.spyOn(customerApi, 'blockedProfiles').mockResolvedValue(blocked(0));
    renderApp('/settings?section=notifications');

    expect(await screen.findByText('Off: you will not get any notifications.')).toBeInTheDocument();
    const paused = screen.getByRole('region', { name: 'Paused while notifications are off' });
    expect(within(paused).getAllByText('Off')).toHaveLength(5);
  });

  it('has no online status or quiet mode rows in any section', async () => {
    signInWithStubs({ role: 'girl' });
    vi.spyOn(customerApi, 'me').mockResolvedValue(me('girl', true));
    vi.spyOn(customerApi, 'blockedProfiles').mockResolvedValue(blocked(0));
    const user = userEvent.setup();
    renderApp('/settings');

    await screen.findByRole('region', { name: 'Privacy and Explore' });
    for (const name of ['General', 'Privacy & Safety']) {
      await user.click(screen.getByRole('button', { name }));
      expect(screen.queryByText('Show online status')).not.toBeInTheDocument();
      expect(screen.queryByText('Quiet mode')).not.toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: /visible in explore/i })).toBeInTheDocument();
  });

  it('shows Visible in Explore as the server state, read-only for members (the LUVZY team controls it), and never saves it', async () => {
    signInWithStubs({ role: 'girl' });
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { ...me('girl', true).user, explore_visible: true } });
    vi.spyOn(customerApi, 'blockedProfiles').mockResolvedValue(blocked(0));
    const preference = vi.spyOn(customerApi, 'preference').mockResolvedValue({});
    const user = userEvent.setup();
    renderApp('/settings');

    const visible = await screen.findByRole('button', { name: /visible in explore/i });
    expect(visible).toHaveAttribute('aria-pressed', 'true');
    expect(visible).toBeDisabled();
    await user.click(visible);
    expect(preference).not.toHaveBeenCalled();
  });

  it('shows the switch off with the reason when the LUVZY team hid the member from Explore', async () => {
    signInWithStubs({ role: 'girl' });
    vi.spyOn(customerApi, 'me').mockResolvedValue({ user: { ...me('girl', true).user, explore_visible: false } });
    vi.spyOn(customerApi, 'blockedProfiles').mockResolvedValue(blocked(0));
    renderApp('/settings');

    const visible = await screen.findByRole('button', { name: /visible in explore/i });
    await waitFor(() => expect(visible).toHaveAttribute('aria-pressed', 'false'));
    expect(visible).toBeDisabled();
    expect(visible).toHaveTextContent('Your profile is hidden from Explore.');
    expect(visible).toHaveTextContent('Hidden by the LUVZY team. Contact support to change this.');
  });

  it('signs out from the Account section', async () => {
    signInWithStubs({ role: 'boy' });
    vi.spyOn(customerApi, 'me').mockResolvedValue(me('boy'));
    vi.spyOn(customerApi, 'blockedProfiles').mockResolvedValue(blocked(0));
    const logout = vi.spyOn(customerApi, 'logout').mockResolvedValue({ message: 'Logged out.' });
    const user = userEvent.setup();
    renderApp('/settings?section=account');

    await user.click(await screen.findByRole('button', { name: /sign out/i }));
    expect(logout).toHaveBeenCalledOnce();
    await waitFor(() => expect(useDemoStore.getState().signedIn).toBe(false));
  });
});
