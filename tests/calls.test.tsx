import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError, customerApi, type CallConfig } from '../src/services/customerApi';
import { useCallSessionStore } from '../src/services/callSession';
import { callPayload, chatConversation, renderApp, resetAppState, rtcPayload, signInWithStubs } from './helpers';

type Listener = (...args: unknown[]) => unknown;

const agora = vi.hoisted(() => {
  const listeners = new Map<string, Listener>();
  const makeTrack = () => ({ setMuted: vi.fn(), setEnabled: vi.fn(), setDevice: vi.fn(), play: vi.fn(), stop: vi.fn(), close: vi.fn(), getTrackLabel: vi.fn() });
  return {
    listeners,
    client: { on: vi.fn(), join: vi.fn(), publish: vi.fn(), subscribe: vi.fn(), leave: vi.fn(), renewToken: vi.fn(), removeAllListeners: vi.fn() },
    mic: makeTrack(),
    cam: makeTrack(),
    cameras: [] as { deviceId: string; label: string }[],
    createClient: vi.fn(),
    createMicrophoneAudioTrack: vi.fn(),
    createCameraVideoTrack: vi.fn(),
    getCameras: vi.fn(),
  };
});

vi.mock('agora-rtc-sdk-ng', () => ({
  default: {
    createClient: agora.createClient,
    createMicrophoneAudioTrack: agora.createMicrophoneAudioTrack,
    createCameraVideoTrack: agora.createCameraVideoTrack,
    getCameras: agora.getCameras,
  },
}));

function primeAgora() {
  agora.listeners.clear();
  agora.cameras = [];
  agora.client.on.mockImplementation((event: string, handler: Listener) => { agora.listeners.set(event, handler); });
  agora.client.join.mockResolvedValue(7);
  agora.client.publish.mockResolvedValue(undefined);
  agora.client.subscribe.mockResolvedValue(undefined);
  agora.client.leave.mockResolvedValue(undefined);
  agora.client.renewToken.mockResolvedValue(undefined);
  agora.client.removeAllListeners.mockImplementation(() => { agora.listeners.clear(); });
  for (const track of [agora.mic, agora.cam]) {
    track.setMuted.mockResolvedValue(undefined);
    track.setEnabled.mockResolvedValue(undefined);
    track.setDevice.mockResolvedValue(undefined);
    track.getTrackLabel.mockReturnValue('camera-a');
  }
  agora.createClient.mockReturnValue(agora.client);
  agora.createMicrophoneAudioTrack.mockResolvedValue(agora.mic);
  agora.createCameraVideoTrack.mockResolvedValue(agora.cam);
  agora.getCameras.mockImplementation(async () => agora.cameras);
}

const enabledConfig: CallConfig = { enabled: true, app_id: 'agora-app', ring_timeout_seconds: 45, heartbeat_interval_seconds: 15 };

function stubChat(config: CallConfig | null = enabledConfig, messaging: Parameters<typeof chatConversation>[0] = {}) {
  const conversation = chatConversation(messaging);
  vi.spyOn(customerApi, 'chatConversations').mockResolvedValue({ data: [conversation], current_page: 1, last_page: 1, total: 1 });
  vi.spyOn(customerApi, 'openChatConversation').mockResolvedValue({ data: conversation });
  vi.spyOn(customerApi, 'chatConversation').mockResolvedValue({ data: conversation });
  vi.spyOn(customerApi, 'chatMessages').mockResolvedValue({ data: [], has_more: false, next_before_id: null, next_after_id: null });
  vi.spyOn(customerApi, 'markChatRead').mockResolvedValue({ read_count: 0 });
  if (config) vi.spyOn(customerApi, 'callConfig').mockResolvedValue({ data: config });
}

const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

async function openConfirm(user: ReturnType<typeof userEvent.setup>, mode: 'video' | 'audio' = 'video') {
  await user.click(await screen.findByRole('button', { name: new RegExp(`view ${mode} call details`, 'i') }));
  return screen.findByRole('dialog', { name: /start (video|audio) call/i });
}

