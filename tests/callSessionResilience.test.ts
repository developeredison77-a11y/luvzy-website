import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError, customerApi, type ActionToast, type CallConfig, type CallPayload } from '../src/services/customerApi';
import { callSession, useCallSessionStore } from '../src/services/callSession';
import { callPayload, resetAppState, rtcPayload, wallet } from './helpers';

type Listener = (...args: unknown[]) => unknown;

const agora = vi.hoisted(() => {
  const listeners = new Map<string, Listener>();
  const makeTrack = () => ({ setMuted: vi.fn(), setEnabled: vi.fn(), play: vi.fn(), stop: vi.fn(), close: vi.fn() });
  return {
    listeners,
    client: { on: vi.fn(), join: vi.fn(), publish: vi.fn(), subscribe: vi.fn(), leave: vi.fn(), renewToken: vi.fn(), removeAllListeners: vi.fn() },
    mic: makeTrack(),
    createClient: vi.fn(),
    createMicrophoneAudioTrack: vi.fn(),
  };
});

vi.mock('agora-rtc-sdk-ng', () => ({
  default: {
    createClient: agora.createClient,
    createMicrophoneAudioTrack: agora.createMicrophoneAudioTrack,
    createCameraVideoTrack: vi.fn(),
    getCameras: vi.fn(async () => []),
  },
}));

const config: CallConfig = { enabled: true, app_id: 'agora-app', ring_timeout_seconds: 45, heartbeat_interval_seconds: 15 };
const ongoing = (overrides: Partial<CallPayload> = {}) => callPayload({ type: 'audio', status: 'ongoing', answered_at: '2026-11-19T10:00:05+00:00', ...overrides });
const ended = (reason: CallPayload['end_reason'], overrides: Partial<CallPayload> = {}) => ongoing({ status: 'ended', end_reason: reason, duration_seconds: 61, ...overrides });

const flush = () => vi.advanceTimersByTimeAsync(0);
const emit = async (event: string, ...args: unknown[]) => { await agora.listeners.get(event)?.(...args); await flush(); };
const connectionState = (current: string, reason?: string) => emit('connection-state-change', current, 'CONNECTED', reason);

let toasts: ActionToast[] = [];
const onToast = (event: Event) => { toasts.push((event as CustomEvent<ActionToast>).detail); };

/** Starts an outgoing call the server already reports as ongoing and waits until the Agora listeners are bound. */
async function startOngoing(call: CallPayload = ongoing()) {
  vi.spyOn(customerApi, 'startCall').mockResolvedValue({ data: { call, rtc: rtcPayload } });
  await callSession.startOutgoing({ type: 'audio', callee_id: 3 });
  await flush();
  expect(agora.listeners.has('user-left')).toBe(true);
  expect(useCallSessionStore.getState().phase).toBe('ongoing');
}

