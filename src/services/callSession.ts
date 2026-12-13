/*
 * PARKED: web calling is switched off. Calls happen only in the LUVZY mobile app, and every website call
 * button opens the app handoff dialog (CallButton in App.tsx, links in src/config/appLinks.ts).
 * This call service (Agora) is not imported by the website, so it is left out of the build. It is kept, with its tests,
 * in case web calling returns: mount ActiveCallDialog / IncomingCallWatcher again in CallLayer and restore
 * the call dialog in CallButton (see git history before commit f915a6d).
 */
import { create } from 'zustand';
import type { IAgoraRTCClient, ICameraVideoTrack, IMicrophoneAudioTrack, IRemoteAudioTrack, IRemoteVideoTrack } from 'agora-rtc-sdk-ng';
import { ApiRequestError, customerApi, showToast, type ActionToast, type CallConfig, type CallPayload, type RtcPayload, type StartCallInput } from './customerApi';
import { englishText } from '../text';
import { useWalletStore } from '../stores/walletStore';

/**
 * One shared controller for every call (outgoing and incoming): Agora media, ringing poll, heartbeat,
 * token renewal and billing display. The UI only reads `useCallSessionStore` and calls `callSession`.
 * Agora's SDK is imported lazily the first time a call actually connects.
 */

export type CallPhase = 'idle' | 'ringing' | 'ongoing';

export type CallSessionState = {
  phase: CallPhase;
  call: CallPayload | null;
  reconnecting: boolean;
  mediaReady: boolean;
  muted: boolean;
  /** The remote audio is silenced locally (the speaker toggle); nothing is sent to the other side. */
  speakerOff: boolean;
  cameraOff: boolean;
  canFlip: boolean;
  flipped: boolean;
  localVideo: boolean;
  remoteVideo: boolean;
  elapsedSeconds: number;
  secondsRemaining: number | null;
  lowBalance: boolean;
};

const idleState: CallSessionState = {
  phase: 'idle', call: null, reconnecting: false, mediaReady: false, muted: false, speakerOff: false, cameraOff: false,
  canFlip: false, flipped: false, localVideo: false, remoteVideo: false, elapsedSeconds: 0, secondsRemaining: null, lowBalance: false,
};

export const useCallSessionStore = create<CallSessionState>()(() => ({ ...idleState }));

const RING_POLL_MS = 2000;
const DEFAULT_HEARTBEAT_SECONDS = 15;
/** How long a peer reported as timed out ("ServerTimeOut": silent for 20 s) gets to rejoin before we ask the server. */
const PEER_GRACE_MS = 20_000;
/** Delays before each retry of a failed token renewal (the first attempt is immediate). */
const RENEW_RETRY_DELAYS_MS = [2_000, 5_000, 10_000];
/** Token renewal answers that mean the call is over or not ours: ask the server instead of retrying. */
const RENEW_CONCLUSIVE_STATUSES = [403, 404, 409];

/** Minimum spacing of the early heartbeat sent when the paid time runs out on a call that cannot fund its next minute. */
const EXHAUSTED_HEARTBEAT_GAP_MS = 1_000;
/** Minimum spacing of the server check started by a realtime "calls"/"wallet" hint during a call. */
const REALTIME_SYNC_GAP_MS = 2_000;

// A function, not a constant: the text is produced when the toast is shown, in the language chosen by then.
const connectionLostToast = (): ActionToast => ({ type: 'warning', title: "Call ended", message: "The connection was lost." });

let configRequest: Promise<CallConfig> | null = null;

/** GET /calls/config, cached for the page's lifetime (cleared on failure so it can be retried). */
export function getCallConfig(): Promise<CallConfig> {
  configRequest ??= customerApi.callConfig().then((response) => response.data).catch((error: unknown) => {
    configRequest = null;
    throw error;
  });
  return configRequest;
}