describe('call lifecycle with the Agora Web SDK', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    resetAppState();
    primeAgora();
    signInWithStubs({ balance: 500 });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

  async function startOutgoing(user: ReturnType<typeof userEvent.setup>) {
    stubChat();
    vi.spyOn(customerApi, 'startCall').mockResolvedValue({ data: { call: callPayload(), rtc: rtcPayload } });
    renderApp('/chats/3');
    const confirm = await openConfirm(user);
    await waitFor(() => expect(within(confirm).getByRole('button', { name: /start video call/i })).toBeEnabled());
    await user.click(within(confirm).getByRole('button', { name: /start video call/i }));
    return screen.findByRole('dialog', { name: /video call/i });
  }

  it('shows the server rate and balance, rings, connects, bills by heartbeat and ends through the API', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    stubChat();
    const startCall = vi.spyOn(customerApi, 'startCall').mockResolvedValue({ data: { call: callPayload(), rtc: rtcPayload } });
    renderApp('/chats/3');
    const confirm = await openConfirm(user);
    expect(within(confirm).getByText('Your balance')).toBeInTheDocument();
    expect(within(confirm).getAllByText('500').length).toBeGreaterThan(0);
    expect(within(confirm).getAllByText('24').length).toBeGreaterThan(0);
    await waitFor(() => expect(within(confirm).getByRole('button', { name: /start video call/i })).toBeEnabled());
    await user.click(within(confirm).getByRole('button', { name: /start video call/i }));

    const dialog = await screen.findByRole('dialog', { name: /video call/i });
    expect(startCall).toHaveBeenCalledWith({ type: 'video', callee_id: 3 }, expect.stringMatching(/^[0-9a-f-]{36}$/));
    expect(within(dialog).getAllByText(/ringing…/i).length).toBeGreaterThan(0);
    expect(within(dialog).getByText('24 coins per minute · 476 coins remain.')).toBeInTheDocument();
    expect(screen.queryByText(/simulate|local preview|fictional/i)).not.toBeInTheDocument();
    await waitFor(() => expect(agora.client.join).toHaveBeenCalledWith('agora-app', 'lvz_5_abc', 'token-1', 7));
    expect(agora.createClient).toHaveBeenCalledWith({ mode: 'rtc', codec: 'vp8' });
    await waitFor(() => expect(agora.client.publish).toHaveBeenCalledWith([agora.mic, agora.cam]));

    // The ring poll sees the callee accept.
    const poll = vi.spyOn(customerApi, 'call').mockResolvedValue({ data: { call: callPayload({ status: 'ongoing', duration_seconds: 0, answered_at: '2026-11-19T10:00:05+00:00' }) } });
    await advance(2100);
    expect(poll).toHaveBeenCalledWith(5);
    expect(await within(dialog).findByText('Connected with Chat Partner.')).toBeInTheDocument();
    expect(within(dialog).getByText(/Video call · 0:0\d/)).toBeInTheDocument();

    // The server heartbeat reports a low balance, which uses the existing warning style.
    const heartbeat = vi.spyOn(customerApi, 'heartbeatCall').mockResolvedValue({ data: { call: callPayload({
      status: 'ongoing', billed_minutes: 2, coins_charged: 48, duration_seconds: 62,
      billing: { balance: 20, funded_until: '2026-11-19T10:02:00+00:00', seconds_remaining: 40, low_balance: true },
    }) } });
    await advance(15_100);
    expect(heartbeat).toHaveBeenCalledWith(5);
    const warning = await within(dialog).findByRole('alert');
    expect(warning).toHaveTextContent('Low balance');
    expect(warning).toHaveTextContent(/about (40|39) more seconds/);
    expect(warning).toHaveClass('nc-call-balance-note', 'is-low');
    expect(document.querySelector('.nc-header-wallet')).toHaveTextContent('20');

    await user.click(within(dialog).getByRole('button', { name: 'Mute' }));
    expect(agora.mic.setMuted).toHaveBeenCalledWith(true);
    expect(within(dialog).getByRole('button', { name: 'Unmute' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(dialog).getByRole('button', { name: 'Camera off' }));
    expect(agora.cam.setEnabled).toHaveBeenCalledWith(false);

    const end = vi.spyOn(customerApi, 'endCall').mockResolvedValue({ data: { call: callPayload({ status: 'ended', end_reason: 'hangup', duration_seconds: 70, coins_charged: 48 }) } });
    await user.click(within(dialog).getByRole('button', { name: 'End call' }));
    expect(end).toHaveBeenCalledWith(5, 'hangup', true);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /video call/i })).not.toBeInTheDocument());
    expect(agora.client.leave).toHaveBeenCalled();
    expect(agora.mic.close).toHaveBeenCalled();
    expect(agora.cam.close).toHaveBeenCalled();
    expect(await screen.findByText('Call ended')).toBeInTheDocument();
    expect(useCallSessionStore.getState().phase).toBe('idle');
  });

  it('cancels a ringing outgoing call and releases the media', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const dialog = await startOutgoing(user);
    await waitFor(() => expect(agora.client.publish).toHaveBeenCalled());
    const cancel = vi.spyOn(customerApi, 'cancelCall').mockResolvedValue({ data: { call: callPayload({ status: 'cancelled', end_reason: 'cancelled' }) } });
    const end = vi.spyOn(customerApi, 'endCall');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel call' }));
    expect(cancel).toHaveBeenCalledWith(5, true);
    expect(end).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /video call/i })).not.toBeInTheDocument());
    expect(agora.client.leave).toHaveBeenCalled();
  });

  it.each([
    ['rejected', 'rejected', /declined your call/i],
    ['missed', 'timeout', /did not answer/i],
  ] as const)('ends with a toast when the ring poll reports %s', async (status, endReason, message) => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await startOutgoing(user);
    vi.spyOn(customerApi, 'call').mockResolvedValue({ data: { call: callPayload({ status, end_reason: endReason }) } });
    await advance(2100);
    expect(await screen.findByText(message)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /video call/i })).not.toBeInTheDocument());
    expect(agora.client.leave).toHaveBeenCalled();
  });

  it('ends the call and explains it when the server ends it for insufficient balance', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await startOutgoing(user);
    vi.spyOn(customerApi, 'call').mockResolvedValue({ data: { call: callPayload({ status: 'ongoing' }) } });
    await advance(2100);
    vi.spyOn(customerApi, 'heartbeatCall').mockResolvedValue({ data: { call: callPayload({ status: 'ended', end_reason: 'insufficient_balance', duration_seconds: 61, billing: { balance: 0, funded_until: null, seconds_remaining: 0, low_balance: true } }) } });
    await advance(15_100);
    expect(await screen.findByText('Your coins ran out, so the call ended.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /video call/i })).not.toBeInTheDocument();
    expect(agora.client.leave).toHaveBeenCalled();
    await waitFor(() => expect(document.querySelector('.nc-header-wallet')).toHaveTextContent('0'));
  });

  it('shows Reconnecting…, renews an expiring token and ends when the remote user leaves', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const dialog = await startOutgoing(user);
    vi.spyOn(customerApi, 'call').mockResolvedValue({ data: { call: callPayload({ status: 'ongoing' }) } });
    await advance(2100);
    await within(dialog).findByText('Connected with Chat Partner.');

    await act(async () => { agora.listeners.get('connection-state-change')?.('RECONNECTING', 'CONNECTED', 'NETWORK_ERROR'); });
    expect((await within(dialog).findAllByText('Reconnecting…')).length).toBeGreaterThan(0);
    await act(async () => { agora.listeners.get('connection-state-change')?.('CONNECTED', 'RECONNECTING'); });
    expect(await within(dialog).findByText('Connected with Chat Partner.')).toBeInTheDocument();

    const renew = vi.spyOn(customerApi, 'renewCallToken').mockResolvedValue({ data: { rtc: { ...rtcPayload, token: 'token-2' } } });
    await act(async () => { await agora.listeners.get('token-privilege-will-expire')?.(); });
    expect(renew).toHaveBeenCalledWith(5);
    await waitFor(() => expect(agora.client.renewToken).toHaveBeenCalledWith('token-2'));

    const remoteVideo = { play: vi.fn() };
    await act(async () => { await agora.listeners.get('user-published')?.({ videoTrack: remoteVideo, audioTrack: undefined }, 'video'); });
    expect(agora.client.subscribe).toHaveBeenCalled();
    expect(remoteVideo.play).toHaveBeenCalledWith(expect.any(HTMLElement), { fit: 'cover' });

    const end = vi.spyOn(customerApi, 'endCall').mockResolvedValue({ data: { call: callPayload({ status: 'ended', end_reason: 'hangup' }) } });
    await act(async () => { agora.listeners.get('user-left')?.({ uid: 3 }, 'Quit'); });
    await waitFor(() => expect(end).toHaveBeenCalledWith(5, 'hangup', true));
    expect(await screen.findByText('The other person left the call.')).toBeInTheDocument();
  });

  it('flips to the next camera when several exist', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    agora.cameras = [{ deviceId: 'cam-a', label: 'camera-a' }, { deviceId: 'cam-b', label: 'camera-b' }];
    const dialog = await startOutgoing(user);
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Flip camera' })).toBeEnabled());
    await user.click(within(dialog).getByRole('button', { name: 'Flip camera' }));
    await waitFor(() => expect(agora.cam.setDevice).toHaveBeenCalledWith('cam-b'));
  });

  it('is a full-screen dialog with no close button, and neither clicks nor Escape can end the call', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const dialog = await startOutgoing(user);
    const cancel = vi.spyOn(customerApi, 'cancelCall');
    const end = vi.spyOn(customerApi, 'endCall');

    expect(dialog).toHaveAttribute('data-call-phase', 'ringing');
    expect(dialog).toHaveAttribute('data-call-type', 'video');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(document.getElementById('callDialogTitle')).toHaveTextContent(/video call/i);
    expect(within(dialog).queryByRole('button', { name: /close call dialog/i })).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('hidden');
    // The first control focused on open must never be the one that hangs up.
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    expect(document.activeElement).not.toHaveAccessibleName(/(end|cancel) call/i);

    await user.click(dialog);
    await user.click(dialog.parentElement as HTMLElement);
    await user.keyboard('{Escape}');
    await advance(50);
    expect(cancel).not.toHaveBeenCalled();
    expect(end).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: /video call/i })).toBeInTheDocument();
    expect(useCallSessionStore.getState().phase).toBe('ringing');

    vi.spyOn(customerApi, 'cancelCall').mockResolvedValue({ data: { call: callPayload({ status: 'cancelled', end_reason: 'cancelled' }) } });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel call' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /video call/i })).not.toBeInTheDocument());
    expect(document.body.style.overflow).not.toBe('hidden');
  });

  it('shows no remote video container while ringing, and fills the screen with the remote video once connected', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const dialog = await startOutgoing(user);
    await waitFor(() => expect(agora.client.publish).toHaveBeenCalled());
    expect(dialog.querySelector('.nc-callscreen-remote')).toBeNull();
    expect(dialog.querySelector('.nc-callscreen-avatar')).not.toBeNull();
    expect(within(dialog).getByText('Calling Chat Partner…')).toBeInTheDocument();
    expect(within(dialog).getByText('Waiting for Chat Partner to answer.')).toBeInTheDocument();
    await waitFor(() => expect(dialog.querySelector('.nc-callscreen-pip')).not.toBeNull());

    vi.spyOn(customerApi, 'call').mockResolvedValue({ data: { call: callPayload({ status: 'ongoing' }) } });
    await advance(2100);
    await within(dialog).findByText('Connected with Chat Partner.');
    expect(dialog).toHaveAttribute('data-call-phase', 'ongoing');
    const remote = dialog.querySelector<HTMLElement>('.nc-callscreen-remote');
    expect(remote).not.toBeNull();
    expect(remote).toHaveStyle({ display: 'none' });

    const remoteVideo = { play: vi.fn() };
    await act(async () => { await agora.listeners.get('user-published')?.({ videoTrack: remoteVideo, audioTrack: undefined }, 'video'); });
    expect(remote).toHaveStyle({ display: 'block' });
    expect(remoteVideo.play).toHaveBeenCalledWith(remote, { fit: 'cover' });
    // Subscribed, but no frame decoded yet: the avatar stays up and the video layer is transparent (no black screen).
    expect(remote).toHaveStyle({ opacity: '0' });
    expect(dialog.querySelector('.nc-callscreen-avatar')).not.toBeNull();
    expect(dialog).not.toHaveClass('has-remote');

    // The first frame arrives (Agora's player puts a <video> in the container).
    const video = document.createElement('video');
    Object.defineProperty(video, 'readyState', { value: 2 });
    remote!.appendChild(video);
    act(() => { video.dispatchEvent(new Event('loadeddata')); });
    expect(remote).toHaveStyle({ opacity: '1' });
    expect(dialog).toHaveClass('has-remote');
    expect(dialog.querySelector('.nc-callscreen-avatar')).toBeNull();

    await act(async () => { agora.listeners.get('user-unpublished')?.({ uid: 3 }, 'video'); });
    expect(remote).toHaveStyle({ display: 'none' });
    expect(dialog.querySelector('.nc-callscreen-avatar')).not.toBeNull();
  });

  it('mirrors the self view when flipped and shows a placeholder when the camera is off', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const dialog = await startOutgoing(user);
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Flip camera' })).toBeEnabled());
    const preview = dialog.querySelector<HTMLElement>('.nc-callscreen-pip-video') as HTMLElement;
    expect(preview).not.toHaveStyle({ transform: 'scaleX(-1)' });
    await user.click(within(dialog).getByRole('button', { name: 'Flip camera' }));
    expect(dialog.querySelector('.nc-callscreen-pip-video')).toBe(preview);
    expect(preview).toHaveStyle({ transform: 'scaleX(-1)' });
    expect(dialog.querySelector('.nc-callscreen-pip-off')).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Camera off' }));
    expect(dialog.querySelector('.nc-callscreen-pip-off')).not.toBeNull();
    expect(dialog.querySelector('.nc-callscreen-pip-video')).toBe(preview);
  });

  it('toggles the remote audio from the speaker button, including for audio that is subscribed later', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const dialog = await startOutgoing(user);
    await waitFor(() => expect(agora.client.publish).toHaveBeenCalled());
    const first = { play: vi.fn(), setVolume: vi.fn() };
    await act(async () => { await agora.listeners.get('user-published')?.({ videoTrack: undefined, audioTrack: first }, 'audio'); });
    expect(first.play).toHaveBeenCalled();

    const speaker = within(dialog).getByRole('button', { name: 'Speaker off' });
    expect(speaker).toBeEnabled();
    expect(speaker).toHaveAttribute('aria-pressed', 'false');
    await user.click(speaker);
    expect(first.setVolume).toHaveBeenLastCalledWith(0);
    expect(useCallSessionStore.getState().speakerOff).toBe(true);
    expect(within(dialog).getByRole('button', { name: 'Speaker on' })).toHaveAttribute('aria-pressed', 'true');

    // A track subscribed while the speaker is off starts silent.
    const second = { play: vi.fn(), setVolume: vi.fn() };
    await act(async () => { await agora.listeners.get('user-published')?.({ videoTrack: undefined, audioTrack: second }, 'audio'); });
    expect(second.setVolume).toHaveBeenLastCalledWith(0);
    expect(second.setVolume.mock.invocationCallOrder[0]).toBeLessThan(second.play.mock.invocationCallOrder[0]);

    await user.click(within(dialog).getByRole('button', { name: 'Speaker on' }));
    expect(second.setVolume).toHaveBeenLastCalledWith(100);
    expect(useCallSessionStore.getState().speakerOff).toBe(false);
    expect(within(dialog).getByRole('button', { name: 'Speaker off' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('offers browser full screen only when the browser allows it, only on click, and leaves it when the call ends', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const requestFullscreen = vi.fn().mockResolvedValue(undefined);
    const exitFullscreen = vi.fn().mockResolvedValue(undefined);
    let fullscreenElement: Element | null = null;
    Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true });
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => fullscreenElement });
    Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exitFullscreen });
    Object.defineProperty(document.documentElement, 'requestFullscreen', { configurable: true, value: requestFullscreen });
    try {
      const dialog = await startOutgoing(user);
      expect(requestFullscreen).not.toHaveBeenCalled();
      // It is the first control on open, so focus never lands on the hang-up button.
      const toggle = within(dialog).getByRole('button', { name: 'Enter full screen' });
      expect(document.activeElement).toBe(toggle);
      await user.click(toggle);
      expect(requestFullscreen).toHaveBeenCalledTimes(1);

      fullscreenElement = document.documentElement;
      await act(async () => { document.dispatchEvent(new Event('fullscreenchange')); });
      expect(within(dialog).getByRole('button', { name: 'Exit full screen' })).toBeInTheDocument();

      vi.spyOn(customerApi, 'cancelCall').mockResolvedValue({ data: { call: callPayload({ status: 'cancelled', end_reason: 'cancelled' }) } });
      await user.click(within(dialog).getByRole('button', { name: 'Cancel call' }));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: /video call/i })).not.toBeInTheDocument());
      expect(exitFullscreen).toHaveBeenCalled();
    } finally {
      Reflect.deleteProperty(document, 'fullscreenEnabled');
      Reflect.deleteProperty(document, 'fullscreenElement');
      Reflect.deleteProperty(document, 'exitFullscreen');
      Reflect.deleteProperty(document.documentElement, 'requestFullscreen');
    }
  });

  it('hides the full screen button when the browser does not support it', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const dialog = await startOutgoing(user);
    expect(within(dialog).queryByRole('button', { name: /full screen/i })).not.toBeInTheDocument();
  });

  it('keeps the existing mirror-only flip when there is a single camera', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    agora.cameras = [{ deviceId: 'cam-a', label: 'camera-a' }];
    const dialog = await startOutgoing(user);
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Flip camera' })).toBeEnabled());
    await user.click(within(dialog).getByRole('button', { name: 'Flip camera' }));
    expect(within(dialog).getByRole('button', { name: 'Flip camera' })).toHaveAttribute('aria-pressed', 'true');
    expect(agora.cam.setDevice).not.toHaveBeenCalled();
  });

  it('joins audio calls with a microphone only', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    stubChat();
    vi.spyOn(customerApi, 'startCall').mockResolvedValue({ data: { call: callPayload({ type: 'audio' }), rtc: rtcPayload } });
    renderApp('/chats/3');
    const confirm = await openConfirm(user, 'audio');
    await waitFor(() => expect(within(confirm).getByRole('button', { name: /start audio call/i })).toBeEnabled());
    await user.click(within(confirm).getByRole('button', { name: /start audio call/i }));
    await screen.findByRole('dialog', { name: /audio call/i });
    await waitFor(() => expect(agora.client.publish).toHaveBeenCalledWith([agora.mic]));
    expect(agora.createCameraVideoTrack).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Camera off' })).not.toBeInTheDocument();
  });

  it('explains a 422 insufficient-coins response from the server and keeps the dialog open', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    stubChat();
    vi.spyOn(customerApi, 'startCall').mockRejectedValue(new ApiRequestError('Not enough coins to start this call.', { coins: ['Not enough coins'] }, 422, { required_coins: 24, balance: 10 }));
    renderApp('/chats/3');
    const confirm = await openConfirm(user);
    await waitFor(() => expect(within(confirm).getByRole('button', { name: /start video call/i })).toBeEnabled());
    await user.click(within(confirm).getByRole('button', { name: /start video call/i }));
    expect(await within(confirm).findByText('You need 24 coins to start this call; your balance is 10.')).toBeInTheDocument();
    expect(useCallSessionStore.getState().phase).toBe('idle');
    expect(document.querySelector('.nc-header-wallet')).toHaveTextContent('10');
  });

  it('keeps the existing unavailable state in the chat call dialog when calling is disabled', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    stubChat({ ...enabledConfig, enabled: false });
    const startCall = vi.spyOn(customerApi, 'startCall');
    renderApp('/chats/3');
    const confirm = await openConfirm(user);
    expect(await within(confirm).findByText(/live calling is not available yet/i)).toBeInTheDocument();
    expect(within(confirm).getByRole('button', { name: /unavailable/i })).toBeDisabled();
    expect(startCall).not.toHaveBeenCalled();
  });

  function stubRandomHome(profiles = [{ profile_key: 'g1', name: 'Random Host', age: 24, photo: '/images/offline_1.webp', coins_per_minute_video: 20, coins_per_minute_audio: 10, is_paid_host: true }]) {
    vi.spyOn(customerApi, 'callConfig').mockResolvedValue({ data: enabledConfig });
    vi.spyOn(customerApi, 'activeProfiles').mockResolvedValue({ data: [], online_count: 0 });
    vi.spyOn(customerApi, 'likesReceived').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } });
    vi.spyOn(customerApi, 'spotlightCurrent').mockResolvedValue({ data: null });
    vi.spyOn(customerApi, 'spotlightBookings').mockResolvedValue({ data: [] });
    vi.spyOn(customerApi, 'spotlightSettings').mockRejectedValue(new Error('off'));
    vi.spyOn(customerApi, 'homeStorySettings').mockResolvedValue({ enabled: false, comments_enabled: false, reactions_enabled: false });
    vi.spyOn(customerApi, 'myHomeStories').mockResolvedValue({ data: [] });
    vi.spyOn(customerApi, 'walletPackages').mockResolvedValue({ data: [] });
    vi.spyOn(customerApi, 'walletTransactions').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } });
    return vi.spyOn(customerApi, 'randomCallProfiles').mockResolvedValue({ data: profiles, mode: 'video', minimum_coins_per_minute: 20 });
  }

  /** Opens the random-call flow, picks video, shuffles and waits for the original "It's a match!" step. */
  async function reachMatch(user: ReturnType<typeof userEvent.setup>) {
    renderApp('/home');
    await user.click((await screen.findAllByRole('button', { name: /start random call/i }))[0]);
    const flow = await screen.findByRole('dialog', { name: /how would you like to connect/i });
    await user.click(within(flow).getByRole('button', { name: /video call/i }));
    await user.click(within(flow).getByRole('button', { name: /shuffle profiles/i }));
    expect(await screen.findByText('Shuffling profiles')).toBeInTheDocument();
    // The reel starts once its photos have been fetched (here the fetch fails at once and initials are shown).
    expect(await screen.findByText('Profiles are rotating')).toBeInTheDocument();
    await advance(2100);
    expect(await screen.findByText('Your profile is picked!')).toBeInTheDocument();
    await advance(800);
    return screen.findByRole('dialog', { name: /it’s a match!/i });
  }

  it('shows the original match step for the shuffled host without placing a call yet', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    stubRandomHome();
    const startCall = vi.spyOn(customerApi, 'startCall');
    const match = await reachMatch(user);

    expect(match.querySelector('.nc-random-match-stage')).not.toBeNull();
    expect(within(match).getByRole('heading', { name: 'Random Host, 24' })).toBeInTheDocument();
    expect(within(match).getByText('Wallet balance: 500 coins')).toBeInTheDocument();
    expect(match.querySelector('.nc-random-recharge-warning')).toBeNull();
    expect(within(match).getByRole('button', { name: /shuffle again/i })).toBeEnabled();
    expect(within(match).getByRole('button', { name: /start video call/i })).toBeEnabled();
    expect(startCall).not.toHaveBeenCalled();
  });

  it('warns about a low balance on the match step the way the original design did', async () => {
    signInWithStubs({ balance: 30 });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    stubRandomHome();
    const match = await reachMatch(user);
    expect(match.querySelector('.nc-random-recharge-warning')).not.toBeNull();
    expect(within(match).getByText('Your wallet has 30 coins. Add 30 to reach the 60-coin cost.')).toBeInTheDocument();
  });

  it('starts a random call to exactly the matched host and shows the active call view', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    stubRandomHome();
    const startCall = vi.spyOn(customerApi, 'startCall').mockResolvedValue({ data: { call: callPayload({ id: 9, mode: 'random', peer: { id: 41, name: 'Matched Host', age: 27, photo: null, role: 'girl' }, rate_coins_per_minute: 20 }), rtc: rtcPayload } });
    const match = await reachMatch(user);

    await user.click(within(match).getByRole('button', { name: /start video call/i }));
    expect(startCall).toHaveBeenCalledWith({ type: 'video', random: true, profile_key: 'g1' }, expect.any(String));
    const dialog = await screen.findByRole('dialog', { name: /video call/i });
    expect(within(dialog).getByText('Waiting for Matched Host to answer.')).toBeInTheDocument();
    await waitFor(() => expect(agora.client.join).toHaveBeenCalled());
  });

  it('shuffles again to another host from the same list without a new request', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const profiles = stubRandomHome([
      { profile_key: 'g1', name: 'Random Host', age: 24, photo: '/images/offline_1.webp', coins_per_minute_video: 20, coins_per_minute_audio: 10, is_paid_host: true },
      { profile_key: 'g2', name: 'Second Host', age: 26, photo: '/images/offline_2.webp', coins_per_minute_video: 20, coins_per_minute_audio: 10, is_paid_host: true },
    ]);
    const first = await reachMatch(user);
    const firstName = within(first).getByRole('heading', { level: 3 }).textContent;
    await user.click(within(first).getByRole('button', { name: /shuffle again/i }));
    expect(await screen.findByText('Profiles are rotating')).toBeInTheDocument();
    await advance(2100);
    expect(await screen.findByText('Your profile is picked!')).toBeInTheDocument();
    await advance(800);
    const second = await screen.findByRole('dialog', { name: /it’s a match!/i });
    expect(within(second).getByRole('heading', { level: 3 }).textContent).not.toBe(firstName);
    expect(profiles).toHaveBeenCalledTimes(1);
  });

  it('downloads the reel photos once before shuffling and shows them from memory', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    stubRandomHome([
      { profile_key: 'g1', name: 'Random Host', age: 24, photo: 'http://api.test/photo/g1', coins_per_minute_video: 20, coins_per_minute_audio: 10, is_paid_host: true },
      { profile_key: 'g2', name: 'Second Host', age: 26, photo: 'http://api.test/photo/g2', coins_per_minute_video: 20, coins_per_minute_audio: 10, is_paid_host: true },
    ]);
    const photoFetch = vi.fn((url: string | URL | Request) => String(url).startsWith('http://api.test/photo/')
      ? Promise.resolve(new Response('img', { status: 200, headers: { 'Content-Type': 'image/webp' } }))
      : Promise.reject(new TypeError('Network access is disabled in tests.')));
    vi.stubGlobal('fetch', photoFetch);
    const createObjectURL = vi.fn((blob: Blob) => `blob:reel-${blob.size}-${createObjectURL.mock.calls.length}`);
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const match = await reachMatch(user);

    const photoCalls = photoFetch.mock.calls.filter(([url]) => String(url).startsWith('http://api.test/photo/')) as unknown as [string, RequestInit][];
    expect(photoCalls.map(([url]) => url).sort()).toEqual(['http://api.test/photo/g1', 'http://api.test/photo/g2']);
    expect(photoCalls.every(([, init]) => init?.credentials === 'include')).toBe(true);
    expect(match.querySelector('.nc-random-match-card img')?.getAttribute('src')).toMatch(/^blob:reel-/);
    await user.click(within(match).getByRole('button', { name: /close random call/i }));
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledTimes(2));
  });

  it('stops the reel on the picked host when there are more profiles than reel cards', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    stubRandomHome(Array.from({ length: 9 }, (_, index) => ({ profile_key: `g${index + 1}`, name: `Host ${index + 1}`, age: 24, photo: `/images/offline_${index + 1}.webp`, coins_per_minute_video: 20, coins_per_minute_audio: 10, is_paid_host: true })));
    renderApp('/home');
    await user.click((await screen.findAllByRole('button', { name: /start random call/i }))[0]);
    const flow = await screen.findByRole('dialog', { name: /how would you like to connect/i });
    await user.click(within(flow).getByRole('button', { name: /video call/i }));
    await user.click(within(flow).getByRole('button', { name: /shuffle profiles/i }));
    expect(await screen.findByText('Profiles are rotating')).toBeInTheDocument();
    await advance(2100);
    expect(await screen.findByText('Your profile is picked!')).toBeInTheDocument();
    const picked = document.querySelector('.nc-random-shuffle-card.center .nc-random-shuffle-name')?.textContent;
    expect(screen.getByText(`${picked} is ready`)).toBeInTheDocument();
    await advance(800);
    const match = await screen.findByRole('dialog', { name: /it’s a match!/i });
    expect(within(match).getByRole('heading', { level: 3 }).textContent).toBe(`${picked}, 24`);
  });

  it('turns a 409 for a host who just went away into the shuffle-again message', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    stubRandomHome();
    const startCall = vi.spyOn(customerApi, 'startCall').mockRejectedValue(new ApiRequestError('This member is no longer available. Shuffle again to find someone else.', {}, 409));
    const match = await reachMatch(user);
    await user.click(within(match).getByRole('button', { name: /start video call/i }));

    expect(startCall).toHaveBeenCalledWith({ type: 'video', random: true, profile_key: 'g1' }, expect.any(String));
    const flow = await screen.findByRole('dialog', { name: /how would you like to connect/i });
    expect(within(flow).getByText('This member is no longer available. Shuffle again to find someone else.')).toBeInTheDocument();
    expect(useCallSessionStore.getState().phase).toBe('idle');
  });

  it('keeps the existing "no profiles available" message when nobody can be shuffled', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    stubRandomHome([]);
    renderApp('/home');
    await user.click((await screen.findAllByRole('button', { name: /start random call/i }))[0]);
    const flow = await screen.findByRole('dialog', { name: /how would you like to connect/i });
    await user.click(within(flow).getByRole('button', { name: /video call/i }));
    await user.click(within(flow).getByRole('button', { name: /shuffle profiles/i }));
    expect(await within(flow).findByText('No verified online profiles are available right now. Try again shortly.')).toBeInTheDocument();
  });

  it('hangs up a random call that was still being created when the member left the page', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    stubRandomHome();
    let resolveStart: (value: Awaited<ReturnType<typeof customerApi.startCall>>) => void = () => undefined;
    vi.spyOn(customerApi, 'startCall').mockReturnValue(new Promise((resolve) => { resolveStart = resolve; }));
    const cancel = vi.spyOn(customerApi, 'cancelCall').mockResolvedValue({ data: { call: callPayload({ id: 9, status: 'cancelled', end_reason: 'cancelled' }) } });
    const match = await reachMatch(user);
    await user.click(within(match).getByRole('button', { name: /start video call/i }));

    // Leaving the page (Back / navigation) unmounts the random-call button while POST /calls is still in flight.
    const link = document.querySelector<HTMLAnchorElement>('a[href="/wallet"]');
    expect(link).not.toBeNull();
    fireEvent.click(link!);
    await waitFor(() => expect(screen.queryByText('It’s a match!')).not.toBeInTheDocument());

    await act(async () => { resolveStart({ data: { call: callPayload({ id: 9, mode: 'random', peer: { id: 41, name: 'Matched Host', age: 27, photo: null, role: 'girl' } }), rtc: rtcPayload } }); });
    await waitFor(() => expect(cancel).toHaveBeenCalledWith(9, true));
    await waitFor(() => expect(useCallSessionStore.getState().phase).toBe('idle'));
    expect(useCallSessionStore.getState().call).toBeNull();
  });
});

