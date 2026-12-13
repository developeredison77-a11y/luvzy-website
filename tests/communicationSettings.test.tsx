import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError, customerApi, type CommunicationSettings } from '../src/services/customerApi';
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
    expect(save).toHaveBeenCalledWith({ video_call_enabled: false, audio_call_enabled: true, chat_enabled: true }, allOn);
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

  it('sends the last loaded values as expected and moves the baseline after a save', async () => {
    setup('girl', allOn);
    const afterVideo = { ...allOn, video_call_enabled: false };
    const save = vi.spyOn(customerApi, 'setCommunication').mockResolvedValue({ communication: afterVideo, message: 'Saved' });
    const user = userEvent.setup();
    renderApp('/settings');
    const video = await screen.findByRole('button', { name: /video calls/i });
    await waitFor(() => expect(video).toBeEnabled());
    await user.click(video);
    await waitFor(() => expect(video).toHaveAttribute('aria-pressed', 'false'));
    await waitFor(() => expect(screen.getByRole('button', { name: /^chat/i })).toBeEnabled());
    save.mockResolvedValue({ communication: { ...afterVideo, chat_enabled: false }, message: 'Saved' });
    await user.click(screen.getByRole('button', { name: /^chat/i }));
    expect(save).toHaveBeenNthCalledWith(1, { ...allOn, video_call_enabled: false }, allOn);
    expect(save).toHaveBeenNthCalledWith(2, { ...afterVideo, chat_enabled: false }, afterVideo);
  });

  it('on 409 stale_settings shows the server message and applies the current values without retrying', async () => {
    setup('girl', allOn);
    const current = { video_call_enabled: true, audio_call_enabled: false, chat_enabled: true };
    const save = vi.spyOn(customerApi, 'setCommunication').mockRejectedValue(new ApiRequestError('Your settings changed elsewhere.', {}, 409, { message: 'Your settings changed elsewhere.', code: 'stale_settings', communication: current }));
    const toasts: unknown[] = [];
    const onToast = (event: Event) => toasts.push((event as CustomEvent).detail);
    window.addEventListener('luvzy:toast', onToast);
    const user = userEvent.setup();
    renderApp('/settings');
    const chat = await screen.findByRole('button', { name: /^chat/i });
    await waitFor(() => expect(chat).toBeEnabled());
    await user.click(chat);
    const audio = screen.getByRole('button', { name: /audio calls/i });
    await waitFor(() => expect(audio).toHaveAttribute('aria-pressed', 'false'));
    window.removeEventListener('luvzy:toast', onToast);
    expect(toasts).toContainEqual(expect.objectContaining({ type: 'error', message: 'Your settings changed elsewhere.' }));
    expect(chat).toHaveAttribute('aria-pressed', 'true');
    expect(save).toHaveBeenCalledTimes(1);
    save.mockResolvedValue({ communication: { ...current, video_call_enabled: false }, message: 'Saved' });
    await waitFor(() => expect(chat).toBeEnabled());
    await user.click(screen.getByRole('button', { name: /video calls/i }));
    expect(save).toHaveBeenLastCalledWith({ ...current, video_call_enabled: false }, current);
  });

  it('shows exactly one toast for a real 409 body that carries a middleware toast', async () => {
    signInWithStubs({ role: 'girl' });
    vi.spyOn(customerApi, 'me').mockResolvedValue(me('girl', allOn));
    vi.spyOn(customerApi, 'blockedProfiles').mockResolvedValue(blocked);
    const message = 'Your settings were changed elsewhere. We loaded the latest settings.';
    const current = { video_call_enabled: true, audio_call_enabled: false, chat_enabled: true };
    const toast = { type: 'error', title: 'Settings changed', message };
    vi.stubGlobal('fetch', vi.fn((url: RequestInfo | URL) => Promise.resolve(String(url).endsWith('/home/communication')
      ? new Response(JSON.stringify({ message, code: 'stale_settings', communication: current, changed: false, toast }), { status: 409, headers: { 'Content-Type': 'application/json' } })
      : new Response('{}', { status: 200 }))));
    const toasts: unknown[] = [];
    const onToast = (event: Event) => toasts.push((event as CustomEvent).detail);
    window.addEventListener('luvzy:toast', onToast);
    const user = userEvent.setup();
    renderApp('/settings');
    const chat = await screen.findByRole('button', { name: /^chat/i });
    await waitFor(() => expect(chat).toBeEnabled());
    await user.click(chat);
    await waitFor(() => expect(screen.getByRole('button', { name: /audio calls/i })).toHaveAttribute('aria-pressed', 'false'));
    window.removeEventListener('luvzy:toast', onToast);
    vi.unstubAllGlobals();
    expect(toasts).toEqual([toast]);
  });

  it('keeps other save errors silent apart from restoring the switch', async () => {
    setup('girl', allOn);
    vi.spyOn(customerApi, 'setCommunication').mockRejectedValue(new ApiRequestError('Nope', {}, 500, { message: 'Nope' }));
    const toasts: unknown[] = [];
    const onToast = (event: Event) => toasts.push((event as CustomEvent).detail);
    window.addEventListener('luvzy:toast', onToast);
    const user = userEvent.setup();
    renderApp('/settings');
    const chat = await screen.findByRole('button', { name: /^chat/i });
    await waitFor(() => expect(chat).toBeEnabled());
    await user.click(chat);
    await waitFor(() => expect(chat).toBeEnabled());
    window.removeEventListener('luvzy:toast', onToast);
    expect(chat).toHaveAttribute('aria-pressed', 'true');
    expect(toasts).toHaveLength(0);
  });

  it('hides Calls and chat from boys', async () => {
    setup('boy', null);
    renderApp('/settings');
    expect(await screen.findByRole('region', { name: 'Privacy and Explore' })).toBeInTheDocument();
    expect(screen.queryByText('Calls and chat')).not.toBeInTheDocument();
  });
});