type Media = {
  client: IAgoraRTCClient;
  mic: IMicrophoneAudioTrack | null;
  cam: ICameraVideoTrack | null;
  remoteVideo: IRemoteVideoTrack | null;
  remoteAudio: IRemoteAudioTrack | null;
};

const set = (patch: Partial<CallSessionState>) => useCallSessionStore.setState(patch);
const snapshot = () => useCallSessionStore.getState();

function syncWallet(call: CallPayload) {
  if (call.billing && typeof call.billing.balance === 'number') useWalletStore.getState().setBalance(call.billing.balance);
}

export function formatDuration(totalSeconds: number) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function conclusionToast(call: CallPayload): ActionToast | null {
  const name = call.peer.name;
  const mine = call.direction === 'outgoing';
  // An admin ended the call (ringing or ongoing): neutral wording, never "Call failed".
  if (call.end_reason === 'admin_ended' && (call.status === 'ended' || call.status === 'failed')) {
    return { type: 'warning', title: "Call ended", message: englishText('calls.page.end_admin_ended') };
  }
  switch (call.status) {
    case 'rejected': return { type: 'warning', title: "Call declined", message: englishText('calls.session.declined_message', { name }) };
    case 'missed': return mine
      ? { type: 'warning', title: "No answer", message: englishText('calls.session.no_answer_message', { name }) }
      : { type: 'warning', title: "Missed call", message: englishText('calls.session.missed_message', { name }) };
    case 'cancelled': return { type: 'warning', title: "Call cancelled", message: mine ? "The call was cancelled." : englishText('calls.session.cancelled_theirs', { name }) };
    case 'failed':
      // The host went offline or became unavailable while it rang: the server fails the call as `ineligible`.
      if (call.end_reason === 'ineligible') return mine
        ? { type: 'warning', title: "Call could not connect", message: `${name} is offline right now, so the call could not connect. Try again later.` }
        : { type: 'warning', title: "Call failed", message: "The call could not be completed." };
      return { type: 'warning', title: "Call failed", message: "The call could not be completed." };
    case 'ended':
      if (call.end_reason === 'insufficient_balance') {
        return { type: 'warning', title: "Call ended", message: mine ? "Your coins ran out, so the call ended." : englishText('calls.session.coins_out_theirs', { name }) };
      }
      if (call.end_reason === 'connection_lost') return connectionLostToast();
      return { type: 'success', title: "Call ended", message: englishText('calls.session.ended_by_peer', { name, duration: formatDuration(call.duration_seconds) }) };
    default: return null;
  }
}

function mediaErrorMessage(error: unknown) {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code: unknown }).code) : '';
  if (code === 'PERMISSION_DENIED' || code === 'NOT_READABLE') return "Allow microphone access in your browser to take calls.";
  if (code === 'DEVICE_NOT_FOUND') return "No microphone was found on this device.";
  return error instanceof Error && error.message ? error.message : "The call could not connect.";
}

type LocalTracks = { mic: IMicrophoneAudioTrack; cam: ICameraVideoTrack | null };

function closeTracks(tracks: { mic?: IMicrophoneAudioTrack | null; cam?: ICameraVideoTrack | null } | null) {
  if (!tracks) return;
  for (const track of [tracks.mic, tracks.cam]) {
    if (!track) continue;
    try { track.stop(); track.close(); } catch { /* already closed */ }
  }
}

/** Opens the microphone (required) and, for video calls, the camera (optional). Rejects if the microphone fails. */
async function acquireLocalTracks(AgoraRTC: typeof import('agora-rtc-sdk-ng').default, type: CallPayload['type']): Promise<LocalTracks> {
  const mic = await AgoraRTC.createMicrophoneAudioTrack();
  let cam: ICameraVideoTrack | null = null;
  if (type === 'video') {
    try {
      cam = await AgoraRTC.createCameraVideoTrack();
    } catch {
      showToast({ type: 'warning', title: "Camera unavailable", message: "Continuing without your camera." });
    }
  }
  return { mic, cam };
}