describe('incoming calls', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    resetAppState();
    primeAgora();
    signInWithStubs({ balance: 0, role: 'girl' });
    vi.spyOn(customerApi, 'callConfig').mockResolvedValue({ data: enabledConfig });
    vi.spyOn(customerApi, 'myHomeStories').mockResolvedValue({ data: [] });
    vi.spyOn(customerApi, 'homeStorySettings').mockResolvedValue({ enabled: false, comments_enabled: false, reactions_enabled: false });
    vi.spyOn(customerApi, 'activeProfiles').mockResolvedValue({ data: [], online_count: 0 });
    vi.spyOn(customerApi, 'likesReceived').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } });
    vi.spyOn(customerApi, 'spotlightCurrent').mockResolvedValue({ data: null });
    vi.spyOn(customerApi, 'spotlightBookings').mockResolvedValue({ data: [] });
    vi.spyOn(customerApi, 'spotlightSettings').mockRejectedValue(new Error('off'));
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

  const incomingCall = (overrides = {}) => callPayload({ direction: 'incoming', peer: { id: 9, name: 'Caller Boy', age: 28, photo: null, role: 'boy' }, billing: null, ...overrides });

  it('polls every 3 seconds, shows the popup and accepts into the shared active-call view', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const incoming = vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: null });
    renderApp('/home');
    await waitFor(() => expect(incoming).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog', { name: /incoming/i })).not.toBeInTheDocument();

    incoming.mockResolvedValue({ data: incomingCall() });
    await advance(3100);
    const popup = await screen.findByRole('dialog', { name: /incoming video call from caller boy/i });
    expect(incoming.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(within(popup).getByRole('button', { name: 'Decline' })).toBeInTheDocument();

    const accept = vi.spyOn(customerApi, 'acceptCall').mockResolvedValue({ data: { call: incomingCall({ status: 'ongoing', answered_at: '2026-11-19T10:00:05+00:00' }), rtc: { ...rtcPayload, uid: 3 } } });
    await user.click(within(popup).getByRole('button', { name: 'Accept' }));
    expect(accept).toHaveBeenCalledWith(5);
    const dialog = await screen.findByRole('dialog', { name: /video call/i });
    expect(within(dialog).getByText('Connected with Caller Boy.')).toBeInTheDocument();
    expect(within(dialog).getByText('Paid call · earnings are credited per minute.')).toBeInTheDocument();
    await waitFor(() => expect(agora.client.join).toHaveBeenCalledWith('agora-app', 'lvz_5_abc', 'token-1', 3));
    expect(screen.queryByRole('dialog', { name: /incoming/i })).not.toBeInTheDocument();

    // Heartbeats run for the callee too, and the call can be ended from this side.
    const heartbeat = vi.spyOn(customerApi, 'heartbeatCall').mockResolvedValue({ data: { call: incomingCall({ status: 'ongoing', duration_seconds: 15 }) } });
    await advance(15_100);
    expect(heartbeat).toHaveBeenCalledWith(5);
    const end = vi.spyOn(customerApi, 'endCall').mockResolvedValue({ data: { call: incomingCall({ status: 'ended', end_reason: 'hangup', duration_seconds: 20 }) } });
    await user.click(within(dialog).getByRole('button', { name: 'End call' }));
    expect(end).toHaveBeenCalledWith(5, 'hangup', true);
  });

  it('focuses the ringing screen itself, so a stray Space or Enter neither declines nor accepts', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: incomingCall() });
    const reject = vi.spyOn(customerApi, 'rejectCall');
    const accept = vi.spyOn(customerApi, 'acceptCall');
    renderApp('/home');
    const popup = await screen.findByRole('dialog', { name: /incoming video call from caller boy/i });
    await waitFor(() => expect(popup).toHaveFocus());
    expect(document.body).toHaveClass('nc-callscreen-open');
    await user.keyboard(' ');
    await user.keyboard('{Enter}');
    expect(reject).not.toHaveBeenCalled();
    expect(accept).not.toHaveBeenCalled();
    expect(popup).toBeInTheDocument();
  });

  it('declines through the API and closes the popup', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: incomingCall({ type: 'audio' }) });
    const reject = vi.spyOn(customerApi, 'rejectCall').mockResolvedValue({ data: { call: incomingCall({ status: 'rejected' }) } });
    renderApp('/home');
    const popup = await screen.findByRole('dialog', { name: /incoming audio call from caller boy/i });
    await user.click(within(popup).getByRole('button', { name: 'Decline' }));
    expect(reject).toHaveBeenCalledWith(5);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /incoming/i })).not.toBeInTheDocument());
    expect(agora.client.join).not.toHaveBeenCalled();
  });

  it('removes the popup when the call is no longer ringing', async () => {
    const incoming = vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: incomingCall() });
    renderApp('/home');
    await screen.findByRole('dialog', { name: /incoming video call/i });
    incoming.mockResolvedValue({ data: null });
    await advance(3100);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /incoming/i })).not.toBeInTheDocument());
  });

  it('pauses polling while the tab is hidden and stops it after sign-out', async () => {
    const incoming = vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: null });
    const { unmount } = renderApp('/home');
    await waitFor(() => expect(incoming).toHaveBeenCalledTimes(1));
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    await advance(9100);
    expect(incoming).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    await advance(3100);
    expect(incoming.mock.calls.length).toBeGreaterThan(1);
    const calls = incoming.mock.calls.length;
    unmount();
    await advance(9100);
    expect(incoming).toHaveBeenCalledTimes(calls);
  });

  it('shows a warning and stays idle when accepting fails because the call is gone', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: incomingCall() });
    vi.spyOn(customerApi, 'acceptCall').mockRejectedValue(new ApiRequestError('This call is no longer ringing.', {}, 409));
    renderApp('/home');
    const popup = await screen.findByRole('dialog', { name: /incoming video call/i });
    await user.click(within(popup).getByRole('button', { name: 'Accept' }));
    expect(await screen.findByText('This call is no longer ringing.')).toBeInTheDocument();
    expect(useCallSessionStore.getState().phase).toBe('idle');
  });

  it('opens the microphone and camera before accepting, then reuses those tracks to join', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: incomingCall() });
    const accept = vi.spyOn(customerApi, 'acceptCall').mockResolvedValue({ data: { call: incomingCall({ status: 'ongoing', answered_at: '2026-11-19T10:00:05+00:00' }), rtc: { ...rtcPayload, uid: 3 } } });
    renderApp('/home');
    const popup = await screen.findByRole('dialog', { name: /incoming video call/i });
    await user.click(within(popup).getByRole('button', { name: 'Accept' }));
    await screen.findByRole('dialog', { name: /video call/i });

    expect(agora.createMicrophoneAudioTrack.mock.invocationCallOrder[0]).toBeLessThan(accept.mock.invocationCallOrder[0]);
    expect(agora.createCameraVideoTrack.mock.invocationCallOrder[0]).toBeLessThan(accept.mock.invocationCallOrder[0]);
    await waitFor(() => expect(agora.client.publish).toHaveBeenCalledWith([agora.mic, agora.cam]));
    expect(agora.createMicrophoneAudioTrack).toHaveBeenCalledTimes(1);
    expect(agora.createCameraVideoTrack).toHaveBeenCalledTimes(1);
  });

  it('does not accept (so the caller is not charged) when the microphone is denied, and lets the host retry', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: incomingCall() });
    const accept = vi.spyOn(customerApi, 'acceptCall').mockResolvedValue({ data: { call: incomingCall({ status: 'ongoing' }), rtc: { ...rtcPayload, uid: 3 } } });
    agora.createMicrophoneAudioTrack.mockRejectedValueOnce(Object.assign(new Error('denied'), { code: 'PERMISSION_DENIED' }));
    renderApp('/home');
    const popup = await screen.findByRole('dialog', { name: /incoming video call/i });
    await user.click(within(popup).getByRole('button', { name: 'Accept' }));

    expect(await screen.findByText('Allow microphone access in your browser to take calls.')).toBeInTheDocument();
    expect(accept).not.toHaveBeenCalled();
    expect(agora.client.join).not.toHaveBeenCalled();
    expect(useCallSessionStore.getState().phase).toBe('idle');
    // The call is still ringing: the popup stays so the host can retry or decline.
    expect(screen.getByRole('dialog', { name: /incoming video call/i })).toBeInTheDocument();
    await waitFor(() => expect(within(screen.getByRole('dialog', { name: /incoming video call/i })).getByRole('button', { name: 'Accept' })).toBeEnabled());

    await user.click(within(screen.getByRole('dialog', { name: /incoming video call/i })).getByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(accept).toHaveBeenCalledWith(5));
    await screen.findByRole('dialog', { name: /^video call/i });
  });

  it('closes the tracks it opened when the server refuses the accept', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: incomingCall() });
    vi.spyOn(customerApi, 'acceptCall').mockRejectedValue(new ApiRequestError('This call is no longer ringing.', {}, 409));
    renderApp('/home');
    const popup = await screen.findByRole('dialog', { name: /incoming video call/i });
    await user.click(within(popup).getByRole('button', { name: 'Accept' }));
    expect(await screen.findByText('This call is no longer ringing.')).toBeInTheDocument();
    expect(agora.mic.close).toHaveBeenCalled();
    expect(agora.cam.close).toHaveBeenCalled();
    expect(agora.client.join).not.toHaveBeenCalled();
  });

  it('does not bring back a call the member just declined when an in-flight poll resolves afterwards', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const incoming = vi.spyOn(customerApi, 'incomingCall').mockResolvedValue({ data: incomingCall() });
    vi.spyOn(customerApi, 'rejectCall').mockResolvedValue({ data: { call: incomingCall({ status: 'rejected' }) } });
    renderApp('/home');
    const popup = await screen.findByRole('dialog', { name: /incoming video call/i });

    // The next poll is already on the wire (still reporting the ringing call) when Decline is pressed.
    let resolvePoll: (value: Awaited<ReturnType<typeof customerApi.incomingCall>>) => void = () => undefined;
    incoming.mockImplementationOnce(() => new Promise((resolve) => { resolvePoll = resolve; }));
    await advance(3100);
    await user.click(within(popup).getByRole('button', { name: 'Decline' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /incoming/i })).not.toBeInTheDocument());

    await act(async () => { resolvePoll({ data: incomingCall() }); });
    expect(screen.queryByRole('dialog', { name: /incoming/i })).not.toBeInTheDocument();
    // Later polls that still list the call (the server has not processed the decline yet) stay ignored too.
    await advance(3100);
    expect(screen.queryByRole('dialog', { name: /incoming/i })).not.toBeInTheDocument();
  });
});

