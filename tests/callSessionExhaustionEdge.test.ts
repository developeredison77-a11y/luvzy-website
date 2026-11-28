import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { customerApi, type ActionToast, type CallConfig, type CallPayload } from '../src/services/customerApi';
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

describe('call controller exhaustion timer edges', () => {
  let heartbeat: ReturnType<typeof vi.spyOn<typeof customerApi, 'heartbeatCall'>>;
  let endCall: ReturnType<typeof vi.spyOn<typeof customerApi, 'endCall'>>;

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
    vi.spyOn(customerApi, 'call').mockResolvedValue({ data: { call: ongoing() } });
    endCall = vi.spyOn(customerApi, 'endCall').mockResolvedValue({ data: { call: ended('connection_lost') } });
    heartbeat = vi.spyOn(customerApi, 'heartbeatCall').mockResolvedValue({ data: { call: ongoing() } });
    vi.spyOn(customerApi, 'renewCallToken').mockResolvedValue({ data: { rtc: { ...rtcPayload, token: 'token-2' } } });
  });

  afterEach(async () => {
    callSession.dispose();
    await flush();
    window.removeEventListener('luvzy:toast', onToast);
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const funded = (seconds: number, lowBalance: boolean, overrides: Partial<CallPayload> = {}) => ongoing({ billing: { balance: lowBalance ? 10 : 400, funded_until: null, seconds_remaining: seconds, low_balance: lowBalance }, ...overrides });

  it('fires nothing for the callee side of a call (only the paying caller checks the horizon)', async () => {
    await startOngoing(funded(2, true, { direction: 'incoming' }));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(heartbeat).not.toHaveBeenCalled();
  });

  it('does not fire the horizon heartbeat after the caller hung up before it', async () => {
    await startOngoing(funded(5, true));
    endCall.mockResolvedValue({ data: { call: ended('hangup') } });
    await vi.advanceTimersByTimeAsync(2_000);
    await callSession.end();
    heartbeat.mockClear();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(heartbeat).not.toHaveBeenCalled();
    expect(useCallSessionStore.getState().phase).toBe('idle');
  });

  it('does not let a previous call\'s horizon timer fire into a new, well-funded call', async () => {
    await startOngoing(funded(5, true));
    endCall.mockResolvedValue({ data: { call: ended('hangup') } });
    await callSession.end();
    await flush();
    heartbeat.mockClear();

    await startOngoing(funded(600, false, { id: 6 }));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(heartbeat).not.toHaveBeenCalled();
    expect(useCallSessionStore.getState().phase).toBe('ongoing');
  });

  it('fires one second out when the server reports one second remaining', async () => {
    await startOngoing(funded(1, true));
    heartbeat.mockResolvedValue({ data: { call: funded(0, true) } });
    await vi.advanceTimersByTimeAsync(900);
    expect(heartbeat).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(150);
    expect(heartbeat).toHaveBeenCalledTimes(1);
  });

  it('never beats more than once per second even when the heartbeat answers instantly with nothing remaining', async () => {
    await startOngoing(funded(1, true));
    heartbeat.mockResolvedValue({ data: { call: funded(0, true) } });
    await vi.advanceTimersByTimeAsync(10_000);
    // 1 s horizon + at most one per second afterwards, plus the regular 15 s beat not yet due.
    expect(heartbeat.mock.calls.length).toBeLessThanOrEqual(10);
    expect(heartbeat.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('a top-up reported by the horizon heartbeat re-arms nothing while funded and keeps the call open', async () => {
    await startOngoing(funded(2, true));
    heartbeat.mockResolvedValue({ data: { call: funded(60, false) } });
    await vi.advanceTimersByTimeAsync(2_100);
    expect(heartbeat).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(useCallSessionStore.getState().phase).toBe('ongoing');
    expect(useCallSessionStore.getState().lowBalance).toBe(false);
  });
});