async function closeMedia(media: Media | null) {
  if (!media) return;
  closeTracks(media);
  media.mic = null;
  media.cam = null;
  media.remoteVideo = null;
  media.remoteAudio = null;
  try { media.client.removeAllListeners(); } catch { /* ignore */ }
  try { await media.client.leave(); } catch { /* not joined */ }
}

class CallController {
  private generation = 0;
  private media: Media | null = null;
  private tickTimer = 0;
  private pollTimer = 0;
  private heartbeatTimer = 0;
  private pollInFlight = false;
  private heartbeatInFlight = false;
  /** Generation whose server-checked conclusion is running; only one may run at a time. */
  private concludingFor: number | null = null;
  /** Generation whose token renewal (with retries) is running. */
  private renewingFor: number | null = null;
  private renewTimer = 0;
  private ownReconnecting = false;
  private peerReconnecting = false;
  private peerGraceTimer = 0;
  private peerGraceUid: unknown = null;
  /** When the last early "paid time ran out" heartbeat fired (ms), so it never repeats within EXHAUSTED_HEARTBEAT_GAP_MS. */
  private exhaustedHeartbeatAt = 0;
  /** Fires the early heartbeat at the exact moment a low-balance call's paid time runs out. */
  private exhaustTimer = 0;
  private realtimeSyncAt = 0;
  private ongoingSince = 0;
  private remaining: { seconds: number; at: number } | null = null;
  private localElement: HTMLElement | null = null;
  private remoteElement: HTMLElement | null = null;

  /** Starts an outgoing call. Rejects with ApiRequestError for 403/409/422/503 so the caller can explain. */
  async startOutgoing(input: StartCallInput): Promise<CallPayload> {
    if (snapshot().phase !== 'idle') throw new Error("You are already on a call.");
    const { data } = await customerApi.startCall(input, crypto.randomUUID());
    this.begin(data.call, data.rtc);
    return data.call;
  }

  /**
   * Accepts a ringing incoming call. The microphone (and camera) are opened BEFORE the server is told, because accepting
   * charges the caller's first minute. Resolves false, without calling the server, when the microphone is unavailable so
   * the call keeps ringing and the host can retry or decline.
   */
  async acceptIncoming(call: CallPayload): Promise<boolean> {
    if (snapshot().phase !== 'idle') throw new Error("You are already on a call.");
    const generation = this.generation;
    let tracks: LocalTracks;
    try {
      const { default: AgoraRTC } = await import('agora-rtc-sdk-ng');
      tracks = await acquireLocalTracks(AgoraRTC, call.type);
    } catch (error) {
      showToast({ type: 'warning', title: "Call could not connect", message: mediaErrorMessage(error) });
      return false;
    }
    if (generation !== this.generation || snapshot().phase !== 'idle') {
      closeTracks(tracks);
      throw new Error("You are already on a call.");
    }
    let accepted: Awaited<ReturnType<typeof customerApi.acceptCall>>;
    try {
      accepted = await customerApi.acceptCall(call.id);
    } catch (error) {
      closeTracks(tracks);
      throw error;
    }
    if (generation !== this.generation || snapshot().phase !== 'idle') {
      // The session was torn down while the server answered; the call is already accepted there, so hang it up.
      closeTracks(tracks);
      void customerApi.endCall(call.id, 'hangup').catch(() => undefined);
      throw new Error("The call was closed on this device.");
    }
    this.begin(accepted.data.call, accepted.data.rtc, tracks);
    return true;
  }