describe('call controller resilience', () => {
  let getCall: ReturnType<typeof vi.spyOn<typeof customerApi, 'call'>>;
  let endCall: ReturnType<typeof vi.spyOn<typeof customerApi, 'endCall'>>;
  let heartbeat: ReturnType<typeof vi.spyOn<typeof customerApi, 'heartbeatCall'>>;
  let renew: ReturnType<typeof vi.spyOn<typeof customerApi, 'renewCallToken'>>;

  beforeEach(() => {
    vi.useFakeTimers();
    resetAppState();
    toasts = [];
    window.addEventListener('luvzy:toast', onToast);
    agora.listeners.clear();
    agora.client.on.mockImplementation((event: string, handler: Listener) => { agora.listeners.set(event, handler); });
    agora.client.join.mockResolvedValue(7);
    agora.client.publish.mockResolvedValue(undefined);
    agora.client.subscribe.mockResolvedValue(undefined);
    agora.client.leave.mockResolvedValue(undefined);
    agora.client.renewToken.mockResolvedValue(undefined);
    agora.client.removeAllListeners.mockImplementation(() => { agora.listeners.clear(); });
    agora.createClient.mockReturnValue(agora.client);
    agora.createMicrophoneAudioTrack.mockResolvedValue(agora.mic);
    vi.spyOn(customerApi, 'wallet').mockResolvedValue(wallet(476));
    vi.spyOn(customerApi, 'callConfig').mockResolvedValue({ data: config });
    getCall = vi.spyOn(customerApi, 'call').mockResolvedValue({ data: { call: ongoing() } });
    endCall = vi.spyOn(customerApi, 'endCall').mockResolvedValue({ data: { call: ended('connection_lost') } });
    heartbeat = vi.spyOn(customerApi, 'heartbeatCall').mockResolvedValue({ data: { call: ongoing() } });
    renew = vi.spyOn(customerApi, 'renewCallToken').mockResolvedValue({ data: { rtc: { ...rtcPayload, token: 'token-2' } } });
  });

  afterEach(async () => {
    callSession.dispose();
    await flush();
    window.removeEventListener('luvzy:toast', onToast);
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe('peer drop grace', () => {
    it('shows Reconnecting… when the peer times out and clears it, without ending, when the peer rejoins in time', async () => {
      await startOngoing();
      await emit('user-left', { uid: 3 }, 'ServerTimeOut');
      expect(useCallSessionStore.getState().reconnecting).toBe(true);
      expect(useCallSessionStore.getState().phase).toBe('ongoing');

      // Our own connection recovering must not hide the peer's state.
      await connectionState('RECONNECTING');
      await connectionState('CONNECTED');
      expect(useCallSessionStore.getState().reconnecting).toBe(true);

      await vi.advanceTimersByTimeAsync(10_000);
      await emit('user-joined', { uid: 3 });
      expect(useCallSessionStore.getState().reconnecting).toBe(false);

      await vi.advanceTimersByTimeAsync(40_000);
      expect(getCall).not.toHaveBeenCalled();
      expect(endCall).not.toHaveBeenCalled();
      expect(useCallSessionStore.getState().phase).toBe('ongoing');
      expect(toasts).toEqual([]);
    });

    it('keeps own-connection reconnecting visible after the peer returns', async () => {
      await startOngoing();
      await emit('user-left', { uid: 3 }, 'ServerTimeOut');
      await connectionState('RECONNECTING');
      await emit('user-joined', { uid: 3 });
      expect(useCallSessionStore.getState().reconnecting).toBe(true);
      await connectionState('CONNECTED');
      expect(useCallSessionStore.getState().reconnecting).toBe(false);
    });

    it('asks the server when the grace expires and shows the server conclusion', async () => {
      await startOngoing();
      getCall.mockResolvedValue({ data: { call: ended('hangup', { duration_seconds: 75 }) } });
      await emit('user-left', { uid: 3 }, 'ServerTimeOut');
      await vi.advanceTimersByTimeAsync(19_000);
      expect(getCall).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1_100);
      expect(getCall).toHaveBeenCalledWith(5);
      expect(useCallSessionStore.getState().phase).toBe('idle');
      expect(endCall).not.toHaveBeenCalled();
      expect(toasts).toContainEqual(expect.objectContaining({ title: 'Call ended', message: 'Chat Partner ended the call · 1:15' }));
    });

    it('ends as connection_lost when the grace expires and the server still has the call ongoing', async () => {
      await startOngoing();
      await emit('user-left', { uid: 3 }, 'ServerTimeOut');
      await vi.advanceTimersByTimeAsync(20_100);
      expect(getCall).toHaveBeenCalledTimes(1);
      expect(endCall).toHaveBeenCalledTimes(1);
      expect(endCall).toHaveBeenCalledWith(5, 'connection_lost', true);
      expect(toasts).toContainEqual({ type: 'warning', title: 'Call ended', message: 'The connection was lost.' });
      expect(useCallSessionStore.getState().reconnecting).toBe(false);
    });

    it.each(['Quit', 'BecomeAudience'])('shows the server reason when the peer leaves (%s) because the call ended for lack of coins', async (reason) => {
      await startOngoing();
      getCall.mockResolvedValue({ data: { call: ended('insufficient_balance', { billing: { balance: 0, funded_until: null, seconds_remaining: 0, low_balance: true } }) } });
      await emit('user-left', { uid: 3 }, reason);
      expect(getCall).toHaveBeenCalledWith(5);
      expect(endCall).not.toHaveBeenCalled();
      expect(toasts).toContainEqual({ type: 'warning', title: 'Call ended', message: 'Your coins ran out, so the call ended.' });
      expect(toasts.some((toast) => toast.message === 'The other person left the call.')).toBe(false);
      expect(useCallSessionStore.getState().phase).toBe('idle');
    });

    it.each(['Quit', 'BecomeAudience'])('hangs up with the "other person left" toast when the server still reports the call live (%s)', async (reason) => {
      await startOngoing();
      endCall.mockResolvedValue({ data: { call: ended('hangup') } });
      await emit('user-left', { uid: 3 }, reason);
      expect(getCall).toHaveBeenCalledTimes(1);
      expect(endCall).toHaveBeenCalledTimes(1);
      expect(endCall).toHaveBeenCalledWith(5, 'hangup', true);
      expect(toasts).toContainEqual({ type: 'success', title: 'Call ended', message: 'The other person left the call.' });
    });

    it('hangs up with the "other person left" toast when the server check fails', async () => {
      await startOngoing();
      endCall.mockResolvedValue({ data: { call: ended('hangup') } });
      getCall.mockRejectedValue(new TypeError('offline'));
      await emit('user-left', { uid: 3 }, 'Quit');
      expect(endCall).toHaveBeenCalledWith(5, 'hangup', true);
      expect(toasts).toContainEqual({ type: 'success', title: 'Call ended', message: 'The other person left the call.' });
    });

    it('runs one conclusion when the peer leaves and the channel ban disconnects us together', async () => {
      await startOngoing();
      let release: (value: { data: { call: CallPayload } }) => void = () => undefined;
      getCall.mockReturnValue(new Promise((resolve) => { release = resolve; }));
      endCall.mockResolvedValue({ data: { call: ended('hangup') } });
      await agora.listeners.get('user-left')?.({ uid: 3 }, 'Quit');
      await agora.listeners.get('connection-state-change')?.('DISCONNECTED', 'CONNECTED', 'CHANNEL_BANNED');
      release({ data: { call: ended('insufficient_balance') } });
      await flush();
      expect(getCall).toHaveBeenCalledTimes(1);
      expect(endCall).not.toHaveBeenCalled();
      expect(toasts.filter((toast) => toast.title === 'Call ended')).toHaveLength(1);
    });

    it('drops the grace timer when the call is hung up locally', async () => {
      await startOngoing();
      endCall.mockResolvedValue({ data: { call: ended('hangup') } });
      await emit('user-left', { uid: 3 }, 'ServerTimeOut');
      await callSession.end();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(getCall).not.toHaveBeenCalled();
      expect(endCall).toHaveBeenCalledTimes(1);
    });
  });

  describe('server-checked conclusion', () => {
    it('explains coins running out when Agora bans the channel after the server ended the call', async () => {
      await startOngoing();
      getCall.mockResolvedValue({ data: { call: ended('insufficient_balance', { billing: { balance: 0, funded_until: null, seconds_remaining: 0, low_balance: true } }) } });
      await connectionState('DISCONNECTED', 'CHANNEL_BANNED');
      expect(getCall).toHaveBeenCalledWith(5);
      expect(endCall).not.toHaveBeenCalled();
      expect(toasts).toContainEqual({ type: 'warning', title: 'Call ended', message: 'Your coins ran out, so the call ended.' });
      expect(useCallSessionStore.getState().phase).toBe('idle');
      expect(agora.client.leave).toHaveBeenCalled();
    });

    it.each(['UID_BANNED', 'IP_BANNED', 'TOKEN_EXPIRE', 'SERVER_ERROR'])('checks the server for DISCONNECTED reason %s', async (reason) => {
      await startOngoing();
      getCall.mockResolvedValue({ data: { call: ended('hangup') } });
      await connectionState('DISCONNECTED', reason);
      expect(getCall).toHaveBeenCalledTimes(1);
      expect(endCall).not.toHaveBeenCalled();
      expect(useCallSessionStore.getState().phase).toBe('idle');
    });

    it('ends as connection_lost when the network dropped and the server still has the call ongoing', async () => {
      await startOngoing();
      await connectionState('DISCONNECTED', 'NETWORK_ERROR');
      expect(getCall).toHaveBeenCalledTimes(1);
      expect(endCall).toHaveBeenCalledWith(5, 'connection_lost', true);
      expect(toasts).toContainEqual({ type: 'warning', title: 'Call ended', message: 'The connection was lost.' });
    });

    it('ends as connection_lost when the server check itself fails', async () => {
      await startOngoing();
      getCall.mockRejectedValue(new TypeError('offline'));
      await connectionState('DISCONNECTED', 'NETWORK_ERROR');
      expect(endCall).toHaveBeenCalledWith(5, 'connection_lost', true);
    });

    it('runs one conclusion even when several media events arrive together', async () => {
      await startOngoing();
      let release: (value: { data: { call: CallPayload } }) => void = () => undefined;
      getCall.mockReturnValue(new Promise((resolve) => { release = resolve; }));
      const disconnected = agora.listeners.get('connection-state-change');
      const expired = agora.listeners.get('token-privilege-did-expire');
      await disconnected?.('DISCONNECTED', 'CONNECTED', 'NETWORK_ERROR');
      await expired?.();
      await disconnected?.('DISCONNECTED', 'CONNECTED', 'SERVER_ERROR');
      release({ data: { call: ongoing() } });
      await flush();
      expect(getCall).toHaveBeenCalledTimes(1);
      expect(endCall).toHaveBeenCalledTimes(1);
    });

    it('checks the server when the token expires for good', async () => {
      await startOngoing();
      getCall.mockResolvedValue({ data: { call: ended('insufficient_balance') } });
      await emit('token-privilege-did-expire');
      expect(getCall).toHaveBeenCalledTimes(1);
      expect(renew).not.toHaveBeenCalled();
      expect(endCall).not.toHaveBeenCalled();
      expect(toasts).toContainEqual(expect.objectContaining({ message: 'Your coins ran out, so the call ended.' }));
    });

    it('does not check the server for the LEAVE caused by our own hang-up', async () => {
      await startOngoing();
      const handler = agora.listeners.get('connection-state-change');
      // Even if the SDK still reported the LEAVE after the listeners were removed, the session is already closed.
      agora.client.leave.mockImplementation(async () => { await handler?.('DISCONNECTED', 'CONNECTED', 'LEAVE'); });
      endCall.mockResolvedValue({ data: { call: ended('hangup') } });
      await callSession.end();
      await flush();
      expect(agora.client.leave).toHaveBeenCalled();
      expect(getCall).not.toHaveBeenCalled();
      expect(endCall).toHaveBeenCalledTimes(1);
      expect(endCall).toHaveBeenCalledWith(5, 'hangup', true);
    });

    it('ignores a LEAVE state on a live session', async () => {
      await startOngoing();
      await connectionState('DISCONNECTED', 'LEAVE');
      expect(getCall).not.toHaveBeenCalled();
      expect(endCall).not.toHaveBeenCalled();
      expect(useCallSessionStore.getState().phase).toBe('ongoing');
    });
  });

  describe('token renewal', () => {
    it('retries a failed renewal with backoff and succeeds', async () => {
      await startOngoing();
      renew
        .mockRejectedValueOnce(new ApiRequestError('Server error', {}, 503))
        .mockRejectedValueOnce(new TypeError('offline'))
        .mockResolvedValueOnce({ data: { rtc: { ...rtcPayload, token: 'token-3' } } });
      await emit('token-privilege-will-expire');
      expect(renew).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1_900);
      expect(renew).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(200);
      expect(renew).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(5_100);
      expect(renew).toHaveBeenCalledTimes(3);
      expect(agora.client.renewToken).toHaveBeenCalledTimes(1);
      expect(agora.client.renewToken).toHaveBeenCalledWith('token-3');
      await vi.advanceTimersByTimeAsync(30_000);
      expect(renew).toHaveBeenCalledTimes(3);
      expect(getCall).not.toHaveBeenCalled();
      expect(useCallSessionStore.getState().phase).toBe('ongoing');
    });

    it('gives up after three retries without ending the call by itself', async () => {
      await startOngoing();
      renew.mockRejectedValue(new ApiRequestError('Server error', {}, 500));
      await emit('token-privilege-will-expire');
      await vi.advanceTimersByTimeAsync(2_000 + 5_000 + 10_000 + 100);
      expect(renew).toHaveBeenCalledTimes(4);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(renew).toHaveBeenCalledTimes(4);
      expect(endCall).not.toHaveBeenCalled();
      expect(useCallSessionStore.getState().phase).toBe('ongoing');
    });

    it('stops retrying when the call is closed meanwhile', async () => {
      await startOngoing();
      renew.mockRejectedValue(new ApiRequestError('Server error', {}, 503));
      await emit('token-privilege-will-expire');
      endCall.mockResolvedValue({ data: { call: ended('hangup') } });
      await callSession.end();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(renew).toHaveBeenCalledTimes(1);
    });

    it('does not start a second renewal while one is retrying', async () => {
      await startOngoing();
      renew.mockRejectedValue(new ApiRequestError('Server error', {}, 503));
      await emit('token-privilege-will-expire');
      await emit('token-privilege-will-expire');
      expect(renew).toHaveBeenCalledTimes(1);
    });

    it.each([409, 404, 403])('checks the server instead of retrying when renewal answers %i', async (status) => {
      await startOngoing();
      renew.mockRejectedValue(new ApiRequestError('The call has ended.', {}, status));
      getCall.mockResolvedValue({ data: { call: ended('hangup') } });
      await emit('token-privilege-will-expire');
      await vi.advanceTimersByTimeAsync(20_000);
      expect(renew).toHaveBeenCalledTimes(1);
      expect(getCall).toHaveBeenCalledTimes(1);
      expect(endCall).not.toHaveBeenCalled();
      expect(useCallSessionStore.getState().phase).toBe('idle');
      expect(toasts).toContainEqual(expect.objectContaining({ title: 'Call ended', message: 'Chat Partner ended the call · 1:01' }));
    });
  });

  describe('paid time exhausted', () => {
    const funded = (seconds: number, lowBalance: boolean) => ongoing({ billing: { balance: lowBalance ? 10 : 400, funded_until: null, seconds_remaining: seconds, low_balance: lowBalance } });

    it('sends no extra heartbeat at a minute boundary when the balance can fund the next minute', async () => {
      await startOngoing(funded(3, false));
      await vi.advanceTimersByTimeAsync(10_000);
      expect(useCallSessionStore.getState().secondsRemaining).toBe(0);
      expect(heartbeat).not.toHaveBeenCalled();
      expect(useCallSessionStore.getState().phase).toBe('ongoing');
    });

    it('sends the extra heartbeat exactly when the paid time runs out on a low balance', async () => {
      await startOngoing(funded(3, true));
      heartbeat.mockResolvedValue({ data: { call: funded(0, true) } });
      await vi.advanceTimersByTimeAsync(2_900);
      expect(heartbeat).not.toHaveBeenCalled();
      expect(useCallSessionStore.getState().secondsRemaining).toBe(1);
      await vi.advanceTimersByTimeAsync(150);
      expect(heartbeat).toHaveBeenCalledTimes(1);
    });

    it('repeats the extra heartbeat at most once a second while the server still answers ongoing with nothing remaining', async () => {
      await startOngoing(funded(3, true));
      heartbeat.mockResolvedValue({ data: { call: funded(0, true) } });
      await vi.advanceTimersByTimeAsync(3_050);
      expect(heartbeat).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(800);
      expect(heartbeat).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(300);
      expect(heartbeat).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(5_000);
      expect(heartbeat.mock.calls.length).toBeLessThanOrEqual(8);
      expect(useCallSessionStore.getState().phase).toBe('ongoing');
    });

    it('stops the early checks once the caller has added coins', async () => {
      await startOngoing(funded(2, true));
      heartbeat.mockResolvedValue({ data: { call: funded(60, false) } });
      await vi.advanceTimersByTimeAsync(2_100);
      expect(heartbeat).toHaveBeenCalledTimes(1);
      expect(useCallSessionStore.getState().lowBalance).toBe(false);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(heartbeat).toHaveBeenCalledTimes(1);
    });

    it('learns the insufficient_balance end promptly instead of at the next scheduled beat', async () => {
      await startOngoing(funded(2, true));
      heartbeat.mockResolvedValue({ data: { call: ended('insufficient_balance', { billing: { balance: 0, funded_until: null, seconds_remaining: 0, low_balance: true } }) } });
      await vi.advanceTimersByTimeAsync(3_100);
      expect(heartbeat).toHaveBeenCalledTimes(1);
      expect(useCallSessionStore.getState().phase).toBe('idle');
      expect(toasts).toContainEqual(expect.objectContaining({ message: 'Your coins ran out, so the call ended.' }));
    });

    it('asks the server at once when a realtime hint says calls or the wallet changed, at most every 2 s', async () => {
      await startOngoing(funded(40, false));
      heartbeat.mockResolvedValue({ data: { call: ended('insufficient_balance', { billing: { balance: 0, funded_until: null, seconds_remaining: 0, low_balance: true } }) } });
      window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['profiles'] } }));
      await vi.advanceTimersByTimeAsync(10);
      expect(heartbeat).not.toHaveBeenCalled();
      window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['calls', 'wallet'] } }));
      window.dispatchEvent(new CustomEvent('luvzy:realtime', { detail: { resources: ['calls'] } }));
      await vi.advanceTimersByTimeAsync(10);
      expect(heartbeat).toHaveBeenCalledTimes(1);
      expect(useCallSessionStore.getState().phase).toBe('idle');
      expect(toasts).toContainEqual(expect.objectContaining({ message: 'Your coins ran out, so the call ended.' }));
    });

    it('does not fire early for a call without a paid horizon', async () => {
      await startOngoing(ongoing());
      await vi.advanceTimersByTimeAsync(10_000);
      expect(heartbeat).not.toHaveBeenCalled();
    });
  });
});