describe('Featured Spotlight call with an unknown host rate', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    resetAppState();
    primeAgora();
    signInWithStubs({ balance: 500 });
    vi.spyOn(customerApi, 'activeProfiles').mockResolvedValue({ data: [], online_count: 0 });
    vi.spyOn(customerApi, 'likesReceived').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, total: 0 } });
    vi.spyOn(customerApi, 'chatConversations').mockResolvedValue({ data: [], current_page: 1, last_page: 1, total: 0 });
    vi.spyOn(customerApi, 'spotlightBookings').mockResolvedValue({ data: [] });
    vi.spyOn(customerApi, 'spotlightSettings').mockResolvedValue({ enabled: true, visible: true, pricing: { one_day: 1, three_day: 1, seven_day: 1, custom_per_day: 1 }, minimum_days: 1, maximum_days: 30, advance_days: 90, timezone: 'UTC', cancellation_policy: '' });
    vi.spyOn(customerApi, 'homeStorySettings').mockResolvedValue({ enabled: true, comments_enabled: true, reactions_enabled: true });
    vi.spyOn(customerApi, 'homeStories').mockResolvedValue({ data: [], next_cursor: null });
    vi.spyOn(customerApi, 'myHomeStories').mockResolvedValue({ data: [] });
    vi.spyOn(customerApi, 'spotlightCurrent').mockResolvedValue({ data: { id: 3, name: 'Chat Partner', age: 25, city: 'Pune', bio: 'Hello', work: 'Designer', interests: [], photo: null, role: 'girl', online: true, verified: true } });
    vi.spyOn(customerApi, 'callConfig').mockResolvedValue({ data: enabledConfig });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

  it('says the rate is confirmed when the call starts instead of claiming there is no paid rate, then shows the server rate', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const startCall = vi.spyOn(customerApi, 'startCall').mockResolvedValue({ data: { call: callPayload({ rate_coins_per_minute: 24 }), rtc: rtcPayload } });
    renderApp('/home');

    await user.click(await screen.findByRole('button', { name: 'Video Call' }));
    const confirm = await screen.findByRole('dialog', { name: /start video call/i });
    expect(within(confirm).queryByText('No paid rate')).not.toBeInTheDocument();
    expect(within(confirm).queryByText(/standard interaction has no paid rate|no coins are deducted/i)).not.toBeInTheDocument();
    expect(within(confirm).getByText('The rate is confirmed when the call starts.')).toBeInTheDocument();
    expect(within(confirm).getAllByText('Confirmed at start').length).toBeGreaterThan(0);

    await waitFor(() => expect(within(confirm).getByRole('button', { name: /start video call/i })).toBeEnabled());
    await user.click(within(confirm).getByRole('button', { name: /start video call/i }));
    const active = await screen.findByRole('dialog', { name: /video call/i });
    expect(startCall).toHaveBeenCalledWith({ type: 'video', callee_id: 3 }, expect.any(String));
    expect(within(active).getByText(/24 coins per minute/)).toBeInTheDocument();
  });

  it('shows the server insufficient-balance reason when the unknown rate turns out to be paid', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    vi.spyOn(customerApi, 'startCall').mockRejectedValue(new ApiRequestError('Not enough coins.', {}, 422, { required_coins: 24, balance: 10 }));
    renderApp('/home');

    await user.click(await screen.findByRole('button', { name: 'Video Call' }));
    const confirm = await screen.findByRole('dialog', { name: /start video call/i });
    await waitFor(() => expect(within(confirm).getByRole('button', { name: /start video call/i })).toBeEnabled());
    await user.click(within(confirm).getByRole('button', { name: /start video call/i }));
    expect(await within(confirm).findByText('You need 24 coins to start this call; your balance is 10.')).toBeInTheDocument();
  });
});