  /** Ends the call from this side: cancel while ringing, otherwise hang up. */
  async end(reason: 'hangup' | 'connection_lost' = 'hangup', options: { silent?: boolean; toast?: ActionToast } = {}): Promise<void> {
    const call = snapshot().call;
    if (!call) return;
    this.reset();
    try {
      let result: CallPayload;
      if (call.status === 'ringing' && call.direction === 'outgoing') {
        // keepalive: the dialog closes before this request settles, so a reload or tab close right after must not abort it.
        try { result = (await customerApi.cancelCall(call.id, true)).data.call; }
        catch { result = (await customerApi.endCall(call.id, reason, true)).data.call; }
      } else {
        result = (await customerApi.endCall(call.id, reason, true)).data.call;
      }
      syncWallet(result);
      if (options.toast) showToast(options.toast);
      else if (!options.silent && result.status === 'ended') {
        const duration = formatDuration(result.duration_seconds);
        const message = result.direction === 'outgoing' && result.is_billable
          ? englishText('calls.session.duration_summary_coins', { duration, coins: result.coins_charged })
          : englishText('calls.session.duration_summary', { duration });
        showToast({ type: 'success', title: "Call ended", message });
      }
    } catch (error) {
      if (!options.silent) showToast({ type: 'warning', title: "Call ended", message: error instanceof Error && error.message ? error.message : "The call was closed on this device." });
    } finally {
      // A silent end is a teardown (sign-out, unmount); it must not start wallet requests for a closed session.
      if (!options.silent) void useWalletStore.getState().refresh();
    }
  }

  /** Releases everything without telling the server (used when the server already ended the call). */
  dispose() {
    if (snapshot().call) void this.end('hangup', { silent: true });
    else this.reset();
  }

  toggleMute = async () => {
    const mic = this.media?.mic;
    if (!mic) return;
    const muted = !snapshot().muted;
    try { await mic.setMuted(muted); set({ muted }); } catch { /* track closed */ }
  };

  /** Silences or restores the remote audio on this device only; also applied to the track when it is (re)subscribed. */
  toggleSpeaker = () => {
    set({ speakerOff: !snapshot().speakerOff });
    this.applySpeaker();
  };

  toggleCamera = async () => {
    const cam = this.media?.cam;
    if (!cam) return;
    const cameraOff = !snapshot().cameraOff;
    try {
      await cam.setEnabled(!cameraOff);
      set({ cameraOff });
      if (!cameraOff) this.playLocal();
    } catch { /* track closed */ }
  };

  /** Switches to the next camera when several exist; otherwise mirrors the local preview. */
  flipCamera = async () => {
    const cam = this.media?.cam;
    if (!cam) return;
    if (!snapshot().canFlip) { set({ flipped: !snapshot().flipped }); return; }
    try {
      const { default: AgoraRTC } = await import('agora-rtc-sdk-ng');
      const cameras = await AgoraRTC.getCameras();
      if (cameras.length < 2) return;
      const index = cameras.findIndex((device) => device.label === cam.getTrackLabel());
      await cam.setDevice(cameras[(index + 1) % cameras.length].deviceId);
    } catch { /* keep the current camera */ }
  };

  attachLocalVideo = (element: HTMLElement | null) => {
    if (element === this.localElement) return;
    this.localElement = element;
    if (element) this.playLocal();
  };

  attachRemoteVideo = (element: HTMLElement | null) => {
    if (element === this.remoteElement) return;
    this.remoteElement = element;
    if (element) this.playRemote();
  };

  private begin(call: CallPayload, rtc: RtcPayload, tracks: LocalTracks | null = null) {
    this.reset();
    const generation = ++this.generation;
    this.ongoingSince = Date.now() - call.duration_seconds * 1000;
    set({ ...idleState, phase: call.status === 'ongoing' ? 'ongoing' : 'ringing', call, elapsedSeconds: call.duration_seconds });
    syncWallet(call);
    this.applyBilling(call);
    this.tickTimer = window.setInterval(this.tick, 1000);
    if (call.status === 'ongoing') void this.startHeartbeat(generation);
    else this.pollTimer = window.setInterval(() => void this.poll(generation), RING_POLL_MS);
    window.addEventListener('pagehide', this.onPageHide);
    window.addEventListener('luvzy:realtime', this.onRealtime);
    void this.join(rtc, call, generation, tracks);
  }

