import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { customerApi, type CommunicationSettings } from '../src/services/customerApi';
import { renderApp, resetAppState, signInWithStubs } from './helpers';

const allOn: CommunicationSettings = { video_call_enabled: true, audio_call_enabled: true, chat_enabled: true };
const me = (role: 'boy' | 'girl', communication?: CommunicationSettings | null) => ({ user: { id: 7, name: 'Settings Member', email: null, profile_type: role, date_of_birth: '2000-01-01', city: 'Kochi', notifications_enabled: true, ...(communication === undefined ? {} : { communication }) } });
const blocked = { data: [], meta: { current_page: 1, last_page: 1, per_page: 1, total: 0 } };
const KEEP_NOTE = 'Keep at least one way to reach you turned on.';

function setup(role: 'boy' | 'girl', communication?: CommunicationSettings | null) {
  signInWithStubs({ role });
  vi.spyOn(customerApi, 'me').mockResolvedValue(me(role, communication));
  vi.spyOn(customerApi, 'blockedProfiles').mockResolvedValue(blocked);
}

describe('Girl communication settings', () => {
  beforeEach(() => { resetAppState(); });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('shows video, audio and chat switches on for a girl', async () => {
    setup('girl', allOn);
    renderApp('/settings');
    for (const name of [/video calls/i, /audio calls/i, /^chat/i]) {
      const toggle = await screen.findByRole('button', { name });
      await waitFor(() => expect(toggle).toBeEnabled());
      expect(toggle).toHaveAttribute('aria-pressed', 'true');
    }
    expect(screen.getByRole('region', { name: 'Calls and chat' })).toBeInTheDocument();
  });

  it('treats a missing communication field as all on', async () => {
    setup('girl');
    renderApp('/settings');
    const toggle = await screen.findByRole('button', { name: /audio calls/i });
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Boys can message you.')).toBeInTheDocument();
  });

  it('saves all three values when video calls is turned off', async () => {
    setup('girl', allOn);
    const save = vi.spyOn(customerApi, 'setCommunication').mockResolvedValue({ communication: { ...allOn, video_call_enabled: false }, message: 'Saved' });
    const user = userEvent.setup();
    renderApp('/settings');
    const toggle = await screen.findByRole('button', { name: /video calls/i });
    await waitFor(() => expect(toggle).toBeEnabled());
    await user.click(toggle);
    expect(save).toHaveBeenCalledWith({ video_call_enabled: false, audio_call_enabled: true, chat_enabled: true });
    await waitFor(() => expect(toggle).toHaveAttribute('aria-pressed', 'false'));
    expect(screen.getByText('Off: boys cannot video call you.')).toBeInTheDocument();
  });

  it('disables the last switch that is still on', async () => {
    setup('girl', { video_call_enabled: false, audio_call_enabled: false, chat_enabled: true });
    renderApp('/settings');
    await waitFor(() => expect(screen.getByRole('button', { name: /^chat/i })).toBeDisabled());
    expect(screen.getByText(KEEP_NOTE)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /video calls/i })).toBeEnabled();
  });

  it('puts the switch back when saving fails', async () => {
    setup('girl', allOn);
    const save = vi.spyOn(customerApi, 'setCommunication').mockRejectedValue(new Error('Network down'));
    const user = userEvent.setup();
    renderApp('/settings');
    const toggle = await screen.findByRole('button', { name: /^chat/i });
    await waitFor(() => expect(toggle).toBeEnabled());
    await user.click(toggle);
    expect(save).toHaveBeenCalled();
    await waitFor(() => expect(toggle).toHaveAttribute('aria-pressed', 'true'));
    await waitFor(() => expect(toggle).toBeEnabled());
  });

  it('hides Calls and chat from boys', async () => {
    setup('boy', null);
    renderApp('/settings');
    expect(await screen.findByRole('region', { name: 'Privacy and Explore' })).toBeInTheDocument();
    expect(screen.queryByText('Calls and chat')).not.toBeInTheDocument();
  });
});