  /** Stops timers and media, clears the UI state. Safe to call repeatedly. */
  private reset() {
    this.generation += 1;
    window.clearInterval(this.tickTimer);
    window.clearInterval(this.pollTimer);
    window.clearInterval(this.heartbeatTimer);
    window.clearTimeout(this.renewTimer);
    window.clearTimeout(this.exhaustTimer);
    this.clearPeerGrace();
    this.pollInFlight = false;
    this.heartbeatInFlight = false;
    this.concludingFor = null;
    this.renewingFor = null;
    this.ownReconnecting = false;
    this.peerReconnecting = false;
    this.exhaustedHeartbeatAt = 0;
    this.realtimeSyncAt = 0;
    this.remaining = null;
    window.removeEventListener('pagehide', this.onPageHide);
    window.removeEventListener('luvzy:realtime', this.onRealtime);
    const media = this.media;
    this.media = null;
    void closeMedia(media);
    useCallSessionStore.setState({ ...idleState });
  }

  private tick = () => {
    const state = snapshot();
    if (state.phase !== 'ongoing') return;
    const now = Date.now();
    const elapsedSeconds = Math.max(0, Math.floor((now - this.ongoingSince) / 1000));
    // The server rounds seconds_remaining up, so this countdown reaches 0 at the paid horizon or just after it, never before.
    const rawRemaining = this.remaining ? this.remaining.seconds - (now - this.remaining.at) / 1000 : null;
    const secondsRemaining = rawRemaining === null ? null : Math.max(0, Math.ceil(rawRemaining));
    if (elapsedSeconds !== state.elapsedSeconds || secondsRemaining !== state.secondsRemaining) set({ elapsedSeconds, secondsRemaining });
    // Fallback for the exact-horizon timer (see armExhaustTimer): while the paid time is used up on a low balance, keep
    // asking the server (at most once a second) until it ends the call or the caller's new coins pay the next minute.
    if (rawRemaining !== null && rawRemaining <= 0) this.checkExhausted(this.generation);
  };

  /**
   * The paid horizon is reached and the balance cannot fund another minute (low balance): learn the server's verdict now
   * instead of waiting for the next scheduled beat; it ends the call at once ("coins ran out"). With enough coins the
   * horizon is reached every minute and the server bills the next minute a moment later, so no early beat is sent then.
   */
  private checkExhausted(generation: number) {
    const state = snapshot();
    const call = state.call;
    const now = Date.now();
    if (generation !== this.generation || state.phase !== 'ongoing' || !state.lowBalance || !call || call.direction !== 'outgoing'
      || !call.is_billable || this.heartbeatInFlight || now - this.exhaustedHeartbeatAt < EXHAUSTED_HEARTBEAT_GAP_MS) return;
    this.exhaustedHeartbeatAt = now;
    void this.heartbeat(generation);
  }

  /** Schedules the early heartbeat for the exact end of the paid time of a call whose balance cannot pay the next minute. */
  private armExhaustTimer(call: CallPayload) {
    window.clearTimeout(this.exhaustTimer);
    this.exhaustTimer = 0;
    const seconds = call.billing?.seconds_remaining;
    if (call.status !== 'ongoing' || call.direction !== 'outgoing' || !call.is_billable || !call.billing?.low_balance || seconds == null) return;
    const generation = this.generation;
    this.exhaustTimer = window.setTimeout(() => this.checkExhausted(generation), Math.max(seconds * 1000, seconds === 0 ? EXHAUSTED_HEARTBEAT_GAP_MS : 0));
  }

  /**
   * A realtime hint that calls or the wallet changed (the other side hung up, the server ended the call when the coins ran
   * out, the caller added coins in another tab): ask the server now instead of on the next poll or heartbeat.
   */
  private onRealtime = (event: Event) => {
    const resources = (event as CustomEvent<{ resources?: string[] }>).detail?.resources ?? [];
    if (!resources.some((resource) => resource === '*' || resource === 'calls' || resource === 'wallet')) return;
    const now = Date.now();
    if (now - this.realtimeSyncAt < REALTIME_SYNC_GAP_MS) return;
    this.realtimeSyncAt = now;
    const phase = snapshot().phase;
    if (phase === 'ongoing') void this.heartbeat(this.generation);
    else if (phase === 'ringing') void this.poll(this.generation);
  };

  private syncReconnecting() {
    set({ reconnecting: this.ownReconnecting || this.peerReconnecting });
  }

  private clearPeerGrace() {
    window.clearTimeout(this.peerGraceTimer);
    this.peerGraceTimer = 0;
    this.peerGraceUid = null;
  }

  /** The peer went silent for 20 s: show "Reconnecting…" and give them a grace period to rejoin before concluding. */
  private startPeerGrace(generation: number, uid: unknown) {
    if (this.peerGraceTimer) return;
    this.peerGraceUid = uid;
    this.peerReconnecting = true;
    this.syncReconnecting();
    this.peerGraceTimer = window.setTimeout(() => {
      this.peerGraceTimer = 0;
      if (generation !== this.generation || snapshot().phase !== 'ongoing') return;
      void this.concludeFromServer(generation, 'connection_lost');
    }, PEER_GRACE_MS);
  }

  private onPeerJoined(uid: unknown) {
    if (!this.peerGraceTimer || uid !== this.peerGraceUid) return;
    this.clearPeerGrace();
    this.peerReconnecting = false;
    this.syncReconnecting();
  }

  /**
   * Called when the media layer says the call is gone (removed by Agora, token expired, peer silent too long). The server
   * is authoritative, so ask it first: when it already ended the call (other side hung up, coins ran out, admin) show that
   * conclusion; otherwise (still live, or the check failed) end it from here with the fallback reason and toast. Runs at most once per session.
   */
  private async concludeFromServer(generation: number, fallbackReason: 'hangup' | 'connection_lost', fallbackToast: ActionToast = connectionLostToast()) {
    const call = snapshot().call;
    if (!call || generation !== this.generation || this.concludingFor === generation) return;
    this.concludingFor = generation;
    try {
      let latest: CallPayload | null = null;
      try { latest = (await customerApi.call(call.id)).data.call; } catch { latest = null; }
      if (generation !== this.generation) return;
      if (latest && latest.status !== 'ringing' && latest.status !== 'ongoing') {
        this.applyServerCall(latest, generation);
        return;
      }
      await this.end(fallbackReason, { toast: fallbackToast });
    } finally {
      if (this.concludingFor === generation) this.concludingFor = null;
    }
  }

  private onPageHide = () => {
    const call = snapshot().call;
    if (!call) return;
    void customerApi.endCall(call.id, 'hangup', true).catch(() => undefined);
    this.reset();
  };

  private applyBilling(call: CallPayload) {
    if (!call.billing) return;
    this.remaining = call.billing.seconds_remaining === null ? null : { seconds: call.billing.seconds_remaining, at: Date.now() };
    set({ lowBalance: call.billing.low_balance, secondsRemaining: call.billing.seconds_remaining });
    this.armExhaustTimer(call);
  }

  private applyServerCall(call: CallPayload, generation: number) {
    if (generation !== this.generation) return;
    syncWallet(call);
    if (call.status === 'ringing') { set({ call }); return; }
    if (call.status === 'ongoing') {
      if (snapshot().phase !== 'ongoing') {
        window.clearInterval(this.pollTimer);
        this.ongoingSince = Date.now() - call.duration_seconds * 1000;
        set({ phase: 'ongoing', elapsedSeconds: call.duration_seconds });
        void this.startHeartbeat(generation);
      }
      set({ call });
      this.applyBilling(call);
      return;
    }
    this.reset();
    const toast = conclusionToast(call);
    if (toast) showToast(toast);
    void useWalletStore.getState().refresh();
  }

  private async poll(generation: number) {
    const call = snapshot().call;
    if (this.pollInFlight || !call || call.status !== 'ringing' || generation !== this.generation) return;
    this.pollInFlight = true;
    try {
      const { data } = await customerApi.call(call.id);
      this.applyServerCall(data.call, generation);
    } catch (error) {
      if (generation === this.generation && error instanceof ApiRequestError && (error.status === 403 || error.status === 404)) this.reset();
    } finally {
      this.pollInFlight = false;
    }
  }

  private async startHeartbeat(generation: number) {
    const config = await getCallConfig().catch(() => null);
    if (generation !== this.generation) return;
    window.clearInterval(this.heartbeatTimer);
    const seconds = Math.max(1, config?.heartbeat_interval_seconds ?? DEFAULT_HEARTBEAT_SECONDS);
    this.heartbeatTimer = window.setInterval(() => void this.heartbeat(generation), seconds * 1000);
  }

  private async heartbeat(generation: number) {
    const call = snapshot().call;
    if (this.heartbeatInFlight || !call || call.status !== 'ongoing' || generation !== this.generation) return;
    this.heartbeatInFlight = true;
    try {
      const { data } = await customerApi.heartbeatCall(call.id);
      this.applyServerCall(data.call, generation);
    } catch {
      // Transient failures are retried on the next beat; the server ends the call if beats stop.
    } finally {
      this.heartbeatInFlight = false;
    }
  }

  private waitForRenewRetry(ms: number) {
    return new Promise<void>((resolve) => { this.renewTimer = window.setTimeout(resolve, ms); });
  }

  /**
   * Fetches a fresh token and hands it to Agora. Network/5xx failures are retried after short delays; an answer saying the
   * call is over or not ours (403/404/409) is concluded through the server instead. A reset drops pending retries.
   */
  private async renewToken(media: Media, generation: number) {
    if (this.renewingFor === generation) return;
    this.renewingFor = generation;
    try {
      for (let attempt = 0; ; attempt += 1) {
        const call = snapshot().call;
        if (!call || generation !== this.generation) return;
        try {
          const { data } = await customerApi.renewCallToken(call.id);
          if (generation !== this.generation) return;
          await media.client.renewToken(data.rtc.token);
          return;
        } catch (error) {
          if (generation !== this.generation) return;
          if (error instanceof ApiRequestError && RENEW_CONCLUSIVE_STATUSES.includes(error.status)) {
            void this.concludeFromServer(generation, 'connection_lost');
            return;
          }
          if (attempt >= RENEW_RETRY_DELAYS_MS.length) return;
          await this.waitForRenewRetry(RENEW_RETRY_DELAYS_MS[attempt]);
        }
      }
    } finally {
      if (this.renewingFor === generation) this.renewingFor = null;
    }
  }

  private applySpeaker() {
    try { this.media?.remoteAudio?.setVolume(snapshot().speakerOff ? 0 : 100); } catch { /* track closed */ }
  }

  private playLocal() {
    const cam = this.media?.cam;
    if (cam && this.localElement) cam.play(this.localElement, { fit: 'cover' });
  }

  private playRemote() {
    const track = this.media?.remoteVideo;
    if (track && this.remoteElement) track.play(this.remoteElement, { fit: 'cover' });
  }

  private async join(rtc: RtcPayload, call: CallPayload, generation: number, preparedTracks: LocalTracks | null = null) {
    let media: Media | null = null;
    // Tracks opened before accepting a call belong to this session: they are handed to `media` as soon as it exists and
    // are closed here on any abort that happens before that.
    let prepared = preparedTracks;
    try {
      const { default: AgoraRTC } = await import('agora-rtc-sdk-ng');
      if (generation !== this.generation) { closeTracks(prepared); return; }
      const client = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
      media = { client, mic: prepared?.mic ?? null, cam: prepared?.cam ?? null, remoteVideo: null, remoteAudio: null };
      prepared = null;
      const joined = media;
      this.media = joined;
      this.bindClientEvents(joined, generation);
      await client.join(rtc.app_id, rtc.channel, rtc.token, rtc.uid);
      if (generation !== this.generation) { await closeMedia(joined); return; }
      if (!joined.mic) {
        const opened = await acquireLocalTracks(AgoraRTC, call.type);
        joined.mic = opened.mic;
        joined.cam = opened.cam;
        if (generation !== this.generation) { await closeMedia(joined); return; }
      }
      await client.publish([joined.mic, ...(joined.cam ? [joined.cam] : [])]);
      if (generation !== this.generation) { await closeMedia(joined); return; }
      let cameras: MediaDeviceInfo[] = [];
      if (joined.cam) cameras = await AgoraRTC.getCameras().catch(() => []);
      if (generation !== this.generation) return;
      set({ mediaReady: true, localVideo: joined.cam !== null, canFlip: cameras.length > 1 });
      this.playLocal();
    } catch (error) {
      closeTracks(prepared);
      if (generation !== this.generation) { await closeMedia(media); return; }
      await this.end('hangup', { toast: { type: 'warning', title: "Call could not connect", message: mediaErrorMessage(error) } });
    }
  }

  private bindClientEvents(media: Media, generation: number) {
    const { client } = media;
    client.on('user-published', async (user, mediaType) => {
      try { await client.subscribe(user, mediaType); } catch { return; }
      if (generation !== this.generation) return;
      if (mediaType === 'audio') {
        media.remoteAudio = user.audioTrack ?? null;
        this.applySpeaker();
        media.remoteAudio?.play();
      } else {
        media.remoteVideo = user.videoTrack ?? null;
        set({ remoteVideo: media.remoteVideo !== null });
        this.playRemote();
      }
    });
    client.on('user-unpublished', (_user, mediaType) => {
      if (generation !== this.generation || mediaType !== 'video') return;
      media.remoteVideo = null;
      set({ remoteVideo: false });
    });
    client.on('user-joined', (user) => {
      if (generation !== this.generation) return;
      this.onPeerJoined(user.uid);
    });
    client.on('user-left', (user, reason) => {
      if (generation !== this.generation || snapshot().phase !== 'ongoing') return;
      // "ServerTimeOut" means the peer went silent for 20 s (usually a network drop): give them a chance to come back.
      if (reason === 'ServerTimeOut') { this.startPeerGrace(generation, user.uid); return; }
      // The server may already have ended the call (coins ran out) and kicked both sides: report its reason, not ours.
      void this.concludeFromServer(generation, 'hangup', { type: 'success', title: "Call ended", message: "The other person left the call." });
    });
    client.on('connection-state-change', (current, _previous, reason) => {
      if (generation !== this.generation) return;
      if (current === 'RECONNECTING') { this.ownReconnecting = true; this.syncReconnecting(); }
      else if (current === 'CONNECTED') { this.ownReconnecting = false; this.syncReconnecting(); }
      else if (current === 'DISCONNECTED' && String(reason) !== 'LEAVE') {
        // Removed by Agora (network, banned channel because the call ended, token expired): the server knows why.
        void this.concludeFromServer(generation, 'connection_lost');
      }
    });
    client.on('token-privilege-will-expire', () => void this.renewToken(media, generation));
    // After expiry the token can no longer be renewed, so the call is over for the media layer.
    client.on('token-privilege-did-expire', () => void this.concludeFromServer(generation, 'connection_lost'));
  }
}

export const callSession = new CallController();

/** Test helper: drops any live call and the cached config. */
export function resetCallSession() {
  callSession.dispose();
  configRequest = null;
  useCallSessionStore.setState({ ...idleState });
}
